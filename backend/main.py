"""SummyAI API entrypoint: `uvicorn main:app`."""
import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from api.routers import admin, auth, health, jobs
from core.config import get_settings
from core.db import SessionLocal
from core.errors import install_error_handlers
from core.logging import setup_logging
from core.storage import get_storage
from services.plans import ensure_default_plans

log = logging.getLogger("summyai")


def _ensure_bucket_with_retry(attempts: int = 90, delay: float = 2.0) -> None:
    """Create the bucket on startup. Runs in the background so a slow/absent MinIO never blocks the API."""
    for i in range(attempts):
        try:
            get_storage().ensure_bucket()
            log.info("storage bucket ready")
            return
        except Exception as exc:
            if i == 0:
                log.warning("MinIO not reachable yet (%s); retrying in the background", type(exc).__name__)
            time.sleep(delay)
    log.error("could not create the storage bucket after %d attempts (see /api/health)", attempts)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    setup_logging(settings.log_level)
    threading.Thread(target=_ensure_bucket_with_retry, name="ensure-bucket", daemon=True).start()
    try:
        with SessionLocal() as db:
            ensure_default_plans(db)
    except Exception:
        log.exception("could not seed default plans at startup (is the database migrated?)")
    log.info("api started", extra={"pipeline_impl": settings.pipeline_impl})
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="SummyAI API", version="1.0.0", lifespan=lifespan,
        description="Upload long audio, get a transcript with 0-4 importance scores and a summary.",
    )
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origin_list, allow_credentials=True,
        allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"],
    )

    @app.middleware("http")
    async def reject_oversized_uploads(request: Request, call_next):
        """Fail fast on huge uploads, before the multipart body is parsed (Content-Length is sent by browsers)."""
        if request.method == "POST" and request.url.path == "/api/jobs":
            declared = request.headers.get("content-length")
            if declared and declared.isdigit() and int(declared) > settings.max_upload_bytes + 1024 * 1024:
                return JSONResponse(
                    status_code=413,
                    content={"code": "file_too_large", "message": f"File is larger than {settings.max_upload_mb} MB.",
                             "details": {"max_mb": settings.max_upload_mb}},
                )
        return await call_next(request)

    install_error_handlers(app)
    for r in (health.router, auth.router, jobs.router, admin.router):
        app.include_router(r, prefix="/api")
    return app


app = create_app()
