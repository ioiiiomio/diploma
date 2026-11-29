"""Admin API: stats, users, activity, subscriptions, jobs. Every route requires role=admin (403 otherwise)."""
import math
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from api.deps import require_admin
from api.schemas import (
    ActivityOut,
    AdminJobOut,
    AdminStats,
    AdminUserCreate,
    AdminUserDetail,
    AdminUserPatch,
    AdminUserRow,
    AssignSubscriptionIn,
    DayCount,
    Page,
    PlanCount,
    PlanOut,
    SubscriptionOut,
)
from core.db import get_db
from core.errors import AppError
from models import ActivityEvent, Job, Plan, Subscription, User
from models.types import utcnow
from services.activity import log_event
from services.plans import assign_plan, expire_due_subscriptions, get_plan, month_start
from services.users import create_user

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

# What counts as the user "being active" (admin actions logged against a user do not)
USER_ACTIONS = ("login", "upload", "export", "delete")


def _contains(col, q: str):
    return func.lower(col).contains(q.strip().lower(), autoescape=True)


def _page(db: Session, query, page: int, size: int, unique: bool = False):
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    result = db.scalars(query.limit(size).offset((page - 1) * size))
    items = result.unique().all() if unique else result.all()
    return items, {"total": total, "page": page, "size": size, "pages": max(math.ceil(total / size), 1)}


def _get_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(404, "user_not_found", "User not found.")
    return user


# ------------------------------------------------------------------ serializers


def sub_out(s: Subscription) -> SubscriptionOut:
    return SubscriptionOut(
        id=s.id, user_id=s.user_id, user_email=s.user.email if s.user else None, user_name=s.user.name if s.user else None,
        plan=PlanOut.model_validate(s.plan), status=s.status, started_at=s.started_at, expires_at=s.expires_at,
        assigned_by=s.assigned_by, assigned_by_email=s.assigner.email if s.assigner else None, note=s.note,
    )


def job_out(j: Job) -> AdminJobOut:
    return AdminJobOut.model_validate(
        {**{c: getattr(j, c) for c in AdminJobOut.model_fields if hasattr(j, c) and c not in ("user_email", "user_name")},
         "user_email": j.user.email, "user_name": j.user.name}
    )


def activity_out(e: ActivityEvent) -> ActivityOut:
    return ActivityOut(
        id=e.id, type=e.type, job_id=e.job_id, meta=e.meta or {}, created_at=e.created_at, user_id=e.user_id,
        user_email=e.user.email if e.user else None, user_name=e.user.name if e.user else None,
    )


def _user_rows(db: Session, users: list[User]) -> list[AdminUserRow]:
    ids = [u.id for u in users]
    if not ids:
        return []
    subs = {
        s.user_id: s
        for s in db.scalars(
            select(Subscription).where(Subscription.user_id.in_(ids), Subscription.status == "active")
            .order_by(Subscription.started_at, Subscription.id)  # later rows overwrite earlier ones
        )
    }
    free = get_plan(db, "free")
    used = dict(db.execute(
        select(Job.user_id, func.coalesce(func.sum(Job.duration_sec), 0.0))
        .where(Job.user_id.in_(ids), Job.created_at >= month_start(), Job.status != "failed").group_by(Job.user_id)
    ).all())
    counts = dict(db.execute(select(Job.user_id, func.count()).where(Job.user_id.in_(ids)).group_by(Job.user_id)).all())
    active = dict(db.execute(
        select(ActivityEvent.user_id, func.max(ActivityEvent.created_at))
        .where(ActivityEvent.user_id.in_(ids), ActivityEvent.type.in_(USER_ACTIONS)).group_by(ActivityEvent.user_id)
    ).all())
    rows = []
    for u in users:
        sub = subs.get(u.id)
        plan = sub.plan if sub else free
        rows.append(AdminUserRow(
            id=u.id, email=u.email, name=u.name, role=u.role, status=u.status, plan=PlanOut.model_validate(plan),
            plan_expires_at=sub.expires_at if sub else None, minutes_used=round(float(used.get(u.id, 0)) / 60, 1),
            jobs_count=int(counts.get(u.id, 0)), last_active_at=active.get(u.id) or u.last_login_at, created_at=u.created_at,
        ))
    return rows


# ------------------------------------------------------------------ stats


