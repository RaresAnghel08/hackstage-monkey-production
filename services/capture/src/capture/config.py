"""Settings from environment variables."""

import os
from dataclasses import dataclass
from pathlib import Path

from capture.ingest import DEFAULT_TARGET_FPS
from capture.model import DEFAULT_MODEL_PATH


def _flag(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    storage_root: Path
    model_path: Path
    internal_token: str
    fictional_only: bool
    target_fps: float
    demo_consent_mode: bool = False
    dev_ui: bool = False
    database_url: str | None = None  # unset: in-memory repositories, data dies with the process
    purge_interval_s: float = 300.0  # 0 turns the background purge off
    worker_poll_s: float = 1.0  # how often the job worker looks for queued jobs

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            storage_root=Path(os.environ.get("CAPTURE_STORAGE_ROOT", ".capture-data")),
            model_path=Path(os.environ.get("CAPTURE_MODEL_PATH", str(DEFAULT_MODEL_PATH))),
            internal_token=os.environ.get("CAPTURE_INTERNAL_TOKEN", ""),
            fictional_only=_flag("FICTIONAL_ONLY", True),  # architecture.md §11
            target_fps=float(os.environ.get("CAPTURE_TARGET_FPS", DEFAULT_TARGET_FPS)),
            demo_consent_mode=_flag("DEMO_CONSENT_MODE", False),  # ADR capture-0004
            dev_ui=_flag("CAPTURE_DEV_UI", False),
            database_url=os.environ.get("CAPTURE_DATABASE_URL") or None,
            purge_interval_s=float(os.environ.get("CAPTURE_PURGE_INTERVAL_S", "300")),
            worker_poll_s=float(os.environ.get("CAPTURE_WORKER_POLL_S", "1")),
        )
