from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from capture.package import FictionalOnlyViolation
from capture.service import CaptureService, PackageBlocked
from capture.session import SessionState
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import ScriptedAnalyzer, frame_rgb, scripted_factory, write_video

T0 = datetime(2026, 12, 12, 10, 0, tzinfo=UTC)
LEFT_HALF = [0, 0, 37, 37, 85, 85, None, 15]  # 15 is between bins: ignored
RIGHT_HALF = [-37, -85, -55, None]  # -55 is between bins
ALL = [0, 37, -37, 85, -85]


class Clock:
    def __init__(self) -> None:
        self.now = T0

    def __call__(self) -> datetime:
        return self.now


def make_service(tmp_path, *scripts, fictional_only=True, clock=None):
    return CaptureService(
        analyzer_factory=scripted_factory(*scripts),
        storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(),
        fictional_only=fictional_only,
        clock=clock or Clock(),
    )


def raw_files(tmp_path) -> list[Path]:
    return [p for p in (tmp_path / "store" / "raw-captures").rglob("*") if p.is_file()]


def png_bytes() -> bytes:
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.fromarray(frame_rgb()).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def clip(tmp_path):
    path = tmp_path / "clip.avi"
    write_video(path, n_frames=40)  # 10 sampled frames at 8 fps
    return path


def test_video_retake_package_and_purge(tmp_path, clip):
    clock = Clock()
    svc = make_service(tmp_path, LEFT_HALF, RIGHT_HALF, clock=clock)
    s = svc.create_session("fictional", "guided_video")

    first = svc.analyze_video_file(s.id, clip)
    assert s.state is SessionState.NEEDS_RETAKE
    assert [str(a) for a in first.retake_angles()] == ["three_quarter_right", "profile_right"]
    assert len(raw_files(tmp_path)) == 3  # only the best frame per accepted angle

    svc.analyze_video_file(s.id, clip)  # retake covers only the right side
    assert s.state is SessionState.READY_FOR_REVIEW
    assert len(raw_files(tmp_path)) == 5  # upload itself already deleted
    assert len(svc.outbox.of_type("capture.session.completed")) == 1
    report = svc.report(s.id)
    assert report["complete"] and report["attempts"] == 2
    assert {a["status"] for a in report["angles"]} == {"accepted"}

    pkg = svc.build_package(s.id)
    assert pkg["version"] == 1 and len(pkg["references"]) == 5
    assert pkg["preview"]["turntable_uri"].endswith(".webp")
    assert pkg["provenance"]["capture_session_id"] == s.id
    for ref in pkg["references"]:
        assert len(svc.storage.get(ref["uri"])) > 0
    assert svc.build_package(s.id)["version"] == 1  # idempotent
    assert len(svc.outbox.of_type("identity.package.version_created")) == 1

    assert svc.purge(T0 + timedelta(days=6)) == []
    assert svc.purge(T0 + timedelta(days=8)) == [s.id]
    assert raw_files(tmp_path) == [] and s.state is SessionState.PURGED
    assert svc.packages.get(s.asset_id, 1)["content_hash"] == pkg["content_hash"]


def test_photos_complete_in_one_attempt(tmp_path):
    svc = make_service(tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    report = svc.analyze_photos(s.id, [png_bytes()] * 5)
    assert report.complete
    assert svc.build_package(s.id)["provenance"]["source"] == "generated"


def test_new_session_for_same_asset_creates_version_two(tmp_path):
    svc = make_service(tmp_path, ALL, ALL)
    s1 = svc.create_session("fictional", "generated")
    svc.analyze_photos(s1.id, [png_bytes()] * 5)
    svc.build_package(s1.id)
    s2 = svc.create_session("fictional", "generated", asset_id=s1.asset_id)
    svc.analyze_photos(s2.id, [png_bytes()] * 5)
    assert svc.build_package(s2.id)["version"] == 2  # provenance differs: new session


def test_no_face_reports_no_face(tmp_path, clip):
    svc = make_service(tmp_path, [None] * 20)
    s = svc.create_session("fictional", "guided_video")
    report = svc.analyze_video_file(s.id, clip)
    assert {str(r) for r in report.missing.values()} == {"no_face"}


def test_real_creator_blocked(tmp_path):
    with pytest.raises(FictionalOnlyViolation):
        make_service(tmp_path).create_session("real_creator", "guided_video")
    svc = make_service(tmp_path, ALL, fictional_only=False)
    s = svc.create_session("real_creator", "multi_angle_photos")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    with pytest.raises(PackageBlocked, match="no identity verifier"):
        svc.build_package(s.id)


def test_package_before_ready_is_blocked(tmp_path):
    svc = make_service(tmp_path)
    s = svc.create_session("fictional", "generated")
    with pytest.raises(PackageBlocked):
        svc.build_package(s.id)


def test_analyzer_crash_restores_state_and_keeps_nothing(tmp_path, clip):
    svc = CaptureService(
        analyzer_factory=lambda mode: ScriptedAnalyzer(ALL, fail_at=2),
        storage=LocalStorage(tmp_path / "store"), verifier=FictionalOnlyVerifier(),
    )
    s = svc.create_session("fictional", "guided_video")
    with pytest.raises(RuntimeError):
        svc.analyze_video_file(s.id, clip)
    assert s.state is SessionState.CREATED and s.selected == {}
    assert raw_files(tmp_path) == []


def test_abandoned_sessions_are_purged(tmp_path, clip):
    svc = make_service(tmp_path, LEFT_HALF)
    s = svc.create_session("fictional", "guided_video")
    svc.analyze_video_file(s.id, clip)
    assert svc.purge(T0 + timedelta(hours=25)) == [s.id]
    assert s.purge_reason == "abandoned" and raw_files(tmp_path) == []


def test_withdrawal_drops_raw_data_and_bindings(tmp_path):
    svc = make_service(tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    svc.packages.bind_provider_handle(s.asset_id, 1, "higgsfield_soul_id", "h1")
    assert svc.handle_creator_withdrawn(s.asset_id) == 1
    assert svc.packages.get(s.asset_id, 1)["provider_handles"] == {}
    assert raw_files(tmp_path) == []


def test_unsupported_upload_type(tmp_path):
    import io

    from capture.ingest import IngestError

    svc = make_service(tmp_path)
    s = svc.create_session("fictional", "guided_video")
    with pytest.raises(IngestError):
        svc.analyze_video_stream(s.id, io.BytesIO(b"x"), "clip.exe")


def test_report_explains_failures(tmp_path, clip):
    svc = make_service(tmp_path, [0, 30, 52, -40])
    s = svc.create_session("fictional", "guided_video")
    svc.analyze_video_file(s.id, clip)
    rep = svc.report(s.id)
    assert rep["sweep"]["max_yaw_left"] == 52 and rep["sweep"]["max_yaw_right"] == -40
    assert rep["sweep"]["frames_with_face"] == 4 and rep["sweep"]["frames"] == 10
    assert rep["limits"]["min_face_height_px"] == 260
    by_angle = {a["angle"]: a for a in rep["angles"]}
    assert by_angle["profile_left"]["reason"] == "angle_not_captured"
    assert by_angle["profile_left"]["detail"] is None