@router.get("/stats", response_model=AdminStats)
def stats(db: Session = Depends(get_db)):
    expire_due_subscriptions(db)
    now = utcnow()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    since_30 = today - timedelta(days=29)

    def active_users(days: int) -> int:
        return db.scalar(
            select(func.count(func.distinct(ActivityEvent.user_id)))
            .where(ActivityEvent.type.in_(USER_ACTIONS), ActivityEvent.created_at >= now - timedelta(days=days))
        ) or 0

    per_day = {str(d): c for d, c in db.execute(
        select(func.date(Job.created_at), func.count()).where(Job.created_at >= since_30).group_by(func.date(Job.created_at))
    ).all()}
    jobs_per_day = [
        DayCount(date=(since_30 + timedelta(days=i)).date().isoformat(),
                 count=per_day.get((since_30 + timedelta(days=i)).date().isoformat(), 0))
        for i in range(30)
    ]
    done_30 = db.scalar(select(func.count()).where(Job.status == "done", Job.created_at >= since_30)) or 0
    failed_30 = db.scalar(select(func.count()).where(Job.status == "failed", Job.created_at >= since_30)) or 0
    secs_all = db.scalar(select(func.coalesce(func.sum(Job.duration_sec), 0.0)).where(Job.status == "done")) or 0
    secs_month = db.scalar(
        select(func.coalesce(func.sum(Job.duration_sec), 0.0)).where(Job.status == "done", Job.created_at >= month_start(now))
    ) or 0
    per_plan = db.execute(
        select(Plan.code, Plan.name, func.count(func.distinct(Subscription.user_id)))
        .join(Subscription, Subscription.plan_id == Plan.id).where(Subscription.status == "active")
        .group_by(Plan.id, Plan.code, Plan.name).order_by(Plan.id)
    ).all()
    expiring = db.scalars(
        select(Subscription).where(
            Subscription.status == "active", Subscription.expires_at.is_not(None),
            Subscription.expires_at > now, Subscription.expires_at <= now + timedelta(days=7),
        ).order_by(Subscription.expires_at).limit(10)
    ).unique().all()
    recent = db.scalars(select(ActivityEvent).order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc()).limit(8)).unique().all()
    return AdminStats(
        total_users=db.scalar(select(func.count()).select_from(User)) or 0,
        active_users_7d=active_users(7), active_users_30d=active_users(30),
        jobs_today=db.scalar(select(func.count()).where(Job.created_at >= today)) or 0,
        jobs_total_30d=sum(d.count for d in jobs_per_day), jobs_per_day=jobs_per_day,
        failed_jobs=db.scalar(select(func.count()).where(Job.status == "failed")) or 0,
        failure_rate=round(failed_30 / (done_30 + failed_30) * 100, 1) if (done_30 + failed_30) else 0.0,
        audio_minutes_processed=round(float(secs_all) / 60, 1), audio_minutes_this_month=round(float(secs_month) / 60, 1),
        users_per_plan=[PlanCount(plan=c, name=n, count=k) for c, n, k in per_plan],
        recent_activity=[activity_out(e) for e in recent],
        expiring_subscriptions=[sub_out(s) for s in expiring],
    )


@router.get("/activity", response_model=Page[ActivityOut])
def all_activity(
    type: str | None = None, page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)
):
    q = select(ActivityEvent).order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc())
    if type:
        q = q.where(ActivityEvent.type == type)
    items, meta = _page(db, q, page, size, unique=True)
    return {"items": [activity_out(e) for e in items], **meta}


# ------------------------------------------------------------------ users


@router.get("/users", response_model=Page[AdminUserRow])
def list_users(
    q: str | None = None, plan: str | None = None, status: str | None = None,
    page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db),
):
    expire_due_subscriptions(db)
    query = select(User).order_by(User.created_at.desc())
    if q:
        query = query.where(or_(_contains(User.email, q), _contains(User.name, q)))
    if status:
        query = query.where(User.status == status)
    if plan:
        query = query.where(User.id.in_(
            select(Subscription.user_id).join(Plan, Plan.id == Subscription.plan_id)
            .where(Subscription.status == "active", Plan.code == plan)
        ))
    users, meta = _page(db, query, page, size)
    return {"items": _user_rows(db, users), **meta}


