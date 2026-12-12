"""Production-style wiring. Run: uvicorn capture.app:create_default_app --factory"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from capture.analyzer import FaceAnalyzer, MediaPipeFaceAnalyzer, Mode
from capture.api import create_app
from capture.config import Settings
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier


def build_service(settings: Settings) -> CaptureService:
    if not settings.model_path.is_file():
        raise FileNotFoundError(
            f"model missing at {settings.model_path}; run: python -m capture.cli fetch-model"
        )

    def analyzer_factory(mode: Mode) -> FaceAnalyzer:
        return MediaPipeFaceAnalyzer(settings.model_path, mode)

    storage = LocalStorage(settings.storage_root)
    # Sessions and packages live in memory until Postgres lands (ADR-0003), so files left by
    # an earlier process can never be reached, purged or withdrawn: delete them now.
    storage.wipe()
    return CaptureService(
        analyzer_factory=analyzer_factory,
        storage=storage,
        verifier=FictionalOnlyVerifier(),
        fictional_only=settings.fictional_only,
        demo_consent_mode=settings.demo_consent_mode,
        target_fps=settings.target_fps,
    )


def create_default_app() -> FastAPI:
    settings = Settings.from_env()
    service = build_service(settings)
    app = create_app(service, settings.internal_token, settings.dev_ui)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        service.storage.wipe()  # in-memory state dies with the process; so do the files

    app.router.lifespan_context = lifespan
    return app
