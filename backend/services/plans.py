"""Plans, subscriptions, monthly usage and upload limits."""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from core.errors import AppError
from models import Job, Plan, Subscription, User
from models.types import utcnow
from services.activity import log_event

# Placeholder numbers from the spec (to be confirmed). Price is display-only: there are no payments.
DEFAULT_PLANS = [
    {"code": "free", "name": "Free", "monthly_minutes": 60, "max_file_minutes": 30,
     "compare_mode_allowed": False, "price": Decimal("0")},
    {"code": "pro", "name": "Pro", "monthly_minutes": 600, "max_file_minutes": 120,
     "compare_mode_allowed": True, "price": Decimal("9.99")},
]


def ensure_default_plans(db: Session) -> None:
    """Idempotent: creates missing default plans, leaves edited ones alone."""
    existing = set(db.scalars(select(Plan.code)))
    for spec in DEFAULT_PLANS:
        if spec["code"] not in existing:
            db.add(Plan(**spec))
    db.commit()


def get_plan(db: Session, code: str) -> Plan | None:
    return db.scalar(select(Plan).where(Plan.code == code))


def month_start(now: datetime | None = None) -> datetime:
    now = now or utcnow()
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


# ------------------------------------------------------------------ subscriptions


def expire_due_subscriptions(db: Session, user_id: uuid.UUID | None = None) -> int:
    """Mark subscriptions past `expires_at` as expired and drop those users back to Free.

    Called lazily (on `me`/upload/admin lists) and by the daily Celery beat task.
    """
    now = utcnow()
    q = select(Subscription).where(
        Subscription.status == "active", Subscription.expires_at.is_not(None), Subscription.expires_at <= now
    )
    if user_id:
        q = q.where(Subscription.user_id == user_id)
    due = list(db.scalars(q))
    if not due:
        return 0
    free = get_plan(db, "free")
    for sub in due:
        sub.status = "expired"
    db.flush()
    for uid in {s.user_id for s in due}:
        has_active = db.scalar(
            select(func.count()).select_from(Subscription).where(Subscription.user_id == uid, Subscription.status == "active")
        )
        if not has_active and free:
            db.add(Subscription(user_id=uid, plan_id=free.id, status="active", started_at=now))
    db.commit()
    return len(due)


def get_active_subscription(db: Session, user_id: uuid.UUID) -> Subscription | None:
    expire_due_subscriptions(db, user_id)
    return db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user_id, Subscription.status == "active")
        .order_by(Subscription.started_at.desc(), Subscription.id.desc())
    )


def get_effective_plan(db: Session, user_id: uuid.UUID) -> tuple[Plan, Subscription | None]:
    sub = get_active_subscription(db, user_id)
    if sub:
        return sub.plan, sub
    free = get_plan(db, "free")
    if free is None:  # should not happen: plans are seeded on startup
        raise AppError(500, "internal_error", "Default plans are not seeded")
    return free, None


def assign_plan(
    db: Session, user: User, plan: Plan, expires_at: datetime | None, admin: User | None, note: str | None = None
) -> Subscription:
    """Replace the user's active subscription with a new one. Logs `plan_changed` (with the admin's id)."""
    now = utcnow()
    previous = db.scalars(select(Subscription).where(Subscription.user_id == user.id, Subscription.status == "active")).all()
    prev_plan = previous[0].plan.code if previous else None
    for sub in previous:
        sub.status = "cancelled"
        if sub.expires_at is None or sub.expires_at > now:
            sub.expires_at = now
    sub = Subscription(
        user_id=user.id, plan_id=plan.id, status="active", started_at=now, expires_at=expires_at,
        assigned_by=admin.id if admin else None, note=note or None,
    )
    db.add(sub)
    log_event(
        db, user.id, "plan_changed", from_plan=prev_plan, to_plan=plan.code,
        expires_at=expires_at.isoformat() if expires_at else None,
        admin_id=str(admin.id) if admin else None, admin_email=admin.email if admin else None,
    )
    db.commit()
    return sub


# ------------------------------------------------------------------ usage and limits


def minutes_used_this_month(db: Session, user_id: uuid.UUID) -> float:
    """Sum of duration_sec of this calendar month's jobs (UTC). Failed jobs don't consume quota."""
    seconds = db.scalar(
        select(func.coalesce(func.sum(Job.duration_sec), 0.0)).where(
            Job.user_id == user_id, Job.created_at >= month_start(), Job.status != "failed"
        )
    )
    return round(float(seconds or 0) / 60, 2)


def usage_summary(db: Session, user: User) -> dict:
    plan, sub = get_effective_plan(db, user.id)
    used = minutes_used_this_month(db, user.id)
    return {
        "plan": plan,
        "minutes_used": used,
        "minutes_left": max(round(plan.monthly_minutes - used, 2), 0),
        "expires_at": sub.expires_at if sub else None,
        "subscription_started_at": sub.started_at if sub else None,
    }


def check_upload_allowed(db: Session, user: User, duration_sec: float, mode: str) -> None:
    """Raises quota_exceeded / file_too_long_for_plan / plan_feature_unavailable."""
    plan, _ = get_effective_plan(db, user.id)
    minutes = duration_sec / 60
    if minutes > plan.max_file_minutes:
        raise AppError(
            403, "file_too_long_for_plan",
            f"Your {plan.name} plan allows files up to {plan.max_file_minutes} min.",
            max_file_minutes=plan.max_file_minutes, plan=plan.code,
        )
    if mode == "both" and not plan.compare_mode_allowed:
        raise AppError(403, "plan_feature_unavailable", f"Compare mode is not available on the {plan.name} plan.",
                       feature="compare_mode", plan=plan.code)
    used = minutes_used_this_month(db, user.id)
    left = max(plan.monthly_minutes - used, 0)
    if minutes > left:
        raise AppError(
            403, "quota_exceeded",
            f"Monthly limit reached: {used:.0f} of {plan.monthly_minutes} min used, {left:.0f} min left.",
            monthly_minutes=plan.monthly_minutes, minutes_used=used, minutes_left=left, plan=plan.code,
        )


def deactivate_all(db: Session) -> None:  # test/dev helper
    db.execute(update(Subscription).values(status="cancelled"))
    db.commit()
