"""Phone pairing for the self-test (ADR capture-0007)."""

import os
import ssl
import time
from datetime import timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from test_devui_and_generation_api import DEV, TOKEN, consent_body
from test_service import ALL, T0, Clock, png_bytes, scripted_factory

from capture.api import create_app
from capture.phone import (
    PhoneLinks,
    PhoneServer,
    cert_fingerprint,
    create_phone_app,
    detect_lan_ip,
    make_self_signed_cert,
)
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier

PH = {"X-Phone-UI": "1"}


class FakePhone:
    """PhoneServer without the network listener."""

    def __init__(self) -> None:
        self.links = PhoneLinks()
        self.fingerprint = "AB:CD"

    def link_url(self, token: str) -> str:
        return f"https://192.168.1.20:8443/p/{token}"


def setup(tmp_path, clock, *scripts):
    svc = CaptureService(
        analyzer_factory=scripted_factory(*scripts), storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), demo_consent_mode=True, clock=clock,
    )
    phone = FakePhone()
    desk = TestClient(create_app(svc, TOKEN, dev_ui=True, phone=phone))
    mobile = TestClient(create_phone_app(svc, phone.links))
    return svc, phone, desk, mobile


def test_links_expire_rotate_and_store_only_hashes():
    links = PhoneLinks(ttl=timedelta(minutes=15))
    token, expires = links.create("cap_a", T0)
    assert expires == T0 + timedelta(minutes=15)
    assert links.resolve(token, T0) == "cap_a"
    assert token not in repr(links._links)  # only the SHA-256 is kept
    assert links.resolve(token, T0 + timedelta(minutes=15)) is None  # expired
    old, _ = links.create("cap_a", T0)
    new, _ = links.create("cap_a", T0)
    assert links.resolve(old, T0) is None and links.resolve(new, T0) == "cap_a"
    links.revoke_session("cap_a")
    assert links.resolve(new, T0) is None
    assert links.resolve("guess", T0) is None


def test_phone_link_needs_phone_mode(tmp_path):
    svc = CaptureService(
        analyzer_factory=scripted_factory(), storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), demo_consent_mode=True, clock=Clock(),
    )
    client = TestClient(create_app(svc, TOKEN, dev_ui=True))
    s = client.post("/dev/api/sessions", headers=DEV, json=consent_body()).json()
    assert client.get("/dev/api/config", headers=DEV).json()["phone"] is False
    r = client.post(f"/dev/api/sessions/{s['capture_session_id']}/phone-link", headers=DEV)
    assert r.status_code == 404 and "CAPTURE_DEV_PHONE" in r.json()["detail"]


def test_phone_scan_flow(tmp_path):
    clock = Clock()
    _svc, _phone, desk, mobile = setup(tmp_path, clock, ALL)
    s = desk.post("/dev/api/sessions", headers=DEV, json=consent_body()).json()
    sid = s["capture_session_id"]
    assert desk.get("/dev/api/config", headers=DEV).json()["phone"] is True

    link = desk.post(f"/dev/api/sessions/{sid}/phone-link", headers=DEV).json()
    assert link["qr_svg"].startswith("<svg") and link["certificate_sha256"] == "AB:CD"
    path = link["url"].removeprefix("https://192.168.1.20:8443")

    page = mobile.get(path)
    assert page.status_code == 200 and "Scanare cu telefonul" in page.text
    assert page.headers["referrer-policy"] == "no-referrer"
    assert page.headers["cache-control"] == "no-store"

    assert mobile.get(f"{path}/api/report").status_code == 403  # missing X-Phone-UI
    rep = mobile.get(f"{path}/api/report", headers=PH).json()
    assert rep["subject_label"] == "Test Rares" and rep["attempts"] == 0
    assert "capture_session_id" not in rep and "asset_id" not in rep

    files = [("files", (f"p{i}.png", png_bytes(), "image/png")) for i in range(5)]
    up = mobile.post(f"{path}/api/frames", headers=PH, files=files)
    assert up.status_code == 202 and up.json()["complete"]
    # The desktop sees the phone's result and goes on to build the package.
    assert desk.get(f"/dev/api/sessions/{sid}/report", headers=DEV).json()["complete"]
    pkg = desk.post(f"/dev/api/sessions/{sid}/package", headers=DEV).json()
    assert pkg["version"] == 1

    # Withdrawal revokes the link.
    desk.post(f"/dev/api/assets/{pkg['asset_id']}/withdraw", headers=DEV)
    assert mobile.get(path).status_code == 404


def test_phone_app_serves_nothing_else(tmp_path):
    clock = Clock()
    _svc, phone, desk, mobile = setup(tmp_path, clock)
    s = desk.post("/dev/api/sessions", headers=DEV, json=consent_body()).json()
    token, _ = phone.links.create(s["capture_session_id"], clock())
    for path in ["/", "/dev/", "/dev/api/config", "/consent-statement",
                 f"/identity-assets/{s['asset_id']}/status", "/p/wrong-token",
                 f"/p/{token}/../../dev/"]:
        assert mobile.get(path, headers=PH).status_code == 404, path
    clock.now = T0 + timedelta(minutes=16)
    assert mobile.get(f"/p/{token}").status_code == 404  # expired


def test_self_signed_certificate(tmp_path):
    cert, key = make_self_signed_cert("192.168.1.20", tmp_path)
    from cryptography import x509

    parsed = x509.load_pem_x509_certificate(cert.read_bytes())
    san = parsed.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    assert [str(ip) for ip in san.get_values_for_type(x509.IPAddress)] == ["192.168.1.20"]
    assert len(cert_fingerprint(cert).split(":")) == 32
    if os.name != "nt":  # POSIX mode bits; on Windows the user-profile ACL protects the file
        assert key.stat().st_mode & 0o077 == 0
    assert detect_lan_ip().count(".") == 3


def test_phone_server_speaks_https(tmp_path):
    svc = CaptureService(
        analyzer_factory=scripted_factory(), storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), clock=Clock(),
    )
    server = PhoneServer(svc, host="127.0.0.1", port=18443)
    server.start()
    try:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE  # self-signed on purpose; the test checks TLS is on
        for _ in range(50):
            try:
                r = httpx.get(f"{server.base_url}/p/nope", verify=ctx)
                break
            except httpx.ConnectError:
                time.sleep(0.1)
        else:
            pytest.fail("phone server did not start")
        assert r.status_code == 404 and r.url.scheme == "https"
    finally:
        server.stop()
