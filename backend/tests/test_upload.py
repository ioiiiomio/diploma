"""POST /api/jobs validation (B4) and plan limits (B13)."""
from sqlalchemy import select

from core.config import get_settings
from core.db import SessionLocal
from models import Job, Plan


def err(r):
    body = r.json()
    return r.status_code, body["code"]


def test_requires_login(client, upload):
    assert err(upload(client)) == (401, "not_authenticated")


def test_happy_path_returns_202_and_queues(user_client, upload, queue, storage):
    r = upload(user_client, seconds=60, lang="ru", mode="filtered", title="  My talk  ")
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    assert [str(j) for j in queue] == [job_id]
    with SessionLocal() as db:
        job = db.scalar(select(Job))
        assert job.status == "queued" and job.title == "My talk" and job.lang == "ru"
        assert 59 < job.duration_sec < 61
        assert storage.exists(job.audio_key)


def test_title_defaults_to_filename(user_client, upload):
    assert upload(user_client, filename="Lecture 1.wav").status_code == 202
    assert user_client.get("/api/jobs").json()["items"][0]["title"] == "Lecture 1"


def test_unsupported_format(user_client, upload):
    assert err(upload(user_client, filename="notes.txt")) == (415, "unsupported_format")


def test_not_audio(user_client):
    r = user_client.post(
        "/api/jobs", files={"file": ("fake.mp3", b"definitely not audio" * 100, "audio/mpeg")},
        data={"lang": "en", "mode": "filtered"},
    )
    assert err(r) == (422, "invalid_audio")


def test_empty_file(user_client):
    r = user_client.post("/api/jobs", files={"file": ("a.wav", b"", "audio/wav")}, data={"lang": "en", "mode": "filtered"})
    assert err(r) == (422, "invalid_audio")


def test_bad_lang_mode_threshold(user_client, upload):
    assert err(upload(user_client, lang="de")) == (422, "invalid_language")
    assert err(upload(user_client, mode="nope")) == (422, "invalid_mode")
    assert err(upload(user_client, threshold=9)) == (422, "invalid_threshold")


def test_missing_field_uses_error_shape(user_client):
    r = user_client.post("/api/jobs", data={"lang": "en", "mode": "filtered"})
    assert err(r) == (422, "validation_error")


def test_file_too_large(user_client, upload):
    # MAX_UPLOAD_MB=5 in tests; 8 kHz 16-bit mono is 16 KB/s -> 400 s is ~6.4 MB
    assert err(upload(user_client, seconds=400)) == (413, "file_too_large")


def test_content_length_rejected_before_parsing(user_client):
    r = user_client.post("/api/jobs", content=b"x", headers={"content-length": str(50 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x"})
    assert err(r) == (413, "file_too_large")


def test_audio_too_long(user_client, upload, monkeypatch):
    monkeypatch.setattr(get_settings(), "max_audio_minutes", 1)
    assert err(upload(user_client, seconds=90)) == (422, "audio_too_long")


def test_free_plan_file_too_long(user_client, upload):
    # Free: 30 min per file. 31 min at 500 Hz is only ~1.9 MB
    assert err(upload(user_client, seconds=31 * 60, rate=500)) == (403, "file_too_long_for_plan")


def test_free_plan_has_no_compare_mode(user_client, upload):
    assert err(upload(user_client, mode="both")) == (403, "plan_feature_unavailable")


def test_pro_plan_allows_compare_and_long_files(client, make_user, login, upload):
    make_user("pro@example.com", plan="pro")
    login("pro@example.com")
    assert upload(client, seconds=31 * 60, rate=500, mode="both").status_code == 202


def test_monthly_quota(user_client, upload):
    # Free: 60 min / month. Two 25 min files fit, the third does not.
    assert upload(user_client, seconds=25 * 60, rate=500).status_code == 202
    assert upload(user_client, seconds=25 * 60, rate=500).status_code == 202
    r = upload(user_client, seconds=25 * 60, rate=500)
    assert err(r) == (403, "quota_exceeded")
    assert r.json()["details"]["minutes_left"] == 10
    me = user_client.get("/api/me").json()
    assert me["minutes_used"] == 50 and me["minutes_left"] == 10


def test_failed_jobs_do_not_consume_quota(user_client, upload):
    job_id = upload(user_client, seconds=25 * 60, rate=500).json()["job_id"]
    assert user_client.get("/api/me").json()["minutes_used"] == 25
    with SessionLocal() as db:
        db.get(Job, __import__("uuid").UUID(job_id)).status = "failed"
        db.commit()
    assert user_client.get("/api/me").json()["minutes_used"] == 0


def test_blocked_user_cannot_upload(client, make_user, login, upload):
    make_user()
    login()
    from models import User
    with SessionLocal() as db:
        db.scalar(select(User)).status = "blocked"
        db.commit()
    assert err(upload(client)) == (403, "account_blocked")


def test_plan_expiry_falls_back_to_free(client, make_user, login, upload):
    from datetime import timedelta

    from models import Subscription
    from models.types import utcnow

    make_user("pro@example.com", plan="pro")
    login("pro@example.com")
    with SessionLocal() as db:
        sub = db.scalar(select(Subscription))
        sub.expires_at = utcnow() - timedelta(days=1)
        db.commit()
    me = client.get("/api/me").json()
    assert me["plan"]["code"] == "free"
    assert err(upload(client, mode="both")) == (403, "plan_feature_unavailable")
    with SessionLocal() as db:
        statuses = sorted(s.status for s in db.scalars(select(Subscription)))
        assert statuses == ["active", "expired"]
        assert db.scalar(select(Plan).where(Plan.code == "pro")) is not None
