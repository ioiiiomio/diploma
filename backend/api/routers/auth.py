from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from api.deps import get_current_user
from api.schemas import LoginIn, MeOut, RegisterIn
from core.config import get_settings
from core.db import get_db
from core.errors import AppError
from core.ratelimit import RateLimiter, get_login_limiter
from core.security import create_access_token, hash_password, verify_password
from models import User
from models.types import utcnow
from services.activity import log_event
from services.plans import usage_summary
from services.users import create_user, get_user_by_email, normalize_email

router = APIRouter(tags=["auth"])

_DUMMY_HASH = hash_password("dummy-password-for-timing")


def me_payload(db: Session, user: User) -> MeOut:
    usage = usage_summary(db, user)
    return MeOut.model_validate({**{c: getattr(user, c) for c in
                                    ("id", "email", "name", "role", "status", "created_at", "last_login_at")}, **usage})


def _set_cookie(response: Response, user: User) -> None:
    s = get_settings()
    response.set_cookie(
        s.cookie_name, create_access_token(user.id, user.role), max_age=s.jwt_expire_minutes * 60,
        httponly=True, samesite="lax", secure=s.cookie_secure, path="/",
    )


@router.post("/auth/register", response_model=MeOut, status_code=201)
def register(body: RegisterIn, response: Response, db: Session = Depends(get_db)):
    user = create_user(db, body.email, body.password, body.name)  # Free plan
    user.last_login_at = utcnow()
    log_event(db, user.id, "login", method="register")
    db.commit()
    _set_cookie(response, user)
    return me_payload(db, user)


@router.post("/auth/login", response_model=MeOut)
def login(
    body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db),
    limiter: RateLimiter = Depends(get_login_limiter),
):
    s = get_settings()
    ip = request.client.host if request.client else "?"
    key = f"login:{ip}:{normalize_email(body.email)}"
    if limiter.count(key) >= s.login_rate_limit_attempts:
        raise AppError(429, "rate_limited", "Too many failed login attempts. Try again later.")
    user = get_user_by_email(db, body.email)
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok:
        limiter.hit(key, s.login_rate_limit_window_sec)
        raise AppError(401, "invalid_credentials", "Wrong email or password.")
    if user.status == "blocked":
        raise AppError(403, "account_blocked", "Your account is blocked. Contact the administrator.")
    limiter.reset(key)
    user.last_login_at = utcnow()
    log_event(db, user.id, "login", method="password")
    db.commit()
    _set_cookie(response, user)
    return me_payload(db, user)


@router.post("/auth/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(get_settings().cookie_name, path="/")


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return me_payload(db, user)
