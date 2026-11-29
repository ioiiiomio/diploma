"""User creation and lookup."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from core.errors import AppError
from core.security import hash_password
from models import Subscription, User
from models.types import utcnow
from services.plans import get_plan


def normalize_email(email: str) -> str:
    return email.strip().lower()


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == normalize_email(email)))


def create_user(
    db: Session, email: str, password: str, name: str, role: str = "user", plan_code: str = "free"
) -> User:
    if get_user_by_email(db, email):
        raise AppError(409, "email_taken", "An account with this email already exists.")
    plan = get_plan(db, plan_code)
    if plan is None:
        raise AppError(500, "internal_error", f"Plan '{plan_code}' is not seeded")
    user = User(email=normalize_email(email), password_hash=hash_password(password), name=name.strip(), role=role)
    db.add(user)
    db.flush()
    db.add(Subscription(user_id=user.id, plan_id=plan.id, status="active", started_at=utcnow()))
    db.commit()
    return user
