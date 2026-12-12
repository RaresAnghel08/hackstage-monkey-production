"""Production-style wiring. Run: uvicorn capture.app:create_default_app --factory"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI

from capture.analyzer import FaceAnalyzer, MediaPipeFaceAnalyzer, Mode
from capture.api import create_app
from capture.config import Settings
from capture.maintenance import JobWorker, PurgeLoop
from capture.service import CaptureService
from capture.storage import PACKAGES, RAW, LocalStorage, Storage
from capture.verify import FictionalOnlyVerifier


def build_service(settings: Settings) -> CaptureService:
    if not settings.model_path.is_file():
        raise FileNotFoundError(
            f"model missing at {settings.model_path}; run: python -m capture.cli fetch-model"
        )

    def analyzer_factory(mode: Mode) -> FaceAnalyzer:
        return MediaPipeFaceAnalyzer(settings.model_path, mode)

    storage = build_storage(settings)
    service = CaptureService(
        analyzer_factory=analyzer_factory,
        storage=storage,
        verifier=FictionalOnlyVerifier(),
        fictional_only=settings.fictional_only,
        demo_consent_mode=settings.demo_consent_mode,
        target_fps=settings.target_fps,
        **_repositories(settings),
    )
    if not settings.database_url:
        # In-memory repositories: files left by an earlier process can never be reached,
        # purged or withdrawn, so delete them now. Never share a root with a Postgres setup.
        storage.wipe()
    return service


def build_storage(settings: Settings) -> Storage:
    if settings.storage_kind == "local":
        return LocalStorage(settings.storage_root)
    if settings.storage_kind != "s3":
        raise ValueError(f"CAPTURE_STORAGE must be local or s3, not {settings.storage_kind!r}")
    if not settings.database_url:
        # Objects would outlive the in-memory records that point to them: nothing could
        # reach, purge or withdraw them after a restart.
        raise ValueError("CAPTURE_STORAGE=s3 needs CAPTURE_DATABASE_URL (Postgres)")
    if not settings.s3_bucket_raw or not settings.s3_bucket_packages:
        raise ValueError("CAPTURE_STORAGE=s3 needs CAPTURE_S3_BUCKET_RAW and "
                         "CAPTURE_S3_BUCKET_PACKAGES")
    from capture.s3storage import S3Storage

    return S3Storage(
        {RAW: settings.s3_bucket_raw, PACKAGES: settings.s3_bucket_packages},
        endpoint_url=settings.s3_endpoint_url, region=settings.s3_region,
        kms_key_id=settings.s3_kms_key_id,
    )


def _repositories(settings: Settings) -> dict[str, Any]:
    if not settings.database_url:
        return {}
    from capture.postgres import (
        PostgresDatabase,
        PostgresJobQueue,
        PostgresOutbox,
        PostgresPackageStore,
        PostgresSessionRepository,
    )

    db = PostgresDatabase(settings.database_url)
    db.migrate()
    return {
        "db": db,
        "packages": PostgresPackageStore(db),
        "sessions": PostgresSessionRepository(db),
        "outbox": PostgresOutbox(db),
        "jobs": PostgresJobQueue(db),
    }


def create_default_app() -> FastAPI:
    settings = Settings.from_env()
    service = build_service(settings)
    phone = None
    scan3d = None
    if settings.dev_ui:
        from capture.scan3d import Scan3DManager

        scan3d = Scan3DManager(service)  # full-head photogrammetry, self-test only (ADR capture-0008)
    if settings.dev_ui and settings.dev_phone:
        from capture.phone import PhoneServer

        phone = PhoneServer(service, host=settings.dev_phone_host, port=settings.dev_phone_port, scan3d=scan3d)
    app = create_app(service, settings.internal_token, settings.dev_ui, phone, scan3d)
    purge = PurgeLoop(service, settings.purge_interval_s) if settings.purge_interval_s > 0 else None
    persistent = settings.database_url is not None
    worker = None if service.jobs.inline else JobWorker(service, settings.worker_poll_s)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if purge is not None:
            purge.start()
        if worker is not None:
            worker.start()
        if phone is not None:
            phone.start()
        try:
            yield
        finally:
            if phone is not None:
                phone.stop()
            if worker is not None:
                worker.stop()
            if purge is not None:
                purge.stop()
            if not persistent:
                service.storage.wipe()  # in-memory state dies with the process; so do files
            service.db.close()

    app.router.lifespan_context = lifespan
    return app
