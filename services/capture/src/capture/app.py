"""Production-style wiring. Run: uvicorn capture.app:create_default_app --factory"""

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

    return CaptureService(
        analyzer_factory=analyzer_factory,
        storage=LocalStorage(settings.storage_root),
        verifier=FictionalOnlyVerifier(),
        fictional_only=settings.fictional_only,
        demo_consent_mode=settings.demo_consent_mode,
        target_fps=settings.target_fps,
    )


def create_default_app() -> FastAPI:
    settings = Settings.from_env()
    return create_app(build_service(settings), settings.internal_token)
