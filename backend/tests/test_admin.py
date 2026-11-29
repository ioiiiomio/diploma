"""Admin API (B15): stats, users, subscriptions, jobs, audit trail."""
import uuid
from datetime import timedelta

from sqlalchemy import select

from core.db import SessionLocal
from models import ActivityEvent, Subscription, User
from models.types import utcnow
from worker.tasks import run_job


def setup_world(client, make_user, login, upload):
    """admin + a free user with a finished job + a pro user expiring in 3 days."""
    admin_id = make_user("root@example.com", name="Root Admin", role="admin")
    ann_id = make_user("ann@example.com", name="Ann Free")
    bob_id = make_user("bob@example.com", name="Bob Pro", plan="pro")
    with SessionLocal() as db:
        sub = db.scalar(select(Subscription).where(Subscription.user_id == bob_id, Subscription.status == "active"))
        sub.expires_at = utcnow() + timedelta(days=3)
        db.commit()
    login("ann@example.com")
    job_id = upload(client, seconds=120, title="Ann talk").json()["job_id"]
    run_job(uuid.UUID(job_id))
    upload(client, seconds=60, title="Ann second")  # stays queued
    login("root@example.com")
    return admin_id, ann_id, bob_id, job_id


def test_stats(client, make_user, login, upload):
    setup_world(client, make_user, login, upload)
    s = client.get("/api/admin/stats").json()
    assert s["total_users"] == 3
    assert s["jobs_today"] == 2 and s["jobs_total_30d"] == 2
    assert len(s["jobs_per_day"]) == 30 and s["jobs_per_day"][-1]["count"] == 2
    assert s["failed_jobs"] == 0 and s["failure_rate"] == 0
    assert s["audio_minutes_processed"] == 2.0  # only the finished 2-minute job
    assert {p["plan"]: p["count"] for p in s["users_per_plan"]} == {"free": 2, "pro": 1}
    assert s["active_users_7d"] >= 2  # ann + admin logged in
    assert [e["email"] if "email" in e else e["user_email"] for e in s["expiring_subscriptions"]] == ["bob@example.com"]
    assert s["recent_activity"][0]["type"] in {"upload", "login", "job_done"}


def test_users_list_filters_and_usage(client, make_user, login, upload):
    setup_world(client, make_user, login, upload)
    body = client.get("/api/admin/users").json()
    assert body["total"] == 3
    ann = next(u for u in body["items"] if u["email"] == "ann@example.com")
    assert ann["plan"]["code"] == "free" and ann["minutes_used"] == 3.0 and ann["jobs_count"] == 2
    assert ann["last_active_at"] is not None
    assert client.get("/api/admin/users?q=BOB").json()["total"] == 1
    assert client.get("/api/admin/users?plan=pro").json()["items"][0]["email"] == "bob@example.com"
    assert client.get("/api/admin/users?status=blocked").json()["total"] == 0
    assert client.get("/api/admin/users?size=2&page=2").json()["items"].__len__() == 1


def test_user_detail_and_activity(client, make_user, login, upload):
    _, ann_id, _, _ = setup_world(client, make_user, login, upload)
    d = client.get(f"/api/admin/users/{ann_id}").json()
    assert d["email"] == "ann@example.com" and len(d["recent_jobs"]) == 2
    assert d["recent_jobs"][0]["user_email"] == "ann@example.com"
    assert [s["plan"]["code"] for s in d["subscriptions"]] == ["free"]
    act = client.get(f"/api/admin/users/{ann_id}/activity").json()
    assert {e["type"] for e in act["items"]} == {"login", "upload", "job_done"}
    only = client.get(f"/api/admin/users/{ann_id}/activity?type=upload").json()
    assert only["total"] == 2 and all(e["type"] == "upload" for e in only["items"])
    assert client.get(f"/api/admin/users/{uuid.uuid4()}").json()["code"] == "user_not_found"


def test_assign_plan_is_logged_with_admin_id(client, make_user, login, upload):
    admin_id, ann_id, _, _ = setup_world(client, make_user, login, upload)
    expires = (utcnow() + timedelta(days=30)).isoformat()
    r = client.post(f"/api/admin/users/{ann_id}/subscription", json={"plan": "pro", "expires_at": expires, "note": "thesis"})
    assert r.status_code == 201
    body = r.json()
    assert body["plan"]["code"] == "pro" and body["status"] == "active" and body["assigned_by_email"] == "root@example.com"
    d = client.get(f"/api/admin/users/{ann_id}").json()
    assert d["plan"]["code"] == "pro" and d["plan_expires_at"]
    assert [(s["plan"]["code"], s["status"]) for s in d["subscriptions"]] == [("pro", "active"), ("free", "cancelled")]
    with SessionLocal() as db:
        ev = db.scalars(select(ActivityEvent).where(ActivityEvent.type == "plan_changed")).all()
        mine = [e for e in ev if e.user_id == ann_id][-1]
        assert mine.meta["admin_id"] == str(admin_id) and mine.meta["from_plan"] == "free" and mine.meta["to_plan"] == "pro"
    # the new plan takes effect for the user right away
    login("ann@example.com")
    assert client.get("/api/me").json()["plan"]["code"] == "pro"


