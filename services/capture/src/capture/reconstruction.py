"""3D path, pipeline stage S9 (design.md §3.7, ADR capture-0002).

No reconstruction backend ships here: the backend is chosen by a measured spike. This module
holds what every candidate plugs into:

- `ReconstructionBackend`, the interface a candidate implements;
- `review_reconstruction`, which reconstructs from the package's approved references (never
  raw frames), renders the five standard angles, runs the same quality checks the capture
  pipeline runs, checks identity consistency against the original references and validates
  the GLB;
- `attach_reconstruction`, which turns a passing review into a NEW package version with the
  GLB (I-4). A failing review keeps the 2D package: it is a metric, never a creator error;
- `evaluate_backend` and `write_report`, the spike's evaluation harness.
"""

import csv
import hashlib
import io
import json
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Protocol

import numpy as np
from numpy.typing import NDArray
from PIL import Image

from capture.analyzer import FaceAnalyzer, Mode
from capture.coverage import classify_angle
from capture.domain import ANGLE_ORDER, Angle, Frame
from capture.glb import GlbError, validate_glb
from capture.package import Reconstruction, Reference, build_package
from capture.quality import assess
from capture.service import CaptureService
from capture.storage import PACKAGES
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds
from capture.verify import IdentityVerifier

# Reasons a render can fail besides the capture Reason values (too_blurry, too_dark, ...).
MISSING_RENDER = "missing_render"
UNREADABLE_RENDER = "unreadable_render"
NO_FACE = "no_face"
WRONG_ANGLE = "wrong_angle"


@dataclass(frozen=True)
class ReconstructedHead:
    """A backend's result. `handle` is backend-specific (mesh, texture, splats, ...)."""

    handle: object
    cost_minor: int | None = None  # generation cost in integer minor units, when known
    currency: str | None = None


class ReconstructionBackend(Protocol):
    id: str
    version: str

    def reconstruct(self, references: Mapping[Angle, bytes]) -> ReconstructedHead:
        """Build a textured head from the approved reference PNGs."""
        ...

    def export_glb(self, head: ReconstructedHead) -> bytes: ...

    def render(self, head: ReconstructedHead, angles: Sequence[Angle]) -> dict[Angle, bytes]:
        """Render each angle as PNG or JPEG, framed like a normalized reference."""
        ...


@dataclass(frozen=True)
class ReviewConfig:
    min_quality_score: float = 0.5
    thresholds: Thresholds = DEFAULT_THRESHOLDS


@dataclass(frozen=True)
class RenderCheck:
    angle: str
    passed: bool
    reasons: tuple[str, ...]
    score: float | None
    yaw: float | None


@dataclass
class ReconstructionReview:
    backend: str
    backend_version: str
    accepted: bool
    reason: str | None
    renders: list[RenderCheck] = field(default_factory=list)
    consistency_passed: bool | None = None
    consistency_reason: str | None = None
    glb_ok: bool = False
    glb_error: str | None = None
    glb_bytes: int | None = None
    quality_score: float | None = None
    wall_time_s: float = 0.0
    cost_minor: int | None = None
    currency: str | None = None
    glb: bytes | None = field(default=None, repr=False)

    def to_dict(self) -> dict[str, Any]:
        out = asdict(self)
        out.pop("glb")
        out["renders"] = [{**asdict(r), "reasons": list(r.reasons)} for r in self.renders]
        return out


