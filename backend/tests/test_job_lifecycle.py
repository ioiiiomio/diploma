"""Job lifecycle with the mock pipeline: queued -> done, forced failure, retry, result/export/delete (B5, B7, B8, B9, B11)."""
import uuid

import pytest
from sqlalchemy import select

from core.db import SessionLocal
from models import ActivityEvent, Job, Segment
from worker.progress import ProgressTracker
from worker.tasks import run_job


def create(client, upload, **kw):
    r = upload(client, **kw)
    assert r.status_code == 202, r.text
    return r.json()["job_id"]


def events(*types):
    with SessionLocal() as db:
        return [e for e in db.scalars(select(ActivityEvent).order_by(ActivityEvent.id)) if not types or e.type in types]


def test_queued_to_done_with_mock(user_client, upload, queue):
    job_id = create(user_client, upload, seconds=90, lang="ru", mode="filtered")
    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "queued" and job["progress"] == 0 and job["error"] is None

    # result is not available yet -> 409
    r = user_client.get(f"/api/jobs/{job_id}/result")
    assert r.status_code == 409 and r.json()["code"] == "job_not_ready"

    assert run_job(uuid.UUID(job_id)) == "done"

    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "done" and job["progress"] == 100
    assert job["started_at"] and job["finished_at"]

    res = user_client.get(f"/api/jobs/{job_id}/result").json()
    assert set(res) >= {"language", "duration_sec", "segments", "summaries", "timings_sec", "stats"}
    assert res["language"] == "ru" and res["mode"] == "filtered"
    assert len(res["segments"]) >= 9
    assert all(s["kept"] == (s["score"] >= res["threshold"]) for s in res["segments"])
    assert res["summaries"]["filtered"] and res["summaries"]["baseline"] is None
    assert {"transcribing", "scoring", "summarizing_filtered"} <= res["timings_sec"].keys()
    assert [e.type for e in events("upload", "job_done")] == ["upload", "job_done"]


def test_comparison_stats_both_mode(client, make_user, login, upload):
    make_user("pro@example.com", plan="pro")
    login("pro@example.com")
    job_id = create(client, upload, seconds=120, mode="both", threshold=3)
    run_job(uuid.UUID(job_id))
    res = client.get(f"/api/jobs/{job_id}/result").json()
    st = res["stats"]
    assert st["segments_total"] == len(res["segments"])
    assert st["segments_kept"] == sum(s["kept"] for s in res["segments"])
    assert st["segments_kept"] + st["segments_dropped"] == st["segments_total"]
    assert 0 < st["kept_pct_duration"] < 100 and 0 < st["kept_pct_segments"] < 100
    assert st["summary_words"]["filtered"] > 0 and st["summary_words"]["baseline"] > 0
    assert st["processing_sec"]["filtered"] is not None and st["processing_sec"]["baseline"] is not None
    assert set(st["timings_sec"]) == {"transcribing", "scoring", "summarizing_filtered", "summarizing_baseline"}


def test_baseline_mode_has_no_scores(user_client, upload):
    job_id = create(user_client, upload, mode="baseline")
    run_job(uuid.UUID(job_id))
    res = user_client.get(f"/api/jobs/{job_id}/result").json()
    assert all(s["score"] is None and s["kept"] for s in res["segments"])
    assert res["summaries"]["filtered"] is None and res["summaries"]["baseline"]
    assert res["stats"]["kept_pct_duration"] == 100


def test_forced_failure_then_retry(user_client, upload, monkeypatch):
    job_id = create(user_client, upload)
    monkeypatch.setenv("MOCK_FAIL_STAGE", "scoring")
    assert run_job(uuid.UUID(job_id)) == "failed"
    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "failed" and "scoring" in job["error"] and job["finished_at"]
    assert user_client.get(f"/api/jobs/{job_id}/result").json()["code"] == "job_not_ready"
    assert [e.type for e in events("job_failed")] == ["job_failed"]
    assert events("job_failed")[0].meta["stage"] == "scoring"

    monkeypatch.delenv("MOCK_FAIL_STAGE")
    r = user_client.post(f"/api/jobs/{job_id}/retry")
    assert r.status_code == 202 and r.json()["status"] == "queued" and r.json()["error"] is None
    assert run_job(uuid.UUID(job_id)) == "done"
    assert user_client.get(f"/api/jobs/{job_id}/result").status_code == 200


def test_retry_only_failed_jobs(user_client, upload):
    job_id = create(user_client, upload)
    r = user_client.post(f"/api/jobs/{job_id}/retry")
    assert r.status_code == 409 and r.json()["code"] == "job_not_failed"


def test_unreadable_audio_in_worker_marks_failed(user_client, upload, storage):
    job_id = create(user_client, upload)
    with SessionLocal() as db:
        key = db.get(Job, uuid.UUID(job_id)).audio_key
    storage._p(key).write_bytes(b"corrupted")
    assert run_job(uuid.UUID(job_id)) == "failed"
    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "failed" and job["error"]


def test_worker_exception_marks_failed(user_client, upload):
    job_id = create(user_client, upload)

    def boom(*a, **k):
        raise RuntimeError("gpu on fire")

    assert run_job(uuid.UUID(job_id), pipeline=boom) == "failed"
    job = user_client.get(f"/api/jobs/{job_id}").json()
    assert "gpu on fire" in job["error"]