@router.post("/users", response_model=AdminUserRow, status_code=201)
def add_user(body: AdminUserCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    plan = get_plan(db, body.plan)
    if plan is None:
        raise AppError(404, "plan_not_found", f"Plan '{body.plan}' does not exist.")
    user = create_user(db, body.email, body.password, body.name, role=body.role)
    if plan.code != "free":
        assign_plan(db, user, plan, None, admin)
    return _user_rows(db, [user])[0]


@router.get("/users/{user_id}", response_model=AdminUserDetail)
def user_detail(user_id: uuid.UUID, db: Session = Depends(get_db)):
    expire_due_subscriptions(db, user_id)
    user = _get_user(db, user_id)
    row = _user_rows(db, [user])[0]
    subs = db.scalars(
        select(Subscription).where(Subscription.user_id == user.id).order_by(Subscription.started_at.desc(), Subscription.id.desc())
    ).unique().all()
    jobs = db.scalars(select(Job).where(Job.user_id == user.id).order_by(Job.created_at.desc()).limit(10)).unique().all()
    return AdminUserDetail(**row.model_dump(), last_login_at=user.last_login_at,
                           subscriptions=[sub_out(s) for s in subs], recent_jobs=[job_out(j) for j in jobs])


@router.get("/users/{user_id}/activity", response_model=Page[ActivityOut])
def user_activity(
    user_id: uuid.UUID, type: str | None = None, page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    _get_user(db, user_id)
    q = select(ActivityEvent).where(ActivityEvent.user_id == user_id).order_by(
        ActivityEvent.created_at.desc(), ActivityEvent.id.desc())
    if type:
        q = q.where(ActivityEvent.type == type)
    items, meta = _page(db, q, page, size, unique=True)
    return {"items": [activity_out(e) for e in items], **meta}


@router.patch("/users/{user_id}", response_model=AdminUserRow)
def patch_user(user_id: uuid.UUID, body: AdminUserPatch, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    if user.id == admin.id and (body.status == "blocked" or (body.role and body.role != "admin")):
        raise AppError(400, "cannot_modify_self", "You cannot block or demote your own account.")
    who = {"admin_id": str(admin.id), "admin_email": admin.email}
    if body.status and body.status != user.status:
        log_event(db, user.id, "user_blocked" if body.status == "blocked" else "user_unblocked", **who)
        user.status = body.status
    if body.role and body.role != user.role:
        log_event(db, user.id, "role_changed", from_role=user.role, to_role=body.role, **who)
        user.role = body.role
    db.commit()
    return _user_rows(db, [user])[0]


@router.post("/users/{user_id}/subscription", response_model=SubscriptionOut, status_code=201)
def assign_subscription(
    user_id: uuid.UUID, body: AssignSubscriptionIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    user = _get_user(db, user_id)
    plan = get_plan(db, body.plan)
    if plan is None:
        raise AppError(404, "plan_not_found", f"Plan '{body.plan}' does not exist.")
    if body.expires_at is not None and body.expires_at <= utcnow():
        raise AppError(422, "invalid_expiry", "The expiry date must be in the future.")
    sub = assign_plan(db, user, plan, body.expires_at, admin, body.note)
    return sub_out(sub)


# ------------------------------------------------------------------ subscriptions, jobs, plans


@router.get("/plans", response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db)):
    return db.scalars(select(Plan).order_by(Plan.id)).all()


@router.get("/subscriptions", response_model=Page[SubscriptionOut])
def list_subscriptions(
    plan: str | None = None, status: str | None = None, expiring_within_days: int | None = Query(None, ge=1, le=365),
    q: str | None = None, page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db),
):
    expire_due_subscriptions(db)
    query = select(Subscription).join(User, User.id == Subscription.user_id).order_by(Subscription.started_at.desc(), Subscription.id.desc())
    if plan:
        query = query.join(Plan, Plan.id == Subscription.plan_id).where(Plan.code == plan)
    if status:
        query = query.where(Subscription.status == status)
    if expiring_within_days:
        now = utcnow()
        query = query.where(
            Subscription.status == "active", Subscription.expires_at.is_not(None),
            Subscription.expires_at > now, Subscription.expires_at <= now + timedelta(days=expiring_within_days),
        ).order_by(None).order_by(Subscription.expires_at)
    if q:
        query = query.where(or_(_contains(User.email, q), _contains(User.name, q)))
    items, meta = _page(db, query, page, size, unique=True)
    return {"items": [sub_out(s) for s in items], **meta}


@router.get("/jobs", response_model=Page[AdminJobOut])
def list_all_jobs(
    status: str | None = None, user: str | None = Query(None, description="user id, or part of the email / name"),
    q: str | None = Query(None, description="title or user"), lang: str | None = None,
    page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db),
):
    query = select(Job).join(User, User.id == Job.user_id).order_by(Job.created_at.desc())
    if status:
        query = query.where(Job.status == status)
    if lang:
        query = query.where(Job.lang == lang)
    if user:
        try:
            query = query.where(Job.user_id == uuid.UUID(user))
        except ValueError:
            query = query.where(or_(_contains(User.email, user), _contains(User.name, user)))
    if q:
        query = query.where(or_(_contains(Job.title, q), _contains(User.email, q), _contains(User.name, q)))
    items, meta = _page(db, query, page, size, unique=True)
    return {"items": [job_out(j) for j in items], **meta}
