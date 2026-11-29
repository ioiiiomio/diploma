"""Activity log. Never put passwords or transcript text into `meta`."""
import uuid

from sqlalchemy.orm import Session

from models import ActivityEvent


def log_event(db: Session, user_id: uuid.UUID, type_: str, job_id: uuid.UUID | None = None, **meta) -> ActivityEvent:
    """Adds an event to the session; the caller commits together with its own change."""
    event = ActivityEvent(user_id=user_id, type=type_, job_id=job_id, meta=meta)
    db.add(event)
    return event