def test_results_are_saved_in_one_transaction(user_client, upload):
    """If saving fails midway nothing is half-written and the job is marked failed."""
    job_id = create(user_client, upload)

    from pipeline import get_pipeline

    real = get_pipeline()

    def bad_pipeline(*a, **k):
        res = real(*a, **k)
        res.segments[0].idx = res.segments[1].idx  # violates unique(job_id, idx)
        return res

    assert run_job(uuid.UUID(job_id), pipeline=bad_pipeline) == "failed"
    with SessionLocal() as db:
        assert db.scalar(select(Segment).where(Segment.job_id == uuid.UUID(job_id))) is None


def test_list_filters_and_pagination(user_client, upload):
    for title, lang in [("Alpha talk", "en"), ("Beta call", "ru"), ("Gamma talk", "kk")]:
        create(user_client, upload, title=title, lang=lang)
    done = create(user_client, upload, title="Delta", lang="en")
    run_job(uuid.UUID(done))

    body = user_client.get("/api/jobs").json()
    assert body["total"] == 4 and body["items"][0]["title"] == "Delta"  # newest first
    assert user_client.get("/api/jobs?q=talk").json()["total"] == 2
    assert user_client.get("/api/jobs?lang=ru").json()["total"] == 1
    assert user_client.get("/api/jobs?status=done").json()["total"] == 1
    page = user_client.get("/api/jobs?size=3&page=2").json()
    assert len(page["items"]) == 1 and page["pages"] == 2


def test_users_see_only_their_own_jobs(client, make_user, login, upload):
    make_user("a@example.com")
    make_user("b@example.com")
    login("a@example.com")
    job_id = create(client, upload)
    login("b@example.com")
    for path in ("", "/result", "/audio"):
        assert client.get(f"/api/jobs/{job_id}{path}").status_code == 404
    assert client.delete(f"/api/jobs/{job_id}").status_code == 404
    assert client.get("/api/jobs").json()["total"] == 0


def test_admin_can_open_any_job(client, make_user, login, upload):
    make_user("a@example.com")
    make_user("root@example.com", role="admin")
    login("a@example.com")
    job_id = create(client, upload)
    run_job(uuid.UUID(job_id))
    login("root@example.com")
    assert client.get(f"/api/jobs/{job_id}/result").status_code == 200
    assert client.get("/api/jobs").json()["total"] == 0  # own list only
    assert client.get("/api/admin/jobs").json()["total"] == 1


def test_not_found_and_bad_ids(user_client):
    r = user_client.get(f"/api/jobs/{uuid.uuid4()}")
    assert r.status_code == 404 and r.json()["code"] == "job_not_found"
    assert user_client.get("/api/jobs/not-a-uuid").status_code == 422


def test_delete_removes_rows_and_audio(user_client, upload, storage):
    job_id = create(user_client, upload)
    run_job(uuid.UUID(job_id))
    with SessionLocal() as db:
        key = db.get(Job, uuid.UUID(job_id)).audio_key
    assert storage.exists(key)
    assert user_client.delete(f"/api/jobs/{job_id}").status_code == 204
    assert not storage.exists(key)
    assert user_client.get(f"/api/jobs/{job_id}").status_code == 404
    with SessionLocal() as db:
        assert db.scalar(select(Segment)) is None
        ev = events("delete")[0]
        assert ev.job_id is None and ev.meta["deleted_job_id"] == job_id


def test_audio_url(user_client, upload):
    job_id = create(user_client, upload)
    body = user_client.get(f"/api/jobs/{job_id}/audio").json()
    assert body["url"].startswith("http://minio.test/audio/") and body["expires_in"] > 0


def test_worker_ignores_deleted_job(user_client, upload):
    job_id = create(user_client, upload)
    user_client.delete(f"/api/jobs/{job_id}")
    assert run_job(uuid.UUID(job_id)) == "missing"


def test_enqueue_failure_cleans_up(user_client, upload, monkeypatch, storage):
    import services.jobs as js

    def down(_):
        raise ConnectionError("redis down")

    monkeypatch.setattr(js, "enqueue_job", down)
    r = upload(user_client)
    assert r.status_code == 503 and r.json()["code"] == "queue_unavailable"
    assert user_client.get("/api/jobs").json()["total"] == 0


# ------------------------------------------------------------------ progress mapping


class _Recorder:
    def __init__(self):
        self.calls = []


@pytest.mark.parametrize("mode", ["filtered", "baseline", "both"])
def test_progress_is_monotonic_and_throttled(user_client, upload, mode, make_user):
    if mode == "both":
        make_user("pro@example.com", plan="pro")
        user_client.post("/api/auth/login", json={"email": "pro@example.com", "password": "Password123!"})
    job_id = uuid.UUID(create(user_client, upload, mode=mode))
    seen = []
    tracker = ProgressTracker(SessionLocal, job_id, mode, interval_sec=3600)  # writes only on stage changes
    orig = tracker._write
    tracker._write = lambda stage, p: (seen.append((stage, p)), orig(stage, p))[0]

    stages = ["transcribing", "scoring", "summarizing"] if mode != "baseline" else ["transcribing", "summarizing"]
    for stage in stages:
        passes = 2 if (stage == "summarizing" and mode == "both") else 1
        for _ in range(passes):
            for i in range(11):
                tracker(stage, i / 10)
    progress = [p for _, p in seen]
    assert progress == sorted(progress) and progress[-1] <= 99
    assert [s for s, _ in seen] == stages  # throttled: exactly one write per stage change
    with SessionLocal() as db:
        assert db.get(Job, job_id).status == stages[-1]
