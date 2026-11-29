"""Shared FastAPI dependencies: DB session, current user, admin guard."""
import uuid

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from core.config import get_settings
from core.db import get_db
from core.errors import AppError
from core.security import decode_access_token
from models import User


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(get_settings().cookie_name)
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):  # convenience for curl / Swagger UI
            token = auth[7:]
    payload = decode_access_token(token) if token else None
    if not payload:
        raise AppError(401, "not_authenticated", "Please log in.")
    try:
        user = db.get(User, uuid.UUID(payload["sub"]))
    except (ValueError, KeyError):
        user = None
    if user is None:
        raise AppError(401, "not_authenticated", "Please log in.")
    if user.status == "blocked":
        raise AppError(403, "account_blocked", "Your account is blocked. Contact the administrator.")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    # Role is checked against the database, not only the JWT claim, so demotion takes effect immediately.
    if user.role != "admin":
        raise AppError(403, "forbidden", "Administrator access required.")
    return user
