"""3D path plumbing (design.md §3.7, ADR capture-0002) with a deterministic fake backend.

No real reconstruction runs here: the fake returns the references as renders and a tiny GLB
built in code. Images are synthetic test patterns, never faces.
"""

import csv
import io
import json
import os

import jsonschema
import numpy as np
import pytest
from PIL import Image
from test_consent import consent, demo_service
from test_postgres import db, db_url, pg_service  # noqa: F401 - fixtures for the PG test
from test_service import ALL, Clock, make_service, png_bytes

from capture import cli
from capture.coverage import TARGET_YAW
from capture.domain import ANGLE_ORDER, Angle, FaceObservation, Frame
from capture.glb import GlbError, validate_glb, write_glb
from capture.package import load_schema
from capture.quality import to_gray
from capture.reconstruction import (
    ReconstructedHead,
    ReviewConfig,
    attach_reconstruction,
    evaluate_backend,
    load_package_references,
    review_reconstruction,
    write_report,
)
from capture.storage import RAW
from capture.verify import ConsistencyResult, FictionalOnlyVerifier
from conftest import checkerboard

TRIANGLE = write_glb([(0, 0, 0), (1, 0, 0), (0, 1, 0)], [0, 1, 2], generator="fake")


class FakeBackend:
    """Deterministic stand-in: renders are the references, the GLB is one triangle."""

    id = "fake-passthrough"
    version = "0.0.1"

    def __init__(self, dark=(), glb=TRIANGLE, fail=False, drop=()):
        self.dark = {Angle(a) for a in dark}
        self.drop = {Angle(a) for a in drop}
        self.glb = glb
        self.fail = fail
        self.calls = 0
        self.seen: dict[Angle, bytes] = {}

    def reconstruct(self, references):
        self.calls += 1
        if self.fail:
            raise RuntimeError("reconstruction diverged")
        self.seen = dict(references)
        return ReconstructedHead(handle=dict(references), cost_minor=42, currency="EUR")

    def export_glb(self, head):
        return self.glb

    def render(self, head, angles):
        out = {}
        for a in angles:
            if a in self.drop:
                continue
            out[a] = _png(np.zeros((600, 600, 3), np.uint8)) if a in self.dark else head.handle[a]
        return out


