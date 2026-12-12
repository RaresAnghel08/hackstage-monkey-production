"""Internal HTTP API of the capture service (architecture.md §7.3).

Not exposed to browsers: the web app proxies authenticated creator sessions and adds
X-Internal-Token. Processing is synchronous in v0; the job table replaces that later.
"""

import secrets
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any, Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from capture.consent import (
    REQUIRED_SCOPES,
    STATEMENT_SHA256,
    STATEMENT_TEXT,
    STATEMENT_VERSION,
    ConsentError,
    record_consent,
)
from capture.domain import Angle
from capture.ingest import IngestError
from capture.normalize import NormalizationError
from capture.package import FictionalOnlyViolation, PackageIntegrityError
from capture.service import VIDEO_SUFFIXES, AnalysisFailed, CaptureService, PackageBlocked
from capture.session import InvalidTransition
from capture.storage import StorageError

if TYPE_CHECKING:
    from capture.phone import PhoneServer
    from capture.scan3d import Scan3DManager

MAX_PHOTOS = 12
MAX_PHOTO_BYTES = 25 * 1024 * 1024
MAX_EVENTS_PAGE = 500


class ConsentIn(BaseModel):
    """What the person accepted on the device (ADR capture-0004)."""

    subject_label: str = Field(max_length=40)
    statement_version: str
    accepted: bool
    scopes: list[str]
    organizer_exception_ref: str = Field(max_length=200)
    expires_at: datetime | None = None


class CreateSession(BaseModel):
    identity_kind: Literal["real_creator", "fictional", "synthetic"]
    source: Literal["guided_video", "multi_angle_photos", "generated"]
    asset_id: str | None = Field(default=None, pattern=r"^ast_[0-9A-HJKMNP-TV-Z]{26}$")
    consent: ConsentIn | None = None


def install_error_handlers(app: FastAPI) -> None:
    def _error(status: int) -> Any:
        async def handler(_: Request, exc: Exception) -> JSONResponse:
            return JSONResponse(status_code=status, content={"detail": str(exc)})
        return handler

    app.add_exception_handler(KeyError, _error(404))
    app.add_exception_handler(FictionalOnlyViolation, _error(403))
    app.add_exception_handler(ConsentError, _error(403))
    app.add_exception_handler(InvalidTransition, _error(409))
    app.add_exception_handler(PackageBlocked, _error(409))
    app.add_exception_handler(AnalysisFailed, _error(422))
    app.add_exception_handler(IngestError, _error(422))
    app.add_exception_handler(NormalizationError, _error(422))
    from capture.scan3d import ScanError

    app.add_exception_handler(ScanError, _error(422))
    app.add_exception_handler(StorageError, _error(413))
    app.add_exception_handler(PackageIntegrityError, _error(500))


def create_session_from_body(service: CaptureService, body: CreateSession) -> dict[str, Any]:
    consent = None
    if body.consent is not None:
        c = body.consent
        consent = record_consent(
            subject_label=c.subject_label, statement_version=c.statement_version,
            accepted=c.accepted, scopes=set(c.scopes),
            organizer_exception_ref=c.organizer_exception_ref,
            now=service.now(), expires_at=c.expires_at,
        )
    s = service.create_session(body.identity_kind, body.source, body.asset_id, consent)
    out: dict[str, Any] = {
        "capture_session_id": s.id, "asset_id": s.asset_id, "state": str(s.state)
    }
    if consent is not None:
        out["consent_id"] = consent.consent_id
        out["consent_expires_at"] = consent.expires_at.isoformat()
    return out


def analyze_uploads(
    service: CaptureService, session_id: str, files: list[UploadFile], mirrored: bool
) -> dict[str, Any]:
    """Store one video file, or one photo per angle (up to MAX_PHOTOS), and queue analysis.

    Returns the report right away (202). With the Postgres job queue its state is
    `analyzing` until the worker finishes; poll GET .../report. The in-memory queue runs the
    job before answering, so the report is already final and job errors raise as before.
    """
    service.sessions.get(session_id)
    if len(files) == 1 and _is_video(files[0]):
        job = service.submit_video_stream(
            session_id, files[0].file, files[0].filename or "upload", mirrored
        )
    else:
        if len(files) > MAX_PHOTOS:
            raise HTTPException(status_code=422, detail=f"at most {MAX_PHOTOS} photos")
        photos = []
        for f in files:
            data = f.file.read(MAX_PHOTO_BYTES + 1)
            if len(data) > MAX_PHOTO_BYTES:
                raise HTTPException(status_code=413, detail="photo too large")
            photos.append(data)
        job = service.submit_photos(session_id, photos, mirrored)
    if service.jobs.inline:
        service.run_job_now(job)
    return service.report(session_id)