def review_reconstruction(
    *,
    backend: ReconstructionBackend,
    references: Mapping[Angle, bytes],
    identity_kind: str,
    analyzer_factory: Callable[[Mode], FaceAnalyzer],
    verifier: IdentityVerifier,
    config: ReviewConfig = ReviewConfig(),
    clock: Callable[[], float] = time.perf_counter,
) -> ReconstructionReview:
    """Reconstruct, render, check. Never raises for a backend failure; it records it."""
    started = clock()
    review = ReconstructionReview(
        backend=backend.id, backend_version=backend.version, accepted=False, reason=None
    )
    try:
        if set(references) != set(ANGLE_ORDER):
            review.reason = "references_incomplete"
            return review
        try:
            head = backend.reconstruct(references)
            review.cost_minor, review.currency = head.cost_minor, head.currency
            glb = backend.export_glb(head)
            renders = backend.render(head, ANGLE_ORDER)
        except Exception as e:  # noqa: BLE001 - a backend failure is a metric, not an error
            review.reason = f"backend_failed:{type(e).__name__}"
            return review

        try:
            info = validate_glb(glb)
            review.glb_ok, review.glb_bytes, review.glb = True, info.byte_length, glb
        except GlbError as e:
            review.glb_error = str(e)

        rgb: dict[Angle, NDArray[np.uint8]] = {}
        analyzer = analyzer_factory("image")
        try:
            for angle in ANGLE_ORDER:
                check, image = _check_render(angle, renders.get(angle), analyzer, config)
                review.renders.append(check)
                if image is not None:
                    rgb[angle] = image
        finally:
            analyzer.close()

        if all(r.passed for r in review.renders):
            originals = {a: _decode(references[a]) for a in ANGLE_ORDER}
            review.consistency_passed, review.consistency_reason = _consistency(
                verifier, identity_kind, originals, rgb
            )
        scores = [r.score or 0.0 for r in review.renders]
        review.quality_score = round(sum(scores) / len(scores), 4)

        if not review.glb_ok:
            review.reason = "glb_invalid"
        elif not all(r.passed for r in review.renders):
            review.reason = "renders_failed_quality"
        elif not review.consistency_passed:
            review.reason = "identity_inconsistent"
        elif review.quality_score < config.min_quality_score:
            review.reason = "quality_below_threshold"
        else:
            review.accepted = True
        return review
    finally:
        review.wall_time_s = round(clock() - started, 3)


def _check_render(
    angle: Angle, data: bytes | None, analyzer: FaceAnalyzer, config: ReviewConfig
) -> tuple[RenderCheck, NDArray[np.uint8] | None]:
    if data is None:
        return RenderCheck(str(angle), False, (MISSING_RENDER,), None, None), None
    try:
        image = _decode(data)
    except Exception:  # noqa: BLE001 - corrupt render
        return RenderCheck(str(angle), False, (UNREADABLE_RENDER,), None, None), None
    obs = analyzer.analyze(Frame(f"render-{angle}", image))
    if obs is None:
        return RenderCheck(str(angle), False, (NO_FACE,), None, None), image
    if classify_angle(obs.yaw, obs.pitch, obs.roll) != angle:
        return RenderCheck(str(angle), False, (WRONG_ANGLE,), None, obs.yaw), image
    result = assess(obs, angle, config.thresholds)
    reasons = tuple(str(r) for r in result.reasons)
    return RenderCheck(str(angle), result.passed, reasons, result.score, obs.yaw), image


def _consistency(
    verifier: IdentityVerifier,
    identity_kind: str,
    originals: dict[Angle, NDArray[np.uint8]],
    renders: dict[Angle, NDArray[np.uint8]],
) -> tuple[bool, str | None]:
    """Renders must be one person, and the same person as the original references.

    The verifier takes one image per angle, so it sees the renders alone, then two mixed sets
    (front from one source, the other angles from the other), which compare every render with
    original references.
    """
    sets = [
        renders,
        {a: (originals if a == Angle.FRONT else renders)[a] for a in ANGLE_ORDER},
        {a: (renders if a == Angle.FRONT else originals)[a] for a in ANGLE_ORDER},
    ]
    for images in sets:
        result = verifier.verify(identity_kind, images)
        if not result.passed:
            return False, result.reason or "identity consistency check failed"
    return True, None


def _decode(data: bytes) -> NDArray[np.uint8]:
    with Image.open(io.BytesIO(data)) as img:
        return np.asarray(img.convert("RGB"), dtype=np.uint8)


# ---- acceptance into a package version ------------------------------------------------


@dataclass
class AttachResult:
    asset_id: str
    base_version: int
    review: ReconstructionReview | None
    new_version: int | None
    skipped: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "asset_id": self.asset_id,
            "base_version": self.base_version,
            "new_version": self.new_version,
            "skipped": self.skipped,
            "review": None if self.review is None else self.review.to_dict(),
        }


def load_package_references(service: CaptureService, core: Mapping[str, Any]) -> dict[Angle, bytes]:
    """Approved reference bytes from C2, checked against the package's hashes.

    Only `identity-packages` URIs are followed: raw captures (C3) are never an input to 3D.
    """
    refs: dict[Angle, bytes] = {}
    for ref in core["references"]:
        uri = str(ref["uri"])
        if _bucket(uri) != PACKAGES:
            raise ValueError("references must come from the identity-packages bucket")
        data = service.storage.get(uri)
        if hashlib.sha256(data).hexdigest() != ref["sha256"]:
            raise ValueError(f"reference {ref['angle']} does not match its sha256")
        refs[Angle(ref["angle"])] = data
    return refs


