"""Seed data for development and the demo (idempotent: safe to run on every start).

Creates: default plans, the admin user (ADMIN_EMAIL / ADMIN_PASSWORD), two demo users on different plans and
three finished demo jobs (one per language) so History and Results can be used without uploading anything.

    python -m scripts.seed
"""
import logging
import math
import os
import random
import struct
import tempfile
import time
import uuid
import wave
from datetime import timedelta

from sqlalchemy import select, text

from core.config import get_settings
from core.db import SessionLocal
from core.logging import setup_logging
from core.storage import get_storage
from models import ActivityEvent, Job, User
from models.types import utcnow
from services.jobs import save_result
from services.plans import assign_plan, ensure_default_plans, get_plan
from services.users import create_user, get_user_by_email

log = logging.getLogger("seed")

DEMO_USERS = [
    {"email": "demo.free@summyai.kz", "name": "Demo Free", "plan": "free"},
    {"email": "demo.pro@summyai.kz", "name": "Demo Pro", "plan": "pro"},
]

# (owner email, title, lang, mode, threshold, minutes, days ago)
DEMO_JOBS = [
    ("demo.pro@summyai.kz", "Marketing lecture (demo)", "en", "both", 2, 4, 3),
    ("demo.pro@summyai.kz", "Интервью с экспертом (демо)", "ru", "filtered", 2, 3, 2),
    ("demo.free@summyai.kz", "Жоба жиналысы (демо)", "kk", "baseline", 2, 2, 1),
]


def wait_for_services(timeout: float = 90.0) -> None:
    storage, deadline = get_storage(), time.monotonic() + timeout
    while True:
        try:
            with SessionLocal() as db:
                db.execute(text("SELECT 1"))
            storage.ensure_bucket()
            return
        except Exception as exc:
            if time.monotonic() > deadline:
                raise
            log.info("waiting for database / MinIO (%s)", type(exc).__name__)
            time.sleep(2)


def make_demo_wav(path: str, seconds: int, seed: int, rate: int = 8000) -> None:
    """A quiet, speech-like tone (amplitude-modulated) so the player has something to play."""
    rng = random.Random(seed)
    freq = rng.choice([180, 210, 240])
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        chunk = rate  # one second at a time
        for s in range(seconds):
            env = 0.5 + 0.5 * math.sin(2 * math.pi * 0.35 * s + seed)
            w.writeframes(b"".join(
                struct.pack("<h", int(2200 * env * math.sin(2 * math.pi * freq * (1 + 0.05 * math.sin(s)) * i / rate)))
                for i in range(chunk)
            ))


def demo_timings(result, mode: str) -> dict[str, float]:
    """The mock runs with zero sleeps here, so give the demo jobs plausible per-stage timings (shown in the compare stats)."""
    d = result.duration_sec
    kept = sum(1 for s in result.segments if s.kept) / max(len(result.segments), 1)
    t = {"transcribing": round(d * 0.11 + 8, 1)}
    if mode in ("filtered", "both"):
        t["scoring"] = round(d * 0.012 + 1.5, 1)
        t["summarizing_filtered"] = round(4 + 0.03 * d * kept, 1)
    if mode in ("baseline", "both"):
        t["summarizing_baseline"] = round(6 + 0.07 * d, 1)
    return t


def ensure_users(db) -> dict[str, User]:
    s = get_settings()
    users: dict[str, User] = {}
    admin = get_user_by_email(db, s.admin_email) or create_user(db, s.admin_email, s.admin_password, s.admin_name, role="admin")
    if admin.role != "admin":
        admin.role = "admin"
        db.commit()
    users[admin.email] = admin
    demo_password = os.getenv("DEMO_PASSWORD", "Demo12345!")
    for spec in DEMO_USERS:
        user = get_user_by_email(db, spec["email"]) or create_user(db, spec["email"], demo_password, spec["name"])
        if spec["plan"] == "pro" and user.subscriptions and user.subscriptions[0].plan.code != "pro":
            assign_plan(db, user, get_plan(db, "pro"), utcnow() + timedelta(days=30), admin, "Demo account")
        users[user.email] = user
    return users


def ensure_demo_jobs(db, users: dict[str, User]) -> int:
    from pipeline.mock_pipeline import run_pipeline  # the mock directly: seed data must not depend on PIPELINE_IMPL

    os.environ["MOCK_STAGE_SECONDS"] = "0"
    os.environ.pop("MOCK_FAIL_STAGE", None)
    storage, created = get_storage(), 0
    for n, (email, title, lang, mode, threshold, minutes, days_ago) in enumerate(DEMO_JOBS):
        owner = users[email]
        if db.scalar(select(Job.id).where(Job.user_id == owner.id, Job.title == title)):
            continue
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = os.path.join(tmp, "demo.wav")
            make_demo_wav(wav_path, minutes * 60, seed=n + 1)
            result = run_pipeline(wav_path, lang, mode, threshold)
            result.timings_sec = demo_timings(result, mode)
            job_id = uuid.uuid4()
            key = f"audio/{owner.id}/{job_id}.wav"
            storage.upload_file(key, wav_path, "audio/wav")
        created_at = utcnow() - timedelta(days=days_ago, hours=2)
        job = Job(
            id=job_id, user_id=owner.id, title=title, lang=lang, mode=mode, threshold=threshold, status="queued",
            audio_key=key, original_filename="demo.wav", duration_sec=result.duration_sec, created_at=created_at,
        )
        db.add(job)
        db.flush()
        db.add(ActivityEvent(user_id=owner.id, type="upload", job_id=job.id, created_at=created_at,
                             meta={"mode": mode, "lang": lang, "duration_sec": result.duration_sec, "demo": True}))
        job.started_at = created_at + timedelta(seconds=2)
        save_result(db, job, result)
        job.finished_at = job.started_at + timedelta(seconds=sum(result.timings_sec.values()))  # processing time
        done_event = db.scalars(select(ActivityEvent).where(ActivityEvent.job_id == job.id, ActivityEvent.type == "job_done")).first()
        if done_event:
            done_event.created_at = job.finished_at
        db.commit()
        created += 1
    return created


def main() -> None:
    setup_logging(get_settings().log_level)
    wait_for_services()
    with SessionLocal() as db:
        ensure_default_plans(db)
        users = ensure_users(db)
        n = ensure_demo_jobs(db, users)
    log.info("seed done: admin=%s, demo users=%d, new demo jobs=%d", get_settings().admin_email, len(DEMO_USERS), n)


if __name__ == "__main__":
    main()
