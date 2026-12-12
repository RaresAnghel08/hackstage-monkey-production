"""Local self-test UI (CAPTURE_DEV_UI=true): consent, webcam capture, retakes, preview, drafts.

For the capture owner's own testing before the demo. It skips the internal token, so it
refuses anything that is not a same-origin request to localhost:
- the client must be a loopback address and the Host header must name localhost, which
  blocks DNS-rebinding;
- every request except the page itself must carry `X-Dev-UI: 1`, a custom header that other sites cannot send
  without a CORS preflight, which this app never grants.
"""

import os
from importlib import resources
from typing import Annotated, Any

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse, Response

from capture.api import (
    CreateSession,
    analyze_uploads,
    consent_statement_dict,
    create_session_from_body,
    install_error_handlers,
)
from capture.domain import Angle
from capture.service import CaptureService

LOOPBACK = {"127.0.0.1", "::1", "testclient"}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]", "testserver"}


def create_dev_app(service: CaptureService) -> FastAPI:
    app = FastAPI(title="capture dev UI", docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)

    @app.middleware("http")
    async def local_only(request: Request, call_next: Any) -> Any:
        client = request.client.host if request.client else ""
        host = request.headers.get("host", "").rsplit(":", 1)[0]
        if client not in LOOPBACK or host not in LOCAL_HOSTS:
            return JSONResponse(status_code=403, content={"detail": "dev UI is localhost-only"})
        # Mounted at /dev: the scope path keeps the mount prefix, so strip root_path first.
        path = request.scope.get("path", "")
        root = request.scope.get("root_path", "")
        relative = path[len(root):] if root and path.startswith(root) else path
        is_page = request.method == "GET" and relative in {"", "/"}
        if not is_page and request.headers.get("x-dev-ui") != "1":
            return JSONResponse(status_code=403, content={"detail": "missing X-Dev-UI header"})
        return await call_next(request)

    @app.get("/", response_class=HTMLResponse)
    def page() -> str:
        return resources.files("capture").joinpath("devui.html").read_text(encoding="utf-8")

    @app.get("/api/config")
    def config() -> dict[str, Any]:
        return {
            "demo_consent_mode": service.demo_consent_mode,
            "fictional_only": service.fictional_only,
            "generation_url": os.environ.get("GENERATION_URL", "http://localhost:8200"),
        }

    @app.get("/api/consent-statement")
    def statement() -> dict[str, Any]:
        return consent_statement_dict()

    @app.post("/api/sessions")
    def create(body: CreateSession) -> dict[str, Any]:
        return create_session_from_body(service, body)

    @app.post("/api/sessions/{session_id}/frames", status_code=202)
    def frames(
        session_id: str,
        files: Annotated[list[UploadFile], File()],
        mirrored: Annotated[bool, Form()] = False,
    ) -> dict[str, Any]:
        return analyze_uploads(service, session_id, files, mirrored)

    @app.get("/api/sessions/{session_id}/report")
    def report(session_id: str) -> dict[str, Any]:
        return service.report(session_id)

    @app.post("/api/sessions/{session_id}/package")
    def package(session_id: str) -> dict[str, Any]:
        return service.build_package(session_id)

    @app.get("/api/packages/{asset_id}/{version}/preview.webp")
    def preview(asset_id: str, version: int) -> Response:
        return Response(service.preview_webp(asset_id, version), media_type="image/webp",
                        headers={"Cache-Control": "no-store"})

    @app.get("/api/packages/{asset_id}/{version}/refs/{angle}.png")
    def ref(asset_id: str, version: int, angle: Angle) -> Response:
        return Response(service.reference_png(asset_id, version, angle), media_type="image/png",
                        headers={"Cache-Control": "no-store"})

    @app.post("/api/assets/{asset_id}/withdraw")
    def withdraw(asset_id: str) -> dict[str, Any]:
        return {"asset_id": asset_id, "erased_sessions": service.withdraw_consent(asset_id)}

    return app
