"""Local tool for the capture owner.

  python -m capture.cli fetch-model
  python -m capture.cli migrate          (needs CAPTURE_DATABASE_URL)
  python -m capture.cli analyze clip.mp4 [--mirrored] [--package-dir out/]
  python -m capture.cli analyze front.png left34.png ... --source generated --package-dir out/
"""

import argparse
import json
import sys
from pathlib import Path
from typing import cast

from capture.app import build_service
from capture.config import Settings
from capture.model import DEFAULT_MODEL_PATH, fetch_model
from capture.package import Source
from capture.service import VIDEO_SUFFIXES, PackageBlocked
from capture.storage import RAW


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="capture")
    sub = parser.add_subparsers(dest="command", required=True)

    fm = sub.add_parser("fetch-model", help="download the MediaPipe Face Landmarker model")
    fm.add_argument("--dest", type=Path, default=DEFAULT_MODEL_PATH)

    sub.add_parser("migrate", help="apply Postgres migrations (CAPTURE_DATABASE_URL)")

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
        return 0
    if args.command == "migrate":
        return _migrate()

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


if __name__ == "__main__":
    raise SystemExit(main())
