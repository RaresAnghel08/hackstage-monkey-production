"""Scan with a phone during the self-test (CAPTURE_DEV_PHONE=true, ADR capture-0007).

The dev UI stays localhost-only. For the phone, a second listener on the local network serves
one page and two API routes, reachable only through a pairing link that the desktop page shows
as a QR code:

- the link carries a random 192-bit token, valid for one capture session and 15 minutes; only
  its SHA-256 is kept, and a new link or a withdrawal revokes the old one;
- the listener speaks HTTPS with a self-signed certificate made at start (the phone shows a
  warning once), so the clip never crosses the Wi-Fi in clear text and the camera API works;
- it serves nothing else: no dev UI, no internal API, no packages, no references;
- its access log is off, because the token is in the URL path.
"""

import hashlib
import ipaddress
import logging
import secrets
import socket
import tempfile
import threading
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from importlib import resources
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse

from capture.api import analyze_uploads, install_error_handlers
from capture.service import CaptureService

if TYPE_CHECKING:
    from capture.scan3d import Scan3DManager

log = logging.getLogger(__name__)

LINK_TTL = timedelta(minutes=15)
DEFAULT_PORT = 8443


@dataclass
class _Link:
    session_id: str
    expires_at: datetime


class PhoneLinks:
    """Pairing tokens. Only hashes are stored; lookups are constant-time per entry."""

    def __init__(self, ttl: timedelta = LINK_TTL) -> None:
        self._ttl = ttl
        self._links: dict[str, _Link] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _hash(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    def create(self, session_id: str, now: datetime) -> tuple[str, datetime]:
        token = secrets.token_urlsafe(24)
        expires = now + self._ttl
        with self._lock:
            self._prune(now)
            for h in [h for h, link in self._links.items() if link.session_id == session_id]:
                del self._links[h]  # one live link per session
            self._links[self._hash(token)] = _Link(session_id, expires)
        return token, expires

    def resolve(self, token: str, now: datetime) -> str | None:
        wanted = self._hash(token)
        with self._lock:
            self._prune(now)
            for h, link in self._links.items():
                if secrets.compare_digest(h, wanted):
                    return link.session_id
        return None

    def revoke_session(self, session_id: str) -> None:
        with self._lock:
            for h in [h for h, link in self._links.items() if link.session_id == session_id]:
                del self._links[h]

    def revoke_all(self) -> None:
        with self._lock:
            self._links.clear()

    def _prune(self, now: datetime) -> None:
        for h in [h for h, link in self._links.items() if link.expires_at <= now]:
            del self._links[h]


def detect_lan_ip() -> str:
    """The address other devices on this network reach us at (no packet is sent)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))  # TEST-NET-1: only picks the outgoing interface
            ip = str(s.getsockname()[0])
        except OSError:
            ip = "127.0.0.1"
    return ip


def make_self_signed_cert(host: str, directory: Path) -> tuple[Path, Path]:
    """A one-day certificate for `host` (IP or name). Returns (cert path, key path)."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID

    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Statueto self-test")])
    try:
        san: x509.GeneralName = x509.IPAddress(ipaddress.ip_address(host))
    except ValueError:
        san = x509.DNSName(host)
    now = datetime.now(UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([san]), critical=False)
        .sign(key, hashes.SHA256())
    )
    cert_path, key_path = directory / "phone-cert.pem", directory / "phone-key.pem"
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    key_path.write_bytes(key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ))
    key_path.chmod(0o600)
    return cert_path, key_path


def cert_fingerprint(cert_path: Path) -> str:
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes

    cert = x509.load_pem_x509_certificate(cert_path.read_bytes())
    return cert.fingerprint(hashes.SHA256()).hex(":").upper()