def test_assign_plan_validation(client, make_user, login, upload):
    _, ann_id, _, _ = setup_world(client, make_user, login, upload)
    past = (utcnow() - timedelta(days=1)).isoformat()
    r = client.post(f"/api/admin/users/{ann_id}/subscription", json={"plan": "pro", "expires_at": past})
    assert r.status_code == 422 and r.json()["code"] == "invalid_expiry"
    r = client.post(f"/api/admin/users/{ann_id}/subscription", json={"plan": "gold"})
    assert r.status_code == 404 and r.json()["code"] == "plan_not_found"


def test_block_and_unblock_logged(client, make_user, login, upload):
    admin_id, ann_id, _, _ = setup_world(client, make_user, login, upload)
    r = client.patch(f"/api/admin/users/{ann_id}", json={"status": "blocked"})
    assert r.status_code == 200 and r.json()["status"] == "blocked"
    assert client.get("/api/admin/users?status=blocked").json()["total"] == 1
    client.patch(f"/api/admin/users/{ann_id}", json={"status": "active"})
    with SessionLocal() as db:
        types = [e.type for e in db.scalars(select(ActivityEvent).where(ActivityEvent.user_id == ann_id).order_by(ActivityEvent.id))]
        assert "user_blocked" in types and "user_unblocked" in types
        blocked = db.scalar(select(ActivityEvent).where(ActivityEvent.type == "user_blocked"))
        assert blocked.meta["admin_id"] == str(admin_id)


def test_change_role_and_self_protection(client, make_user, login, upload):
    admin_id, ann_id, _, _ = setup_world(client, make_user, login, upload)
    assert client.patch(f"/api/admin/users/{ann_id}", json={"role": "admin"}).json()["role"] == "admin"
    r = client.patch(f"/api/admin/users/{admin_id}", json={"status": "blocked"})
    assert r.status_code == 400 and r.json()["code"] == "cannot_modify_self"
    r = client.patch(f"/api/admin/users/{admin_id}", json={"role": "user"})
    assert r.status_code == 400


def test_subscriptions_list_and_expiring_filter(client, make_user, login, upload):
    setup_world(client, make_user, login, upload)
    assert client.get("/api/admin/subscriptions").json()["total"] == 3
    assert client.get("/api/admin/subscriptions?plan=pro").json()["total"] == 1
    exp = client.get("/api/admin/subscriptions?expiring_within_days=7").json()
    assert [i["user_email"] for i in exp["items"]] == ["bob@example.com"]
    assert client.get("/api/admin/subscriptions?expiring_within_days=2").json()["total"] == 0
    assert client.get("/api/admin/subscriptions?status=expired").json()["total"] == 0


def test_expired_subscriptions_are_swept(client, make_user, login, upload):
    _, _, bob_id, _ = setup_world(client, make_user, login, upload)
    with SessionLocal() as db:
        sub = db.scalar(select(Subscription).where(Subscription.user_id == bob_id, Subscription.status == "active"))
        sub.expires_at = utcnow() - timedelta(hours=1)
        db.commit()
    from worker.tasks import expire_subscriptions

    assert expire_subscriptions() == 1
    assert client.get("/api/admin/subscriptions?status=expired").json()["total"] == 1
    assert client.get("/api/admin/users?q=bob").json()["items"][0]["plan"]["code"] == "free"


def test_jobs_list(client, make_user, login, upload):
    setup_world(client, make_user, login, upload)
    body = client.get("/api/admin/jobs").json()
    assert body["total"] == 2 and body["items"][0]["user_email"] == "ann@example.com"
    assert client.get("/api/admin/jobs?status=done").json()["total"] == 1
    assert client.get("/api/admin/jobs?status=queued").json()["total"] == 1
    assert client.get("/api/admin/jobs?user=ann").json()["total"] == 2
    assert client.get("/api/admin/jobs?user=bob").json()["total"] == 0
    assert client.get("/api/admin/jobs?q=second").json()["total"] == 1


def test_add_user(client, make_user, login):
    make_user("root@example.com", role="admin")
    login("root@example.com")
    r = client.post("/api/admin/users", json={"email": "dina@example.com", "password": "Password123!", "name": "Dina", "plan": "pro"})
    assert r.status_code == 201 and r.json()["plan"]["code"] == "pro"
    assert client.post("/api/admin/users", json={"email": "dina@example.com", "password": "Password123!", "name": "Dina"}).status_code == 409


def test_activity_never_contains_passwords_or_transcript(client, make_user, login, upload):
    setup_world(client, make_user, login, upload)
    with SessionLocal() as db:
        blob = " ".join(str(e.meta) for e in db.scalars(select(ActivityEvent)))
        assert "Password123!" not in blob and "$argon2" not in blob  # no passwords or hashes
        assert "MOCK SUMMARY" not in blob and "Uh-huh" not in blob  # no summary / transcript text
        assert db.scalar(select(User).where(User.email == "ann@example.com")) is not None