def attach_reconstruction(
    service: CaptureService,
    asset_id: str,
    backend: ReconstructionBackend,
    *,
    analyzer_factory: Callable[[Mode], FaceAnalyzer],
    verifier: IdentityVerifier,
    config: ReviewConfig = ReviewConfig(),
) -> AttachResult:
    """Review a reconstruction of the latest version; on pass, create version N+1 with GLB."""
    latest = service.packages.latest_core(asset_id)
    if latest is None:
        raise KeyError(f"identity asset {asset_id} not found")
    base = int(latest["version"])
    if latest["identity_kind"] == "real_creator":
        # No consent scope covers 3D processing of a real face yet (ADR capture-0004), and
        # FICTIONAL_ONLY forbids it outright. The 2D package stays the asset.
        reason = "fictional_only" if service.fictional_only else "real_creator_not_supported"
        return AttachResult(asset_id, base, None, None, skipped=reason)

    review = review_reconstruction(
        backend=backend,
        references=load_package_references(service, latest),
        identity_kind=str(latest["identity_kind"]),
        analyzer_factory=analyzer_factory,
        verifier=verifier,
        config=config,
    )
    if not review.accepted or review.glb is None or review.quality_score is None:
        return AttachResult(asset_id, base, review, None)

    glb_sha = hashlib.sha256(review.glb).hexdigest()
    glb_uri = service.storage.put(PACKAGES, f"{asset_id}/glb/{glb_sha}.glb", review.glb)
    try:
        with service.db.transaction():
            current = service.packages.latest_core(asset_id)
            if current is None or current["version"] != base:
                # Erased or re-captured meanwhile: review the new version in a later run.
                service.storage.delete(glb_uri)
                return AttachResult(asset_id, base, review, None, skipped="package_changed")
            pkg = build_package(
                store=service.packages,
                asset_id=asset_id,
                identity_kind=latest["identity_kind"],
                references=[
                    Reference(Angle(r["angle"]), r["uri"], r["sha256"], r["width"], r["height"])
                    for r in latest["references"]
                ],
                capture_session_id=latest["provenance"]["capture_session_id"],
                source=latest["provenance"]["source"],
                thresholds_version=_thresholds_version(latest),
                turntable_uri=latest["preview"]["turntable_uri"],
                glb_uri=glb_uri,
                reconstruction=Reconstruction(
                    backend=backend.id, version=backend.version,
                    quality_score=min(1.0, max(0.0, review.quality_score)),
                ),
                fictional_only=service.fictional_only,
                now=service.now(),
            )
            if pkg["version"] > base:
                service.outbox.emit(
                    "identity.package.version_created",
                    {"asset_id": asset_id, "version": pkg["version"],
                     "content_hash": pkg["content_hash"],
                     "capture_session_id": latest["provenance"]["capture_session_id"]},
                    service.now(),
                )
    except BaseException:
        service.storage.delete(glb_uri)
        raise
    return AttachResult(asset_id, base, review, int(pkg["version"]))


def _bucket(uri: str) -> str:
    _, _, rest = uri.partition("://")
    return rest.partition("/")[0]


def _thresholds_version(core: Mapping[str, Any]) -> str:
    """`capture@0.1.0 (capture-thresholds/v2)` → `capture-thresholds/v2`."""
    pipeline = str(core["provenance"]["pipeline_version"])
    start, end = pipeline.find("("), pipeline.rfind(")")
    return pipeline[start + 1:end] if 0 <= start < end else DEFAULT_THRESHOLDS.version


# ---- evaluation harness (the spike) --------------------------------------------------


@dataclass
class EvalRow:
    asset: str
    review: ReconstructionReview


