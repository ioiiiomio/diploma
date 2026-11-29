"""Job persistence: saving pipeline results, building the result payload and comparison stats."""
import logging
import uuid
from collections.abc import Sequence
from datetime import timedelta

from sqlalchemy import delete, func, insert, select
from sqlalchemy.orm import Session

from api.schemas import ResultOut, ResultStats, WordCounts
from models import Job, Segment, StageTiming, Summary
from models.job import RUNNING_STATUSES
from models.types import utcnow
from pipeline.interface import PipelineResult, Summaries
from pipeline.interface import Segment as SegmentModel
from services.activity import log_event

log = logging.getLogger(__name__)

INTERRUPTED_MESSAGE = "Processing was interrupted (the worker stopped unexpectedly). Please retry."


def recover_orphaned_jobs(db: Session, stale_sec: int) -> list[uuid.UUID]:
    """Fail jobs that look 'running' but whose worker is gone (no heartbeat for `stale_sec`), so the user can retry.

    Without this a job whose worker was killed would sit in e.g. "transcribing 12%" forever.
    """
    cutoff = utcnow() - timedelta(seconds=stale_sec)
    last_seen = func.coalesce(Job.heartbeat_at, Job.started_at, Job.created_at)
    orphans = db.scalars(select(Job).where(Job.status.in_(RUNNING_STATUSES), last_seen < cutoff)).unique().all()
    recovered = []
    for job in orphans:
        log.warning("failing orphaned job", extra={"job_id": str(job.id), "status": job.status})
        mark_failed(db, job, INTERRUPTED_MESSAGE, stage=job.status)
        recovered.append(job.id)
    return recovered


def enqueue_job(job_id: uuid.UUID) -> None:
    """Send the job to the Celery queue (patched in tests)."""
    from worker.tasks import process_job

    process_job.delay(str(job_id))


def save_result(db: Session, job: Job, result: PipelineResult) -> None:
    """Segments + summaries + timings + status=done + activity event, in ONE transaction."""
    db.execute(delete(Segment).where(Segment.job_id == job.id))
    db.execute(delete(Summary).where(Summary.job_id == job.id))
    db.execute(delete(StageTiming).where(StageTiming.job_id == job.id))
    if result.segments:
        db.execute(
            insert(Segment),
            [
                {
                    "job_id": job.id, "idx": s.idx, "speaker": s.speaker, "start_sec": s.start, "end_sec": s.end,
                    "text": s.text, "score": s.score, "kept": s.kept,
                }
                for s in result.segments
            ],
        )
    for kind in ("filtered", "baseline"):
        text = getattr(result.summaries, kind)
        if text is not None:
            db.add(Summary(job_id=job.id, kind=kind, text=text))
    for stage, seconds in result.timings_sec.items():
        db.add(StageTiming(job_id=job.id, stage=stage, seconds=seconds))
    job.status = "done"
    job.progress = 100
    job.error = None
    job.duration_sec = result.duration_sec
    job.finished_at = utcnow()
    log_event(db, job.user_id, "job_done", job.id, mode=job.mode, lang=job.lang, duration_sec=result.duration_sec)
    db.commit()


def mark_failed(db: Session, job: Job, message: str, stage: str | None = None) -> None:
    job.status = "failed"
    job.error = message
    job.finished_at = utcnow()
    log_event(db, job.user_id, "job_failed", job.id, stage=stage, error=message[:300])
    db.commit()


def _words(text: str | None) -> int | None:
    return len(text.split()) if text is not None else None


def compute_stats(
    segments: Sequence[SegmentModel], summaries: Summaries, timings: dict[str, float]
) -> ResultStats:
    total = len(segments)
    kept = sum(1 for s in segments if s.kept)
    dur_total = sum(max(s.end - s.start, 0.0) for s in segments)
    dur_kept = sum(max(s.end - s.start, 0.0) for s in segments if s.kept)

    def total_time(*stages: str) -> float | None:
        if not all(st in timings for st in stages):
            return None
        return round(sum(timings[st] for st in stages), 3)

    filtered_time = total_time("transcribing", "scoring", "summarizing_filtered") if summaries.filtered is not None else None
    baseline_time = total_time("transcribing", "summarizing_baseline") if summaries.baseline is not None else None
    return ResultStats(
        segments_total=total,
        segments_kept=kept,
        segments_dropped=total - kept,
        kept_pct_segments=round(kept / total * 100, 1) if total else 0.0,
        duration_total_sec=round(dur_total, 2),
        duration_kept_sec=round(dur_kept, 2),
        kept_pct_duration=round(dur_kept / dur_total * 100, 1) if dur_total else 0.0,
        summary_words=WordCounts(filtered=_words(summaries.filtered), baseline=_words(summaries.baseline)),
        timings_sec=timings,
        processing_sec={"filtered": filtered_time, "baseline": baseline_time},
    )


def build_result(db: Session, job: Job) -> ResultOut:
    rows = db.scalars(select(Segment).where(Segment.job_id == job.id).order_by(Segment.idx)).all()
    segments = [
        SegmentModel(idx=r.idx, speaker=r.speaker, start=r.start_sec, end=r.end_sec, text=r.text, score=r.score, kept=r.kept)
        for r in rows
    ]
    summaries = Summaries(**{s.kind: s.text for s in db.scalars(select(Summary).where(Summary.job_id == job.id))})
    timings = {t.stage: t.seconds for t in db.scalars(select(StageTiming).where(StageTiming.job_id == job.id))}
    return ResultOut(
        job_id=job.id, title=job.title, mode=job.mode, threshold=job.threshold, language=job.lang,
        duration_sec=job.duration_sec or 0.0, segments=segments, summaries=summaries, timings_sec=timings,
        stats=compute_stats(segments, summaries, timings),
    )
