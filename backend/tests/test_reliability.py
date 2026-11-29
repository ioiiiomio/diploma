"""Failure handling found by live chaos testing: killed worker, double delivery, storage/DB/Redis outages."""
import time
import uuid
from datetime import timedelta

import pytest
import redis
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from core.db import SessionLocal
from core.redis_client import fast_redis
from models import ActivityEvent, Job
from models.types import utcnow
from services.jobs import INTERRUPTED_MESSAGE, recover_orphaned_jobs
from worker.tasks import Heartbeat, run_job


def make_job(client, upload, **kw) -> uuid.UUID:
    r = upload(client, **kw)
    assert r.status_code == 202, r.text
    return uuid.UUID(r.json()["job_id"])


def set_job(job_id, **values):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        for k, v in values.items():
            setattr(job, k, v)
        db.commit()


def get_job(job_id) -> Job:
    with SessionLocal() as db:
        return db.get(Job, job_id)


# ------------------------------------------------------------------ orphaned jobs (worker killed mid-job)


def test_orphaned_running_job_is_failed_so_the_user_can_retry(user_client, upload):
    job_id = make_job(user_client, upload)
    long_ago = utcnow() - timedelta(minutes=10)
    set_job(job_id, status="transcribing", progress=12, started_at=long_ago, heartbeat_at=long_ago)  # the worker died here

    with SessionLocal() as db:
        assert recover_orphaned_jobs(db, stale_sec=120) == [job_id]
    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "failed" and job["error"] == INTERRUPTED_MESSAGE
    with SessionLocal() as db:
        ev = [e for e in db.scalars(select(ActivityEvent)) if e.type == "job_failed"]
        assert ev and ev[0].meta["stage"] == "transcribing"

    # the user can retry, and the retried job completes
    assert user_client.post(f"/api/jobs/{job_id}/retry").status_code == 202
    assert run_job(job_id) == "done"


def test_recovery_leaves_healthy_jobs_alone(user_client, upload):
    queued = make_job(user_client, upload)  # waiting in the queue: no worker yet, that is normal
    alive = make_job(user_client, upload)
    set_job(alive, status="scoring", started_at=utcnow() - timedelta(hours=1), heartbeat_at=utcnow() - timedelta(seconds=20))
    done = make_job(user_client, upload)
    assert run_job(done) == "done"
    with SessionLocal() as db:
        assert recover_orphaned_jobs(db, stale_sec=120) == []
    assert get_job(queued).status == "queued" and get_job(alive).status == "scoring" and get_job(done).status == "done"


def test_job_without_any_heartbeat_falls_back_to_started_at(user_client, upload):
    job_id = make_job(user_client, upload)
    set_job(job_id, status="summarizing", started_at=utcnow() - timedelta(minutes=5), heartbeat_at=None)
    with SessionLocal() as db:
        assert recover_orphaned_jobs(db, stale_sec=120) == [job_id]


def test_heartbeat_thread_stamps_the_running_job(user_client, upload):
    job_id = make_job(user_client, upload)
    set_job(job_id, status="transcribing", heartbeat_at=utcnow() - timedelta(hours=1))
    with Heartbeat(job_id, interval_sec=0.05):
        time.sleep(0.4)
    assert utcnow() - get_job(job_id).heartbeat_at < timedelta(seconds=5)


def test_a_finished_job_is_not_touched_by_late_heartbeats(user_client, upload):
    job_id = make_job(user_client, upload)
    run_job(job_id)
    before = get_job(job_id).heartbeat_at
    hb = Heartbeat(job_id, interval_sec=0.01)
    hb._beat()
    assert get_job(job_id).heartbeat_at == before  # only RUNNING jobs get heartbeats


# ------------------------------------------------------------------ never process a job twice


def test_redelivered_message_does_not_rerun_a_finished_or_failed_job(user_client, upload):
    job_id = make_job(user_client, upload)
    assert run_job(job_id) == "done"
    assert run_job(job_id) == "done"  # stale duplicate message: ignored
    set_job(job_id, status="failed", error="x")
    assert run_job(job_id) == "skipped"  # a failed job is only re-run through the explicit Retry
    assert get_job(job_id).status == "failed"


def test_a_job_that_is_already_running_is_not_claimed_again(user_client, upload):
    job_id = make_job(user_client, upload)
    set_job(job_id, status="scoring", heartbeat_at=utcnow())
    assert run_job(job_id) == "skipped"
    assert get_job(job_id).status == "scoring"


def test_only_one_of_two_concurrent_claims_wins(user_client, upload):
    from worker.tasks import _claim

    job_id = make_job(user_client, upload)
    first, second = _claim(job_id), _claim(job_id)
    assert first[0] == "claimed" and second == ("skipped", None)


# ------------------------------------------------------------------ outages


def test_storage_outage_on_upload_is_a_503_with_a_stable_code(user_client, upload, storage, monkeypatch):
    def down(*a, **k):
        raise ConnectionError("minio is down")

    monkeypatch.setattr(storage, "upload_file", down)
    r = upload(user_client)
    assert r.status_code == 503 and r.json()["code"] == "storage_unavailable"
    assert user_client.get("/api/jobs").json()["total"] == 0  # nothing half-created


def test_database_outage_is_a_503_not_a_500(user_client, monkeypatch):
    import api.routers.auth as auth_router

    def down(*a, **k):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(auth_router, "usage_summary", down)
    r = user_client.get("/api/me")
    assert r.status_code == 503 and r.json()["code"] == "service_unavailable"


def test_redis_client_fails_fast_when_redis_is_down():
    t0 = time.monotonic()
    with pytest.raises(redis.RedisError):
        fast_redis("redis://127.0.0.1:1/0").ping()
    assert time.monotonic() - t0 < 2.0


def test_rate_limiter_stops_hammering_a_dead_redis():
    from core.ratelimit import RateLimiter

    limiter = RateLimiter("redis://127.0.0.1:1/0")
    t0 = time.monotonic()
    for _ in range(5):  # first call trips the breaker; the rest use memory immediately
        limiter.hit("k", 60)
    assert limiter.count("k") == 5
    assert time.monotonic() - t0 < 3.0