def events_page(service: CaptureService, after: int, limit: int) -> dict[str, Any]:
    """One page of the outbox pull feed, oldest first (architecture.md §7.2).

    Consumers keep `next_after` as their cursor and dedupe on `event_id`. When `stream_id`
    changes, the sequence restarted and the consumer reads again from 0.
    """
    events = service.outbox.after(after, limit)
    return {
        "stream_id": service.outbox.stream_id(),
        "events": [
            {"seq": e.seq, "event_id": e.event_id, "type": e.type,
             "occurred_at": e.occurred_at, "payload": e.payload}
            for e in events
        ],
        "next_after": events[-1].seq if events else after,
    }


def consent_statement_dict() -> dict[str, Any]:
    return {"version": STATEMENT_VERSION, "sha256": STATEMENT_SHA256,
            "text": STATEMENT_TEXT, "required_scopes": sorted(REQUIRED_SCOPES)}


def create_app(
    service: CaptureService,
    internal_token: str,
    dev_ui: bool = False,
    phone: "PhoneServer | None" = None,
    scan3d: "Scan3DManager | None" = None,
) -> FastAPI:
    if len(internal_token) < 16:
        raise ValueError("CAPTURE_INTERNAL_TOKEN must be set (at least 16 characters)")

    def require_token(x_internal_token: Annotated[str | None, Header()] = None) -> None:
        if x_internal_token is None or not secrets.compare_digest(
            x_internal_token.encode(), internal_token.encode()
        ):
            raise HTTPException(status_code=401, detail="unauthorized")

    app = FastAPI(title="Statueto capture", dependencies=[Depends(require_token)])
    install_error_handlers(app)

    @app.get("/consent-statement")
    def consent_statement() -> dict[str, Any]:
        """The exact text the web app must show before a real-person scan."""
        return consent_statement_dict()

    @app.post("/capture-sessions", status_code=201)
    def create_session(body: CreateSession) -> dict[str, Any]:
        return create_session_from_body(service, body)

    @app.post("/identity-assets/{asset_id}/withdraw-consent")
    def withdraw(asset_id: str) -> dict[str, Any]:
        erased = service.withdraw_consent(asset_id)
        return {"asset_id": asset_id, "erased_sessions": erased}

    @app.post("/capture-sessions/{session_id}/frames", status_code=202)
    def upload_frames(
        session_id: str,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        return analyze_uploads(service, session_id, files, mirrored)

    @app.get("/capture-sessions/{session_id}/report")
    def get_report(session_id: str) -> dict[str, Any]:
        return service.report(session_id)

    @app.post("/capture-sessions/{session_id}/package")
    def build(session_id: str) -> dict[str, Any]:
        return service.build_package(session_id)

    @app.get("/identity-packages/{asset_id}/versions/{version}")
    def get_package(asset_id: str, version: int) -> dict[str, Any]:
        return service.packages.get(asset_id, version)

    @app.get("/events")
    def events(
        after: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=MAX_EVENTS_PAGE)] = 100,
    ) -> dict[str, Any]:
        """Outbox pull feed for other modules (generation erases drafts from it)."""
        return events_page(service, after, limit)

    @app.get("/identity-assets/{asset_id}/status")
    def asset_status(asset_id: str) -> dict[str, Any]:
        return service.asset_status(asset_id)

    @app.get("/identity-packages/{asset_id}/versions/{version}/references/{angle}")
    def reference(asset_id: str, version: int, angle: Angle) -> Response:
        data = service.reference_png(asset_id, version, angle)
        return Response(data, media_type="image/png", headers={"Cache-Control": "no-store"})

    if dev_ui:
        from capture.devui import create_dev_app

        app.mount("/dev", create_dev_app(service, phone, scan3d))

    return app


def _is_video(f: UploadFile) -> bool:
    if (f.content_type or "").startswith("video/"):
        return True
    return Path(f.filename or "").suffix.lower() in VIDEO_SUFFIXES
