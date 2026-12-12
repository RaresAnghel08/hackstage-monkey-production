from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from test_service import ALL, T0, Clock, png_bytes, raw_files, scripted_factory

from capture.api import create_app
from capture.consent import (
    REQUIRED_SCOPES,
    STATEMENT_VERSION,
    ConsentError,
    record_consent,
)
from capture.package import FictionalOnlyViolation
from capture.service import CaptureService
from capture.session import SessionState
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier


def consent(clock, **kw):
    args = {
        "subject_label": "Jurat 1", "statement_version": STATEMENT_VERSION, "accepted": True,
        "scopes": set(REQUIRED_SCOPES), "organizer_exception_ref": "email organizatori 12.12",
        "now": clock(),
    }
    args.update(kw)
    return record_consent(**args)


def demo_service(tmp_path, clock, *scripts, demo=True):
    return CaptureService(
        analyzer_factory=scripted_factory(*scripts), storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), demo_consent_mode=demo, clock=clock,
    )


def package_files(tmp_path):
    return [p for p in (tmp_path / "store" / "identity-packages").rglob("*") if p.is_file()]


@pytest.mark.parametrize("bad", [
    {"accepted": False},
    {"statement_version": "old"},
    {"scopes": {"capture"}},
    {"subject_label": " "},
    {"organizer_exception_ref": ""},
])
def test_invalid_consent_rejected(bad):
    with pytest.raises(ConsentError):
        consent(Clock(), **bad)


def test_expiry_limits():
    clock = Clock()
    assert consent(clock).expires_at == T0 + timedelta(hours=24)
    with pytest.raises(ConsentError):
        consent(clock, expires_at=T0 + timedelta(hours=73))
    with pytest.raises(ConsentError):
        consent(clock, expires_at=T0 - timedelta(minutes=1))


def test_real_person_needs_demo_mode_and_consent(tmp_path):
    clock = Clock()
    with pytest.raises(FictionalOnlyViolation):
        demo_service(tmp_path, clock, demo=False).create_session("real_creator", "guided_video")
    svc = demo_service(tmp_path, clock)
    with pytest.raises(ConsentError):
        svc.create_session("real_creator", "guided_video")
    with pytest.raises(ConsentError):
        svc.create_session("fictional", "generated", consent=consent(clock))


def test_consented_scan_packages_then_withdrawal_erases_everything(tmp_path):
    clock = Clock()
    svc = demo_service(tmp_path, clock, ALL)
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    pkg = svc.build_package(s.id)
    assert pkg["identity_kind"] == "real_creator" and package_files(tmp_path)

    svc.withdraw_consent(s.asset_id)
    assert s.state is SessionState.PURGED and s.purge_reason == "consent_withdrawn"
    assert raw_files(tmp_path) == [] and package_files(tmp_path) == []
    with pytest.raises(KeyError):
        svc.packages.get(s.asset_id, 1)
    assert [e.type for e in svc.outbox.events][-2:] == ["consent.withdrawn", "identity.asset.erased"]


def test_expired_consent_blocks_work_and_purge_erases(tmp_path):
    clock = Clock()
    svc = demo_service(tmp_path, clock, ALL)
    s = svc.create_session("real_creator", "multi_angle_photos",
                           consent=consent(clock, expires_at=T0 + timedelta(hours=2)))
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    clock.now = T0 + timedelta(hours=3)
    with pytest.raises(ConsentError):
        svc.analyze_photos(s.id, [png_bytes()])
    assert svc.purge() == [s.id]
    assert package_files(tmp_path) == [] and s.purge_reason == "consent_expired"


def test_api_consent_flow(tmp_path):
    clock = Clock()
    svc = demo_service(tmp_path, clock, ALL)
    token = "test-token-0123456789"
    h = {"X-Internal-Token": token}
    client = TestClient(create_app(svc, token))

    statement = client.get("/consent-statement", headers=h).json()
    assert statement["version"] == STATEMENT_VERSION and "Higgsfield" in statement["text"]

    body = {"identity_kind": "real_creator", "source": "multi_angle_photos"}
    assert client.post("/capture-sessions", headers=h, json=body).status_code == 403

    body["consent"] = {"subject_label": "Jurat 1", "statement_version": STATEMENT_VERSION,
                       "accepted": True, "scopes": statement["required_scopes"],
                       "organizer_exception_ref": "email organizatori 12.12"}
    r = client.post("/capture-sessions", headers=h, json=body)
    assert r.status_code == 201 and r.json()["consent_id"].startswith("cns_")
    asset = r.json()["asset_id"]
    assert svc.outbox.of_type("consent.recorded")

    r = client.post(f"/identity-assets/{asset}/withdraw-consent", headers=h)
    assert r.status_code == 200 and len(r.json()["erased_sessions"]) == 1
    assert client.post("/identity-assets/ast_none/withdraw-consent", headers=h).status_code == 404
