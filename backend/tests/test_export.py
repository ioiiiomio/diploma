"""Export (B8): TXT / MD / JSON / DOCX, filtered-out segments are marked."""
import io
import json
import uuid

from sqlalchemy import select

from core.db import SessionLocal
from models import ActivityEvent
from worker.tasks import run_job


def done_job(client, upload, **kw):
    job_id = upload(client, seconds=120, **kw).json()["job_id"]
    run_job(uuid.UUID(job_id))
    return job_id


def test_txt_export_marks_dropped_segments(user_client, upload):
    job_id = done_job(user_client, upload, lang="en", title="Weekly sync", threshold=3)
    r = user_client.get(f"/api/jobs/{job_id}/export?format=txt")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    assert 'filename="Weekly_sync.txt"' in r.headers["content-disposition"]
    text = r.text
    assert text.startswith("Weekly sync") and "SUMMARY" in text and "TRANSCRIPT" in text
    assert "[MOCK SUMMARY]" in text
    result = user_client.get(f"/api/jobs/{job_id}/result").json()
    dropped = [s for s in result["segments"] if not s["kept"]]
    assert dropped and text.count("filtered out") == len(dropped)
    assert text.count("\n~ [") == len(dropped)


def test_md_export_and_localised_headings(user_client, upload):
    job_id = done_job(user_client, upload, lang="ru", title="Лекция: основы ИИ")
    r = user_client.get(f"/api/jobs/{job_id}/export?format=md")
    assert r.text.startswith("# Лекция: основы ИИ") and "## Транскрипт" in r.text and "## Сводка" in r.text
    assert "filename*=UTF-8''" in r.headers["content-disposition"]


def test_json_export_is_the_result(user_client, upload):
    job_id = done_job(user_client, upload)
    r = user_client.get(f"/api/jobs/{job_id}/export?format=json")
    assert json.loads(r.text) == user_client.get(f"/api/jobs/{job_id}/result").json()


def test_docx_export(user_client, upload):
    from docx import Document

    job_id = done_job(user_client, upload, title="Doc")
    r = user_client.get(f"/api/jobs/{job_id}/export?format=docx")
    assert r.status_code == 200 and r.content[:2] == b"PK"
    doc = Document(io.BytesIO(r.content))
    assert any("MOCK SUMMARY" in p.text for p in doc.paragraphs)


def test_export_of_compare_mode_has_both_summaries(client, make_user, login, upload):
    make_user("pro@example.com", plan="pro")
    login("pro@example.com")
    job_id = done_job(client, upload, mode="both")
    text = client.get(f"/api/jobs/{job_id}/export?format=md").text
    assert "Summary (important segments only)" in text and "Baseline summary (full transcript)" in text


def test_export_validation_and_activity(user_client, upload):
    job_id = done_job(user_client, upload)
    r = user_client.get(f"/api/jobs/{job_id}/export?format=pdf")
    assert r.status_code == 422 and r.json()["code"] == "unsupported_export_format"
    user_client.get(f"/api/jobs/{job_id}/export?format=txt")
    with SessionLocal() as db:
        ev = db.scalars(select(ActivityEvent).where(ActivityEvent.type == "export")).all()
        assert len(ev) == 1 and ev[0].meta == {"format": "txt"} and ev[0].job_id == uuid.UUID(job_id)


def test_export_requires_finished_job(user_client, upload):
    job_id = upload(user_client).json()["job_id"]
    r = user_client.get(f"/api/jobs/{job_id}/export?format=txt")
    assert r.status_code == 409 and r.json()["code"] == "job_not_ready"
