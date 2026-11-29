"""Celery tasks: run the pipeline for a job; daily subscription expiry."""
import logging
import os
import uuid
from pathlib import PurePosixPath

from celery.signals import worker_process_init

from core.config import get_settings
from core.db import SessionLocal
from core.storage import Storage, get_storage
from models import Job
from models.types import utcnow
from pipeline import PipelineError, get_pipeline
from services.jobs import mark_failed, save_result
from services.plans import expire_due_subscriptions
from worker.celery_app import celery_app
from worker.progress import ProgressTracker

log = logging.getLogger(__name__)


@worker_process_init.connect
def _preload_pipeline(**_):
    """Models are loaded once per worker process (the real pipeline caches them inside get_pipeline())."""
    try:
        get_pipeline()
        log.info("pipeline ready", extra={"impl": os.getenv("PIPELINE_IMPL", "mock")})
    except Exception:
        log.exception("could not load the pipeline implementation")


def run_job(job_id: uuid.UUID, storage: Storage | None = None, pipeline=None) -> str:
    """Process one job end to end. Returns the final status. Importable and testable without Celery."""
    storage = storage or get_storage()
    settings = get_settings()
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if job is None:
            log.warning("job disappeared before processing", extra={"job_id": str(job_id)})
            return "missing"
        if job.status == "done":
            return "done"
        if not job.audio_key:
            mark_failed(db, job, "The audio file is missing.")
            return "failed"
        job.status, job.progress, job.error = "transcribing", 0, None
        job.started_at, job.finished_at = utcnow(), None
        db.commit()
        audio_key, lang, mode, threshold = job.audio_key, job.lang, job.mode, job.threshold

    tmp_path = None
    try:
        tmp_path = storage.download_to_temp(audio_key, suffix=PurePosixPath(audio_key).suffix)
        run = pipeline or get_pipeline()
        tracker = ProgressTracker(SessionLocal, job_id, mode, settings.progress_write_interval_sec)
        result = run(tmp_path, lang, mode, threshold, on_progress=tracker)
        with SessionLocal() as db:
            job = db.get(Job, job_id)
            if job is None:  # deleted while processing: drop the result
                return "missing"
            save_result(db, job, result)
        return "done"
    except PipelineError as exc:
        log.warning("pipeline failed", extra={"job_id": str(job_id), "stage": exc.stage, "error": exc.message})
        _fail(job_id, f"Processing failed at the {exc.stage} stage: {exc.message}", exc.stage)
    except Exception as exc:
        log.exception("job crashed", extra={"job_id": str(job_id)})
        _fail(job_id, f"Unexpected error: {type(exc).__name__}: {str(exc)[:200]}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)
    return "failed"


def _fail(job_id: uuid.UUID, message: str, stage: str | None = None) -> None:
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if job is not None:
            mark_failed(db, job, message, stage)


@celery_app.task(name="summyai.process_job")
def process_job(job_id: str) -> str:
    return run_job(uuid.UUID(job_id))


@celery_app.task(name="summyai.expire_subscriptions")
def expire_subscriptions() -> int:
    with SessionLocal() as db:
        n = expire_due_subscriptions(db)
    log.info("expired subscriptions", extra={"count": n})
    return n
