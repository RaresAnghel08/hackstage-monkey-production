"""Internal HTTP API of the capture service (architecture.md §7.3).

Not exposed to browsers: the web app proxies authenticated creator sessions and adds
X-Internal-Token. Processing is synchronous in v0; the job table replaces that later.
"""

import secrets
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from capture.ingest import IngestError
from capture.normalize import NormalizationError
from capture.package import FictionalOnlyViolation, PackageIntegrityError
from capture.service import VIDEO_SUFFIXES, CaptureService, PackageBlocked, report_to_dict
from capture.session import InvalidTransition
from capture.storage import StorageError

MAX_PHOTOS = 12
MAX_PHOTO_BYTES = 25 * 1024 * 1024


class CreateSession(BaseModel):
    identity_kind: Literal["real_creator", "fictional", "synthetic"]
    source: Literal["guided_video", "multi_angle_photos", "generated"]
    asset_id: str | None = Field(default=None, pattern=r"^ast_[0-9A-HJKMNP-TV-Z]{26}$")


def create_app(service: CaptureService, internal_token: str) -> FastAPI:
    if len(internal_token) < 16:
        raise ValueError("CAPTURE_INTERNAL_TOKEN must be set (at least 16 characters)")

    def require_token(x_internal_token: Annotated[str | None, Header()] = None) -> None:
        if x_internal_token is None or not secrets.compare_digest(
            x_internal_token.encode(), internal_token.encode()
        ):
            raise HTTPException(status_code=401, detail="unauthorized")

    app = FastAPI(title="Artificial Faces capture", dependencies=[Depends(require_token)])

    def _error(status: int) -> Any:
        async def handler(_: Request, exc: Exception) -> JSONResponse:
            return JSONResponse(status_code=status, content={"detail": str(exc)})
        return handler

    app.add_exception_handler(KeyError, _error(404))
    app.add_exception_handler(FictionalOnlyViolation, _error(403))
    app.add_exception_handler(InvalidTransition, _error(409))
    app.add_exception_handler(PackageBlocked, _error(409))
    app.add_exception_handler(IngestError, _error(422))
    app.add_exception_handler(NormalizationError, _error(422))
    app.add_exception_handler(StorageError, _error(413))
    app.add_exception_handler(PackageIntegrityError, _error(500))

    @app.post("/capture-sessions", status_code=201)
    def create_session(body: CreateSession) -> dict[str, Any]:
        s = service.create_session(body.identity_kind, body.source, body.asset_id)
        return {"capture_session_id": s.id, "asset_id": s.asset_id, "state": str(s.state)}

    @app.post("/capture-sessions/{session_id}/frames")
    def upload_frames(
        session_id: str,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        """One video file, or one photo per angle (up to MAX_PHOTOS)."""
        service.sessions.get(session_id)
        if len(files) == 1 and _is_video(files[0]):
            service.analyze_video_stream(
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
            service.analyze_photos(session_id, photos, mirrored)
        return report_to_dict(service.sessions.get(session_id))

    @app.get("/capture-sessions/{session_id}/report")
    def get_report(session_id: str) -> dict[str, Any]:
        return service.report(session_id)

    @app.post("/capture-sessions/{session_id}/package")
    def build(session_id: str) -> dict[str, Any]:
        return service.build_package(session_id)

    @app.get("/identity-packages/{asset_id}/versions/{version}")
    def get_package(asset_id: str, version: int) -> dict[str, Any]:
        return service.packages.get(asset_id, version)

    return app


def _is_video(f: UploadFile) -> bool:
    if (f.content_type or "").startswith("video/"):
        return True
    return Path(f.filename or "").suffix.lower() in VIDEO_SUFFIXES