def create_phone_app(
    service: CaptureService, links: PhoneLinks, scan3d: "Scan3DManager | None" = None
) -> FastAPI:
    app = FastAPI(title="capture phone", docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)

    @app.middleware("http")
    async def guard(request: Request, call_next: Any) -> Any:
        parts = request.url.path.strip("/").split("/")
        session_id = (
            links.resolve(parts[1], service.now()) if len(parts) >= 2 and parts[0] == "p" else None
        )
        if session_id is None:
            response: Any = JSONResponse(
                status_code=404, content={"detail": "Linkul a expirat. Cere unul nou pe calculator."}
            )
        elif len(parts) > 2 and request.headers.get("x-phone-ui") != "1":
            response = JSONResponse(status_code=403, content={"detail": "missing X-Phone-UI header"})
        else:
            request.state.session_id = session_id
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"  # the token is in the path
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.get("/p/{token}", response_class=HTMLResponse)
    def page(token: str) -> str:
        return resources.files("capture").joinpath("phone.html").read_text(encoding="utf-8")

    @app.get("/p/{token}/api/report")
    def report(token: str, request: Request) -> dict[str, Any]:
        return _phone_report(service.report(request.state.session_id))

    @app.post("/p/{token}/api/frames", status_code=202)
    def frames(
        token: str,
        request: Request,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        return _phone_report(analyze_uploads(service, request.state.session_id, files, mirrored))

    @app.post("/p/{token}/api/scan3d", status_code=202)
    def scan3d_start(
        token: str,
        request: Request,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        """A longer clip for the full-head model (ADR capture-0008); runs on the computer."""
        if scan3d is None or len(files) != 1:
            raise HTTPException(status_code=404, detail="3D scan is not available")
        return scan3d.start(request.state.session_id, files[0].file, files[0].filename or "scan.webm",
                            mirrored).to_dict()

    @app.get("/p/{token}/api/scan3d")
    def scan3d_status(token: str, request: Request) -> dict[str, Any]:
        status = scan3d.status(request.state.session_id) if scan3d is not None else None
        return status or {"state": "none"}

    return app


def _phone_report(rep: dict[str, Any]) -> dict[str, Any]:
    """The phone needs the per-angle result, not the ids of the session or the asset."""
    consent = rep.get("consent")
    return {
        "state": rep["state"],
        "attempts": rep["attempts"],
        "complete": rep["complete"],
        "angles": rep["angles"],
        "limits": rep["limits"],
        "sweep": rep["sweep"],
        "analysis": rep.get("analysis"),
        "subject_label": None if consent is None else consent["subject_label"],
        "consent_expires_at": None if consent is None else consent["expires_at"],
    }


class PhoneServer:
    """Runs the phone app over HTTPS on the local network, in a background thread."""

    def __init__(
        self, service: CaptureService, *, host: str | None = None, port: int = DEFAULT_PORT,
        scan3d: "Scan3DManager | None" = None,
    ) -> None:
        self.links = PhoneLinks()
        self.host = host or detect_lan_ip()
        self.port = port
        self.fingerprint: str | None = None
        self._app = create_phone_app(service, self.links, scan3d)
        self._tmp: tempfile.TemporaryDirectory[str] | None = None
        self._server: Any = None
        self._thread: threading.Thread | None = None

    @property
    def base_url(self) -> str:
        return f"https://{self.host}:{self.port}"

    def link_url(self, token: str) -> str:
        return f"{self.base_url}/p/{token}"

    def start(self) -> None:
        import uvicorn

        self._tmp = tempfile.TemporaryDirectory(prefix="statueto-phone-")
        cert, key = make_self_signed_cert(self.host, Path(self._tmp.name))
        self.fingerprint = cert_fingerprint(cert)
        config = uvicorn.Config(
            self._app, host="0.0.0.0", port=self.port, ssl_certfile=str(cert),
            ssl_keyfile=str(key), access_log=False, log_level="warning",
        )
        self._server = uvicorn.Server(config)
        self._thread = threading.Thread(target=self._server.run, name="capture-phone", daemon=True)
        self._thread.start()
        log.warning("phone scanning on %s (same Wi-Fi; certificate SHA-256 %s)",
                    self.base_url, self.fingerprint)

    def stop(self) -> None:
        self.links.revoke_all()
        if self._server is not None:
            self._server.should_exit = True
        if self._thread is not None:
            self._thread.join(10)
            self._thread = None
        if self._tmp is not None:
            self._tmp.cleanup()
            self._tmp = None
