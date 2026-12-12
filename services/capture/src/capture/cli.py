"""Local tool for the capture owner.

  python -m capture.cli fetch-model
  python -m capture.cli migrate          (needs CAPTURE_DATABASE_URL)
  python -m capture.cli eval-3d ASSETS_DIR --backend pkg.module:factory --out report/
  python -m capture.cli analyze clip.mp4 [--mirrored] [--package-dir out/]
  python -m capture.cli analyze front.png left34.png ... --source generated --package-dir out/
"""

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import cast

from capture.analyzer import FaceAnalyzer, Mode
from capture.app import build_service
from capture.config import Settings
from capture.model import DEFAULT_MODEL_PATH, SEGMENTER_PATH, fetch_model, fetch_segmenter
from capture.package import Source
from capture.service import VIDEO_SUFFIXES, PackageBlocked
from capture.storage import RAW


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="capture")
    sub = parser.add_subparsers(dest="command", required=True)

    fm = sub.add_parser("fetch-model", help="download the MediaPipe Face Landmarker model")
    fm.add_argument("--dest", type=Path, default=DEFAULT_MODEL_PATH)

    sub.add_parser("migrate", help="apply Postgres migrations (CAPTURE_DATABASE_URL)")

    ev = sub.add_parser("eval-3d", help="evaluate a 3D reconstruction backend (ADR capture-0002)")
    ev.add_argument("assets_dir", type=Path,
                    help="one subfolder per fictional asset with front.png ... profile_right.png")
    ev.add_argument("--backend", required=True, help="package.module:factory")
    ev.add_argument("--out", type=Path, required=True, help="folder for report.json and report.csv")
    ev.add_argument("--kind", default="fictional", choices=["fictional", "synthetic"])
    ev.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH)
    ev.add_argument("--min-quality", type=float, default=0.5)

    an = sub.add_parser("analyze", help="run the capture pipeline on a clip or photos")
    an.add_argument("inputs", nargs="+", type=Path)
    an.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH)
    an.add_argument("--mirrored", action="store_true")
    an.add_argument("--kind", default="fictional", choices=["fictional", "synthetic"])
    an.add_argument("--source", default=None,
                    choices=["guided_video", "multi_angle_photos", "generated"])
    an.add_argument("--package-dir", type=Path, default=None,
                    help="build the identity package into this local storage root")

    args = parser.parse_args(argv)
    if args.command == "fetch-model":
        print(f"saved {fetch_model(args.dest)}")
        if args.dest == DEFAULT_MODEL_PATH and not SEGMENTER_PATH.is_file():
            print(f"saved {fetch_segmenter()}")
        return 0
    if args.command == "migrate":
        return _migrate()
    if args.command == "eval-3d":
        return _eval_3d(args)

    is_video = len(args.inputs) == 1 and args.inputs[0].suffix.lower() in VIDEO_SUFFIXES
    source = cast(Source, args.source or ("guided_video" if is_video else "multi_angle_photos"))
    root = args.package_dir or Path(".capture-data")
    settings = Settings(storage_root=root, model_path=args.model, internal_token="",
                        fictional_only=True, target_fps=Settings.from_env().target_fps)
    service = build_service(settings)
    session = service.create_session(args.kind, source)
    try:
        if is_video:
            service.analyze_video_file(session.id, args.inputs[0], args.mirrored)
        else:
            photos = [p.read_bytes() for p in args.inputs]
            service.analyze_photos(session.id, photos, args.mirrored)
        print(json.dumps(service.report(session.id), indent=2))
        if args.package_dir is None:
            return 0
        try:
            pkg = service.build_package(session.id)
        except PackageBlocked as e:
            print(f"package not built: {e}", file=sys.stderr)
            return 2
    finally:
        service.storage.delete_prefix(RAW, session.id)  # local runs keep no raw frames
    out = args.package_dir / "identity-packages" / pkg["asset_id"] / f"v{pkg['version']}.json"
    out.write_text(json.dumps(pkg, indent=2), encoding="utf-8")
    print(f"package v{pkg['version']} written to {out}")
    return 0


def _migrate() -> int:
    url = Settings.from_env().database_url
    if not url:
        print("CAPTURE_DATABASE_URL is not set", file=sys.stderr)
        return 2
    from capture.postgres import PostgresDatabase

    db = PostgresDatabase(url)
    try:
        applied = db.migrate()
    finally:
        db.close()
    print("applied: " + (", ".join(applied) if applied else "nothing, already up to date"))
    return 0


def _mediapipe_factory(model: Path) -> Callable[[Mode], FaceAnalyzer]:
    from capture.analyzer import MediaPipeFaceAnalyzer

    def factory(mode: Mode) -> FaceAnalyzer:
        return MediaPipeFaceAnalyzer(model, mode)

    return factory


def _eval_3d(args: argparse.Namespace) -> int:
    from capture.reconstruction import (
        ReviewConfig,
        evaluate_backend,
        load_asset_dir,
        load_backend,
        summarize,
        write_report,
    )
    from capture.verify import FictionalOnlyVerifier

    folders = sorted(p for p in args.assets_dir.iterdir() if p.is_dir())
    if not folders:
        print(f"no asset folders in {args.assets_dir}", file=sys.stderr)
        return 2
    rows = evaluate_backend(
        load_backend(args.backend),
        ((p.name, load_asset_dir(p)) for p in folders),
        analyzer_factory=_mediapipe_factory(args.model),
        verifier=FictionalOnlyVerifier(),
        identity_kind=args.kind,
        config=ReviewConfig(min_quality_score=args.min_quality),
    )
    json_path, csv_path = write_report(rows, args.out)
    print(json.dumps(summarize(rows), indent=2))
    print(f"report written to {json_path} and {csv_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
