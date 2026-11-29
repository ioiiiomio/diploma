"""Export of summary + transcript as TXT, Markdown, JSON or DOCX. Filtered-out segments are marked."""
import io
import re
import unicodedata
from urllib.parse import quote

from api.schemas import ResultOut

CONTENT_TYPES = {
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
    "json": "application/json",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

LABELS = {
    "en": {"summary": "Summary", "filtered": "Summary (important segments only)", "baseline": "Baseline summary (full transcript)",
           "transcript": "Transcript", "language": "Language", "duration": "Duration", "mode": "Mode",
           "threshold": "Importance threshold", "dropped": "filtered out", "score": "score",
           "modes": {"filtered": "Filtered", "baseline": "Baseline", "both": "Compare both"}},
    "ru": {"summary": "Сводка", "filtered": "Сводка (только важные сегменты)", "baseline": "Базовая сводка (весь текст)",
           "transcript": "Транскрипт", "language": "Язык", "duration": "Длительность", "mode": "Режим",
           "threshold": "Порог важности", "dropped": "отфильтровано", "score": "оценка",
           "modes": {"filtered": "С фильтрацией", "baseline": "Базовый", "both": "Сравнение"}},
    "kk": {"summary": "Қорытынды", "filtered": "Қорытынды (тек маңызды сегменттер)", "baseline": "Базалық қорытынды (толық мәтін)",
           "transcript": "Транскрипт", "language": "Тіл", "duration": "Ұзақтығы", "mode": "Режим",
           "threshold": "Маңыздылық шегі", "dropped": "сүзілген", "score": "баға",
           "modes": {"filtered": "Сүзгімен", "baseline": "Базалық", "both": "Салыстыру"}},
}


def fmt_ts(sec: float) -> str:
    sec = int(sec)
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    return f"{h:d}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def safe_filename(title: str, fmt: str) -> str:
    base = unicodedata.normalize("NFKC", title).strip()
    base = re.sub(r"[^\w\-. ]+", "", base, flags=re.UNICODE).strip().replace(" ", "_")[:80] or "summyai"
    return f"{base}.{fmt}"


def content_disposition(filename: str) -> str:
    ascii_name = filename.encode("ascii", "ignore").decode() or "export"
    ascii_name = re.sub(r'[^A-Za-z0-9._-]+', "_", ascii_name)
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"


def _summaries(res: ResultOut, L: dict) -> list[tuple[str, str]]:
    out = []
    if res.summaries.filtered is not None:
        out.append((L["filtered"] if res.mode == "both" else L["summary"], res.summaries.filtered))
    if res.summaries.baseline is not None:
        out.append((L["baseline"] if res.mode == "both" else L["summary"], res.summaries.baseline))
    return out


def _meta_line(res: ResultOut, L: dict) -> list[tuple[str, str]]:
    rows = [(L["language"], res.language.upper()), (L["duration"], fmt_ts(res.duration_sec)), (L["mode"], L["modes"][res.mode])]
    if res.mode != "baseline":
        rows.append((L["threshold"], f">= {res.threshold}"))
    return rows


def _seg_tag(seg, L: dict) -> str:
    if seg.score is None:
        return ""
    return f"{L['score']} {seg.score}" + ("" if seg.kept else f" · {L['dropped']}")


def render_txt(res: ResultOut) -> str:
    L = LABELS[res.language]
    lines = [res.title, "=" * len(res.title), ""]
    lines += [f"{k}: {v}" for k, v in _meta_line(res, L)]
    for heading, text in _summaries(res, L):
        lines += ["", heading.upper(), "-" * len(heading), text]
    lines += ["", L["transcript"].upper(), "-" * len(L["transcript"])]
    for s in res.segments:
        tag = _seg_tag(s, L)
        mark = "  " if s.kept else "~ "  # "~" = filtered out
        lines.append(f"{mark}[{fmt_ts(s.start)}] {s.speaker}{f' ({tag})' if tag else ''}: {s.text}")
    return "\n".join(lines) + "\n"


def render_md(res: ResultOut) -> str:
    L = LABELS[res.language]
    lines = [f"# {res.title}", ""]
    lines += [f"- **{k}:** {v}" for k, v in _meta_line(res, L)]
    for heading, text in _summaries(res, L):
        lines += ["", f"## {heading}", "", text]
    lines += ["", f"## {L['transcript']}", ""]
    for s in res.segments:
        tag = _seg_tag(s, L)
        head = f"**{fmt_ts(s.start)}** `{s.speaker}`" + (f" · {tag}" if tag else "")
        body = s.text if s.kept else f"*{s.text}*"
        lines.append(f"- {head} — {body}")
    return "\n".join(lines) + "\n"


def render_json(res: ResultOut) -> str:
    return res.model_dump_json(indent=2)


def render_docx(res: ResultOut) -> bytes:
    from docx import Document
    from docx.shared import Pt, RGBColor

    L = LABELS[res.language]
    doc = Document()
    doc.add_heading(res.title, level=0)
    meta = doc.add_paragraph()
    meta.add_run("  ·  ".join(f"{k}: {v}" for k, v in _meta_line(res, L))).font.size = Pt(10)
    for heading, text in _summaries(res, L):
        doc.add_heading(heading, level=1)
        doc.add_paragraph(text)
    doc.add_heading(L["transcript"], level=1)
    for s in res.segments:
        p = doc.add_paragraph()
        tag = _seg_tag(s, L)
        head = p.add_run(f"[{fmt_ts(s.start)}] {s.speaker}" + (f" ({tag})" if tag else "") + ": ")
        head.bold = True
        body = p.add_run(s.text)
        if not s.kept:
            body.italic = True
            body.font.color.rgb = RGBColor(0x88, 0x88, 0x88)
            head.font.color.rgb = RGBColor(0x88, 0x88, 0x88)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def render(res: ResultOut, fmt: str) -> bytes:
    if fmt == "txt":
        return render_txt(res).encode()
    if fmt == "md":
        return render_md(res).encode()
    if fmt == "json":
        return render_json(res).encode()
    if fmt == "docx":
        return render_docx(res)
    raise ValueError(fmt)