class RenderAnalyzer:
    """Test double for MediaPipe on renders: yaw from the render's angle, centre crop as face."""

    def analyze(self, frame: Frame) -> FaceObservation | None:
        angle = Angle(frame.frame_id.removeprefix("render-"))
        h, w = frame.rgb.shape[:2]
        crop = to_gray(frame.rgb[h // 4: 3 * h // 4, w // 4: 3 * w // 4])
        return FaceObservation(
            frame_id=frame.frame_id, yaw=TARGET_YAW[angle], pitch=0.0, roll=0.0,
            face_height_px=h // 2, landmark_visibility=1.0, face_crop=crop,
            face_box=(w // 4, h // 4, w // 2, h // 2),
        )

    def close(self) -> None:
        pass


def analyzer_factory(mode):
    return RenderAnalyzer()


class Refuser:
    def verify(self, identity_kind, references):
        return ConsistencyResult(passed=False, reason="renders look like someone else")


def _png(rgb: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="PNG")
    return buf.getvalue()


def pattern_png(size: int = 768) -> bytes:
    board = checkerboard(size=size, square=8)
    return _png(np.repeat(board[:, :, None], 3, axis=2).astype(np.uint8))


def packaged(tmp_path):
    svc = make_service(tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    return svc, svc.build_package(s.id)


def attach(svc, asset_id, backend, verifier=None, **kw):
    return attach_reconstruction(
        svc, asset_id, backend, analyzer_factory=analyzer_factory,
        verifier=verifier or FictionalOnlyVerifier(), **kw,
    )


def glb_files(tmp_path):
    return [p for p in (tmp_path / "store" / "identity-packages").rglob("*.glb")]


# ---- acceptance flow --------------------------------------------------------------------


def test_passing_review_creates_version_two_with_glb(tmp_path):
    svc, v1 = packaged(tmp_path)
    result = attach(svc, v1["asset_id"], FakeBackend())

    assert result.new_version == 2 and result.review.accepted
    v2 = svc.packages.get(v1["asset_id"], 2)
    jsonschema.validate(v2, load_schema())
    assert v2["export_formats"] == ["reference_bundle_png", "glb"]
    assert v2["references"] == v1["references"]  # 2D references stay the portable source
    assert v2["preview"]["turntable_uri"] == v1["preview"]["turntable_uri"]
    assert v2["provenance"]["reconstruction"] == {
        "backend": "fake-passthrough", "version": "0.0.1",
        "quality_score": result.review.quality_score,
    }
    assert v2["provenance"]["pipeline_version"] == v1["provenance"]["pipeline_version"]
    assert validate_glb(svc.storage.get(v2["preview"]["glb_uri"])).meshes == 1
    assert svc.packages.get(v1["asset_id"], 1) == v1  # v1 unchanged (I-4)
    events = svc.outbox.of_type("identity.package.version_created")
    assert [e.payload["version"] for e in events] == [1, 2]
    assert result.review.cost_minor == 42 and result.review.currency == "EUR"

    again = attach(svc, v1["asset_id"], FakeBackend())  # same inputs: same version
    assert again.new_version == 2 and len(glb_files(tmp_path)) == 1
    assert len(svc.outbox.of_type("identity.package.version_created")) == 2


@pytest.mark.parametrize(("backend", "verifier", "reason"), [
    (FakeBackend(dark=["profile_left"]), None, "renders_failed_quality"),
    (FakeBackend(drop=["front"]), None, "renders_failed_quality"),
    (FakeBackend(glb=b"not a glb at all, sorry"), None, "glb_invalid"),
    (FakeBackend(fail=True), None, "backend_failed:RuntimeError"),
    (FakeBackend(), Refuser(), "identity_inconsistent"),
])
def test_failing_review_keeps_the_2d_package(tmp_path, backend, verifier, reason):
    svc, v1 = packaged(tmp_path)
    result = attach(svc, v1["asset_id"], backend, verifier)
    assert result.new_version is None and not result.review.accepted
    assert result.review.reason == reason
    assert svc.packages.latest_core(v1["asset_id"])["version"] == 1
    assert glb_files(tmp_path) == []
    assert len(svc.outbox.of_type("identity.package.version_created")) == 1


def test_render_reasons_are_reported_per_angle(tmp_path):
    svc, v1 = packaged(tmp_path)
    review = attach(svc, v1["asset_id"], FakeBackend(dark=["profile_left"],
                                                     drop=["front"])).review
    by_angle = {r.angle: r for r in review.renders}
    assert by_angle["profile_left"].reasons == ("too_blurry", "too_dark")  # black render
    assert by_angle["front"].reasons == ("missing_render",)
    assert by_angle["three_quarter_left"].passed
    assert review.consistency_passed is None  # not run when renders already failed


def test_quality_threshold_blocks_low_scores(tmp_path):
    svc, v1 = packaged(tmp_path)
    # The fake's checkerboard renders score a perfect 1.0, so only an unreachable bar fails.
    result = attach(svc, v1["asset_id"], FakeBackend(),
                    config=ReviewConfig(min_quality_score=1.01))
    assert result.review.reason == "quality_below_threshold" and result.new_version is None


def test_real_creator_is_skipped_without_calling_the_backend(tmp_path):
    clock = Clock()
    svc = demo_service(tmp_path, clock, ALL)
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    backend = FakeBackend()
    result = attach(svc, s.asset_id, backend)
    assert result.skipped == "fictional_only" and result.review is None
    assert backend.calls == 0 and svc.packages.latest_core(s.asset_id)["version"] == 1


def test_only_approved_references_are_read(tmp_path):
    svc, v1 = packaged(tmp_path)
    read: list[str] = []
    get = svc.storage.get

    def spy(uri):
        read.append(uri)
        return get(uri)

    svc.storage.get = spy
    backend = FakeBackend()
    attach(svc, v1["asset_id"], backend)
    assert read and not any(f"/{RAW}/" in u or u.startswith(f"local://{RAW}") for u in read)
    assert {svc.storage.get(r["uri"]) for r in v1["references"]} == set(backend.seen.values())

    raw_uri = svc.storage.put(RAW, "cap_x/selected/f.png", png_bytes())
    tampered = {**v1, "references": [{**v1["references"][0], "uri": raw_uri}]}
    with pytest.raises(ValueError, match="identity-packages"):
        load_package_references(svc, tampered)
    tampered = {**v1, "references": [{**v1["references"][0], "sha256": "0" * 64}]}
    with pytest.raises(ValueError, match="sha256"):
        load_package_references(svc, tampered)


def test_unknown_asset(tmp_path):
    svc, _ = packaged(tmp_path)
    with pytest.raises(KeyError):
        attach(svc, "ast_01JF0000000000000000000000", FakeBackend())


# ---- evaluation harness -----------------------------------------------------------------


def references() -> dict[Angle, bytes]:
    data = pattern_png()
    return {a: data for a in ANGLE_ORDER}


def test_harness_report_shape(tmp_path):
    rows = evaluate_backend(
        FakeBackend(dark=["profile_right"]),
        [("char-a", references()), ("char-b", {Angle.FRONT: pattern_png()})],
        analyzer_factory=analyzer_factory, verifier=FictionalOnlyVerifier(),
    )
    good = evaluate_backend(FakeBackend(), [("char-c", references())],
                            analyzer_factory=analyzer_factory, verifier=FictionalOnlyVerifier())
    json_path, csv_path = write_report(rows + good, tmp_path / "out")

    doc = json.loads(json_path.read_text())
    assert doc["schema"] == "capture-eval-3d/v1" and doc["backend"] == "fake-passthrough"
    summary = doc["summary"]
    assert summary["assets"] == 3 and summary["accepted"] == 1
    assert summary["glb_success"] == 2 and summary["glb_success_rate"] == pytest.approx(0.6667)
    assert summary["render_failures"] == {"profile_right:too_blurry": 1, "profile_right:too_dark": 1}
    assert summary["total_cost_minor"] == 84
    assert [r["reason"] for r in doc["rows"]] == [
        "renders_failed_quality", "references_incomplete", None
    ]
    assert all("glb" not in r for r in doc["rows"])  # no binary in the report

    with csv_path.open(newline="") as f:
        lines = list(csv.DictReader(f))
    assert [r["asset"] for r in lines] == ["char-a", "char-b", "char-c"]
    assert lines[0]["profile_right_pass"] == "False"
    assert lines[0]["profile_right_reasons"] == "too_blurry;too_dark"
    assert lines[2]["accepted"] == "True" and float(lines[2]["wall_time_s"]) >= 0


def test_harness_refuses_real_creators():
    with pytest.raises(ValueError):
        evaluate_backend(FakeBackend(), [], analyzer_factory=analyzer_factory,
                         verifier=FictionalOnlyVerifier(), identity_kind="real_creator")


def test_review_records_wall_time():
    ticks = iter([10.0, 12.5])
    review = review_reconstruction(
        backend=FakeBackend(), references=references(), identity_kind="fictional",
        analyzer_factory=analyzer_factory, verifier=FictionalOnlyVerifier(),
        clock=lambda: next(ticks),
    )
    assert review.accepted and review.wall_time_s == 2.5


def test_cli_eval_3d(tmp_path, monkeypatch, capsys):
    assets = tmp_path / "assets"
    for name in ("char-a", "char-b"):
        folder = assets / name
        folder.mkdir(parents=True)
        for angle in ANGLE_ORDER:
            (folder / f"{angle}.png").write_bytes(pattern_png(640))
    monkeypatch.setattr(cli, "_mediapipe_factory", lambda model: analyzer_factory)
    out = tmp_path / "report"
    code = cli.main(["eval-3d", str(assets), "--backend", "test_reconstruction:FakeBackend",
                     "--out", str(out)])
    assert code == 0
    assert json.loads((out / "report.json").read_text())["summary"]["accepted"] == 2
    assert "report written" in capsys.readouterr().out


# ---- GLB --------------------------------------------------------------------------------


def test_glb_writer_and_validator():
    info = validate_glb(TRIANGLE)
    assert info.meshes == 1 and info.byte_length == len(TRIANGLE) and info.generator == "fake"
    bad_cases = [
        b"glTF" + TRIANGLE[4:12],  # truncated
        b"XXXX" + TRIANGLE[4:],  # bad magic
        TRIANGLE + b"\x00\x00\x00\x00",  # length mismatch
    ]
    for bad in bad_cases:
        with pytest.raises(GlbError):
            validate_glb(bad)
    with pytest.raises(GlbError):
        validate_glb(TRIANGLE, max_bytes=10)
    with pytest.raises(ValueError):
        write_glb([(0, 0, 0)], [0, 1, 2])


def test_glb_with_external_buffer_is_refused():
    import struct

    doc = json.dumps({"asset": {"version": "2.0"}, "meshes": [{"primitives": []}],
                      "buffers": [{"uri": "https://example.invalid/x.bin", "byteLength": 4}]})
    js = doc.encode() + b" " * (-len(doc) % 4)
    glb = struct.pack("<III", 0x46546C67, 2, 20 + len(js)) + struct.pack(
        "<II", len(js), 0x4E4F534A) + js
    with pytest.raises(GlbError, match="external"):
        validate_glb(glb)


# ---- Postgres ---------------------------------------------------------------------------


@pytest.mark.postgres
@pytest.mark.skipif(not os.environ.get("CAPTURE_TEST_DATABASE_URL"),
                    reason="CAPTURE_TEST_DATABASE_URL is not set")
def test_attach_on_postgres(db, tmp_path):  # noqa: F811 - pytest fixture
    svc = pg_service(db, tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    assert attach(svc, s.asset_id, FakeBackend()).new_version == 2
    v2 = svc.packages.get(s.asset_id, 2)
    assert v2["provenance"]["reconstruction"]["backend"] == "fake-passthrough"
    assert [e.payload["version"] for e in svc.outbox.of_type(
        "identity.package.version_created")] == [1, 2]