def evaluate_backend(
    backend: ReconstructionBackend,
    assets: Iterable[tuple[str, Mapping[Angle, bytes]]],
    *,
    analyzer_factory: Callable[[Mode], FaceAnalyzer],
    verifier: IdentityVerifier,
    identity_kind: str = "fictional",
    config: ReviewConfig = ReviewConfig(),
) -> list[EvalRow]:
    """Run the same review as the acceptance flow over a fixed set of assets.

    Only fictional or synthetic identities: consented real captures go through a separate,
    explicitly scoped consent first (soul.md, "Measure the bridge").
    """
    if identity_kind not in {"fictional", "synthetic"}:
        raise ValueError("the evaluation harness accepts fictional or synthetic assets only")
    return [
        EvalRow(name, review_reconstruction(
            backend=backend, references=refs, identity_kind=identity_kind,
            analyzer_factory=analyzer_factory, verifier=verifier, config=config,
        ))
        for name, refs in assets
    ]


def summarize(rows: Sequence[EvalRow]) -> dict[str, Any]:
    n = len(rows)
    accepted = sum(r.review.accepted for r in rows)
    glb_ok = sum(r.review.glb_ok for r in rows)
    scores = [r.review.quality_score for r in rows if r.review.quality_score is not None]
    costs = [r.review.cost_minor for r in rows if r.review.cost_minor is not None]
    fails: dict[str, int] = {}
    for r in rows:
        for check in r.review.renders:
            for reason in check.reasons:
                key = f"{check.angle}:{reason}"
                fails[key] = fails.get(key, 0) + 1
    return {
        "assets": n,
        "accepted": accepted,
        "glb_success": glb_ok,
        "glb_success_rate": round(glb_ok / n, 4) if n else None,
        "acceptance_rate": round(accepted / n, 4) if n else None,
        "mean_quality_score": round(sum(scores) / len(scores), 4) if scores else None,
        "mean_wall_time_s": round(sum(r.review.wall_time_s for r in rows) / n, 3) if n else None,
        "total_cost_minor": sum(costs) if costs else None,
        "render_failures": dict(sorted(fails.items())),
    }


CSV_FIELDS = (
    ["asset", "backend", "backend_version", "accepted", "reason", "glb_ok", "glb_bytes",
     "quality_score", "consistency_passed", "wall_time_s", "cost_minor", "currency"]
    + [f"{a}_{k}" for a in ANGLE_ORDER for k in ("pass", "reasons", "score")]
)


def write_report(rows: Sequence[EvalRow], out_dir: Path) -> tuple[Path, Path]:
    """Write `report.json` (summary + rows) and `report.csv` (one row per asset)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    backend = rows[0].review.backend if rows else None
    version = rows[0].review.backend_version if rows else None
    doc = {
        "schema": "capture-eval-3d/v1",
        "backend": backend,
        "backend_version": version,
        "summary": summarize(rows),
        "rows": [{"asset": r.asset, **r.review.to_dict()} for r in rows],
    }
    json_path, csv_path = out_dir / "report.json", out_dir / "report.csv"
    json_path.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for r in rows:
            rv = r.review
            line: dict[str, Any] = {
                "asset": r.asset, "backend": rv.backend, "backend_version": rv.backend_version,
                "accepted": rv.accepted, "reason": rv.reason or "", "glb_ok": rv.glb_ok,
                "glb_bytes": rv.glb_bytes or "", "quality_score": rv.quality_score,
                "consistency_passed": rv.consistency_passed, "wall_time_s": rv.wall_time_s,
                "cost_minor": rv.cost_minor if rv.cost_minor is not None else "",
                "currency": rv.currency or "",
            }
            for check in rv.renders:
                line[f"{check.angle}_pass"] = check.passed
                line[f"{check.angle}_reasons"] = ";".join(check.reasons)
                line[f"{check.angle}_score"] = "" if check.score is None else round(check.score, 4)
            writer.writerow(line)
    return json_path, csv_path


def load_asset_dir(path: Path) -> dict[Angle, bytes]:
    """A folder with one image per angle, named by angle: front.png, profile_left.jpg, ..."""
    refs: dict[Angle, bytes] = {}
    for angle in ANGLE_ORDER:
        matches = sorted(
            p for p in path.iterdir()
            if p.stem == str(angle) and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
        )
        if matches:
            refs[angle] = matches[0].read_bytes()
    return refs


def load_backend(spec: str) -> ReconstructionBackend:
    """`package.module:factory`, where factory() returns a backend instance."""
    import importlib

    module_name, _, attr = spec.partition(":")
    if not module_name or not attr:
        raise ValueError("backend must look like package.module:factory")
    factory = getattr(importlib.import_module(module_name), attr)
    backend: ReconstructionBackend = factory()
    return backend
