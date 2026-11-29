"""Auth (B12), /api/me, permissions."""
from sqlalchemy import select

from core.db import SessionLocal
from models import ActivityEvent, User

CREDS = {"email": "new@example.com", "password": "Password123!", "name": "New User"}


def test_register_gives_free_plan_and_sets_httponly_cookie(client):
    r = client.post("/api/auth/register", json=CREDS)
    assert r.status_code == 201
    body = r.json()
    assert body["email"] == "new@example.com" and body["role"] == "user"
    assert body["plan"]["code"] == "free" and body["minutes_left"] == 60
    cookie = r.headers["set-cookie"]
    assert "access_token=" in cookie and "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert client.get("/api/me").json()["email"] == "new@example.com"


def test_password_is_hashed(client):
    client.post("/api/auth/register", json=CREDS)
    with SessionLocal() as db:
        user = db.scalar(select(User))
        assert user.password_hash != CREDS["password"] and user.password_hash.startswith("$argon2")


def test_register_duplicate_email_and_weak_password(client):
    client.post("/api/auth/register", json=CREDS)
    r = client.post("/api/auth/register", json={**CREDS, "email": "NEW@example.com"})
    assert r.status_code == 409 and r.json()["code"] == "email_taken"
    r = client.post("/api/auth/register", json={**CREDS, "email": "x@example.com", "password": "short"})
    assert r.status_code == 422 and r.json()["code"] == "validation_error"


def test_login_logout_flow(client, make_user):
    make_user()
    assert client.get("/api/me").status_code == 401
    r = client.post("/api/auth/login", json={"email": "USER@example.com", "password": "Password123!"})
    assert r.status_code == 200
    assert client.get("/api/me").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.clear()
    assert client.get("/api/me").json()["code"] == "not_authenticated"
    with SessionLocal() as db:
        assert [e.type for e in db.scalars(select(ActivityEvent))] == ["login"]
        assert db.scalar(select(User)).last_login_at is not None


def test_wrong_password_and_unknown_email_look_the_same(client, make_user):
    make_user()
    a = client.post("/api/auth/login", json={"email": "user@example.com", "password": "nope-nope-nope"})
    b = client.post("/api/auth/login", json={"email": "ghost@example.com", "password": "nope-nope-nope"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json() and a.json()["code"] == "invalid_credentials"


def test_login_rate_limit(client, make_user):
    make_user()
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "user@example.com", "password": "wrong-wrong"}).status_code == 401
    r = client.post("/api/auth/login", json={"email": "user@example.com", "password": "Password123!"})
    assert r.status_code == 429 and r.json()["code"] == "rate_limited"


def test_blocked_user_cannot_login_or_use_old_session(client, make_user, login):
    make_user()
    login()
    with SessionLocal() as db:
        db.scalar(select(User)).status = "blocked"
        db.commit()
    assert client.get("/api/me").json()["code"] == "account_blocked"
    client.cookies.clear()
    r = client.post("/api/auth/login", json={"email": "user@example.com", "password": "Password123!"})
    assert r.status_code == 403 and r.json()["code"] == "account_blocked"


def test_tampered_or_garbage_token_is_rejected(client):
    client.cookies.set("access_token", "garbage.token.value")
    assert client.get("/api/me").status_code == 401


def test_admin_endpoints_require_admin(client, make_user, login):
    assert client.get("/api/admin/stats").status_code == 401
    make_user()
    login()
    for path in ("/stats", "/users", "/subscriptions", "/jobs", "/plans", "/activity"):
        r = client.get(f"/api/admin{path}")
        assert r.status_code == 403 and r.json()["code"] == "forbidden", path
    assert client.patch("/api/admin/users/00000000-0000-0000-0000-000000000000", json={"status": "blocked"}).status_code == 403


def test_error_shape_for_unknown_route(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and set(r.json()) == {"code", "message"}


def test_health(client):
    r = client.get("/api/health")
    assert r.json()["checks"]["db"] == "ok"  # redis/minio are not running in unit tests
