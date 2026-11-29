"""Maps pipeline `on_progress(stage, fraction)` callbacks to job `status` + `progress` (0-100) in the DB."""
import logging
import time
import uuid
from collections.abc import Callable

from sqlalchemy.orm import Session

from models import Job

log = logging.getLogger(__name__)

# Share of the overall progress bar per stage. Baseline-only skips scoring.
RANGES_WITH_SCORING = {"transcribing": (0, 60), "scoring": (60, 70), "summarizing": (70, 99)}
RANGES_BASELINE = {"transcribing": (0, 70), "summarizing": (70, 99)}


class ProgressTracker:
    """Callable passed as `on_progress`. Writes to the DB at most ~once per second (always on stage change)."""

    def __init__(self, session_factory: Callable[[], Session], job_id: uuid.UUID, mode: str, interval_sec: float = 1.0):
        self._factory = session_factory
        self._job_id = job_id
        self._ranges = RANGES_BASELINE if mode == "baseline" else RANGES_WITH_SCORING
        # `both` runs the summarizer twice (filtered, baseline) and the stage fraction restarts at 0 for the second pass.
        self._summary_passes = 2 if mode == "both" else 1
        self._interval = interval_sec
        self._stage: str | None = None
        self._last_fraction = 0.0
        self._pass = 0
        self._last_write = 0.0
        self._last_progress = -1
        self.writes = 0

    def __call__(self, stage: str, fraction: float) -> None:
        fraction = min(max(fraction, 0.0), 1.0)
        stage_changed = stage != self._stage
        if stage_changed:
            self._stage, self._pass, self._last_fraction = stage, 0, 0.0
        elif stage == "summarizing" and fraction < self._last_fraction and self._pass < self._summary_passes - 1:
            self._pass += 1  # second summarizer pass started
        self._last_fraction = fraction

        lo, hi = self._ranges.get(stage, (0, 99))
        passes = self._summary_passes if stage == "summarizing" else 1
        progress = int(lo + (hi - lo) * ((self._pass + fraction) / passes))
        progress = max(progress, self._last_progress)  # never go backwards

        now = time.monotonic()
        if not stage_changed and now - self._last_write < self._interval:
            return
        self._write(stage, progress)
        self._last_write, self._last_progress = now, progress

    def _write(self, stage: str, progress: int) -> None:
        try:
            with self._factory() as db:
                job = db.get(Job, self._job_id)
                if job is None:  # deleted while processing
                    return
                job.status, job.progress = stage, progress
                db.commit()
                self.writes += 1
        except Exception:  # progress is best-effort, never fail the job because of it
            log.warning("could not write progress", exc_info=True)
