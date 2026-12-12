"""Local self-test UI (CAPTURE_DEV_UI=true): consent, webcam capture, retakes, preview, drafts.

With CAPTURE_DEV_PHONE=true it also hands out pairing QR codes for capture.phone; the phone
talks to that separate listener, never to this app.

For the capture owner's own testing before the demo. It skips the internal token, so it
refuses anything that is not a same-origin request to localhost:
- the client must be a loopback address and the Host header must name localhost, which
  blocks DNS-rebinding;
- every request except the page itself must carry `X-Dev-UI: 1`, a custom header that other sites cannot send
  without a CORS preflight, which this app never grants.
"""

import os
from importlib import resources
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse, Response

from capture.api import (
    CreateSession,
    analyze_uploads,
    consent_statement_dict,
    create_session_from_body,
    install_error_handlers,
)
from capture.domain import Angle
from capture.service import CaptureService

if TYPE_CHECKING:
    from capture.phone import PhoneServer
    from capture.scan3d import Scan3DManager

# three.js for the 3D viewer, served from the web app's install (no CDN): read-only library code.
THREE_DIR = Path(__file__).resolve().parents[4] / "apps" / "web" / "node_modules" / "three"

LOOPBACK = {"127.0.0.1", "::1", "testclient"}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]", "testserver"}


def create_dev_app(
    service: CaptureService, phone: "PhoneServer | None" = None, scan3d: "Scan3DManager | None" = None
) -> FastAPI:
    app = FastAPI(title="capture dev UI", docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)

    @app.middleware("http")
    async def local_only(request: Request, call_next: Any) -> Any:
        client = request.client.host if request.client else ""
        host = request.headers.get("host", "").rsplit(":", 1)[0]
        if client not in LOOPBACK or host not in LOCAL_HOSTS:
            return JSONResponse(status_code=403, content={"detail": "dev UI is localhost-only"})
        # Mounted at /dev: the scope path keeps the mount prefix, so strip root_path first.
        path = request.scope.get("path", "")
        root = request.scope.get("root_path", "")
        relative = path[len(root):] if root and path.startswith(root) else path
        is_page = request.method == "GET" and (relative in {"", "/"} or relative.startswith("/vendor/three/"))
        if not is_page and request.headers.get("x-dev-ui") != "1":
            return JSONResponse(status_code=403, content={"detail": "missing X-Dev-UI header"})
        return await call_next(request)

    @app.get("/", response_class=HTMLResponse)
    def page() -> str:
        return resources.files("capture").joinpath("devui.html").read_text(encoding="utf-8")

    @app.get("/api/config")
    def config() -> dict[str, Any]:
        return {
            "demo_consent_mode": service.demo_consent_mode,
            "fictional_only": service.fictional_only,
            "generation_url": os.environ.get("GENERATION_URL", "http://localhost:8200"),
            "phone": phone is not None,
        }

    @app.get("/api/consent-statement")
    def statement() -> dict[str, Any]:
        return consent_statement_dict()

    @app.post("/api/sessions")
    def create(body: CreateSession) -> dict[str, Any]:
        return create_session_from_body(service, body)

    @app.post("/api/sessions/{session_id}/frames", status_code=202)
    def frames(
        session_id: str,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        return analyze_uploads(service, session_id, files, mirrored)

    @app.post("/api/sessions/{session_id}/phone-link")
    def phone_link(session_id: str) -> dict[str, Any]:
        """A QR code the phone scans to capture into this session (ADR capture-0007)."""
        if phone is None:
            return JSONResponse(  # type: ignore[return-value]
                status_code=404,
                content={"detail": "pornește cu CAPTURE_DEV_PHONE=true (self-test.ps1 -Phone)"},
            )
        import segno

        service.sessions.get(session_id)  # 404 for an unknown session
        token, expires = phone.links.create(session_id, service.now())
        url = phone.link_url(token)
        qr = segno.make(url, error="m").svg_inline(scale=5, dark="#000", light="#fff")
        return {"url": url, "qr_svg": qr, "expires_at": expires.isoformat(),
                "certificate_sha256": phone.fingerprint}

    @app.get("/api/sessions/{session_id}/report")
    def report(session_id: str) -> dict[str, Any]:
        return service.report(session_id)

    @app.post("/api/sessions/{session_id}/package")
    def package(session_id: str) -> dict[str, Any]:
        return service.build_package(session_id)

    @app.get("/api/packages/{asset_id}/{version}/preview.webp")
    def preview(asset_id: str, version: int) -> Response:
        return Response(service.preview_webp(asset_id, version), media_type="image/webp",
                        headers={"Cache-Control": "no-store"})

    @app.get("/api/packages/{asset_id}/{version}/refs/{angle}.png")
    def ref(asset_id: str, version: int, angle: Angle) -> Response:
        return Response(service.reference_png(asset_id, version, angle), media_type="image/png",
                        headers={"Cache-Control": "no-store"})

    @app.get("/vendor/three/{path:path}")
    def three(path: str) -> Response:
        base = THREE_DIR.resolve()
        target = (base / path).resolve()
        if not target.is_relative_to(base) or target.suffix != ".js" or not target.is_file():
            raise HTTPException(status_code=404, detail="not found")
        return Response(target.read_bytes(), media_type="text/javascript")

    @app.get("/api/scan3d/available")
    def scan3d_available() -> dict[str, Any]:
        reason = scan3d.missing() if scan3d is not None else "disabled"
        return {"available": reason is None, "reason": reason}

    @app.post("/api/sessions/{session_id}/scan3d", status_code=202)
    def scan3d_start(
        session_id: str,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        if scan3d is None or len(files) != 1:
            raise HTTPException(status_code=404, detail="3D scan is not available")
        return scan3d.start(session_id, files[0].file, files[0].filename or "scan.webm", mirrored).to_dict()

    @app.get("/api/sessions/{session_id}/scan3d")
    def scan3d_status(session_id: str) -> dict[str, Any]:
        status = scan3d.status(session_id) if scan3d is not None else None
        return status or {"state": "none"}

    @app.get("/api/sessions/{session_id}/scan3d/model.glb")
    def scan3d_model(session_id: str) -> Response:
        if scan3d is None:
            raise HTTPException(status_code=404, detail="not found")
        return Response(scan3d.model(session_id), media_type="model/gltf-binary",
                        headers={"Cache-Control": "no-store"})

    @app.post("/api/assets/{asset_id}/withdraw")
    def withdraw(asset_id: str) -> dict[str, Any]:
        erased = service.withdraw_consent(asset_id)
        if scan3d is not None:
            scan3d.forget(erased)
        if phone is not None:
            for session_id in erased:
                phone.links.revoke_session(session_id)
        return {"asset_id": asset_id, "erased_sessions": erased}

    return app
