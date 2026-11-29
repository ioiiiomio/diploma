"""Mock ML pipeline for SummyAI.

Same signature and result shape as the real pipeline (see interface.py), with no
ML dependencies and no GPU. Use it to build and demo the frontend/backend before
the real WhisperX -> importance model -> summarizer pipeline is plugged in.

Behaviour
- Reads the real audio duration (mutagen, falling back to ffprobe).
- Creates one fake segment every ~6-10 s, alternating 2 speakers.
- Scores 0-4 are pseudo-random but deterministic: the same file always gives
  the same transcript and scores (seeded by the file's SHA-256).
- Segment text comes from per-language phrase pools (EN / RU / KK) that match the
  score, so a "4" reads like a core point and a "0" like filler.
- Summaries: "filtered" is built from the highest-scored kept segments,
  "baseline" from the first segments of the whole transcript, so the two differ.
- Sleeps a little per stage and reports progress, so the UI's progress view works.
  The baseline summary takes longer than the filtered one (more input).

Env vars
- MOCK_STAGE_SECONDS  base sleep per stage, default 3 (set 0 in tests)
- MOCK_FAIL_STAGE     transcribing | scoring | summarizing -> raise PipelineError there
- MOCK_SEED           extra seed, to get a different "transcript" for the same file

CLI
    python -m pipeline.mock_pipeline path/to/audio.mp3 --lang ru --mode both
"""
from __future__ import annotations

import hashlib
import json
import os
import random
import subprocess
import time
from typing import Optional

from .interface import (
    Lang,
    Mode,
    PipelineError,
    PipelineResult,
    ProgressCallback,
    Segment,
    Stage,
    Summaries,
)

# Score distribution for fake segments: lots of filler/support, few core points.
SCORE_WEIGHTS = {0: 0.22, 1: 0.30, 2: 0.25, 3: 0.15, 4: 0.08}

PHRASES: dict[str, dict[int, list[str]]] = {
    "en": {
        0: ["Uh-huh.", "Yeah, right.", "Okay, okay.", "Mm, I see.", "So, um, yeah.", "Right, sure."],
        1: [
            "By the way, I read about this last year.",
            "That's an interesting example, actually.",
            "I remember a similar case from my previous job.",
            "Let me just check my notes for a second.",
        ],
        2: [
            "We currently have three main directions in the project.",
            "Collecting the data took us about two months.",
            "Most of the users come from the mobile app.",
            "The team tested the prototype with twenty people.",
        ],
        3: [
            "The most important result is that response time dropped by half.",
            "We will roll out the new model starting next month.",
            "The main risk is that the budget may not cover the second phase.",
            "Users said the summaries saved them a lot of time.",
        ],
        4: [
            "The key decision is to launch the product in three languages.",
            "In short, filtering keeps summary quality and saves processing time.",
            "We agreed that the pilot must finish before the end of the quarter.",
        ],
    },
    "ru": {
        0: ["Угу.", "Да, да.", "Ну вот.", "Понятно.", "Так, ну...", "Ага, хорошо."],
        1: [
            "Кстати, я читал об этом в прошлом году.",
            "Это, на самом деле, интересный пример.",
            "Помню похожий случай на прошлой работе.",
            "Сейчас, секунду, посмотрю в заметки.",
        ],
        2: [
            "Сейчас у нас в проекте три основных направления.",
            "Сбор данных занял примерно два месяца.",
            "Большинство пользователей приходят из мобильного приложения.",
            "Команда протестировала прототип на двадцати людях.",
        ],
        3: [
            "Самый важный результат: время ответа сократилось вдвое.",
            "Со следующего месяца мы запускаем новую модель.",
            "Главный риск в том, что бюджета не хватит на второй этап.",
            "Пользователи сказали, что сводки экономят им много времени.",
        ],
        4: [
            "Ключевое решение: запускаем продукт на трёх языках.",
            "Коротко: фильтрация сохраняет качество сводки и экономит время обработки.",
            "Мы договорились, что пилот должен закончиться до конца квартала.",
        ],
    },
    "kk": {
        0: ["Иә, иә.", "Мм, түсінікті.", "Жақсы.", "Ал енді...", "Солай ғой.", "Иә, дұрыс."],
        1: [
            "Айтпақшы, мен бұл туралы өткен жылы оқығанмын.",
            "Бұл шынымен қызықты мысал.",
            "Бұрынғы жұмысымда осыған ұқсас жағдай болған.",
            "Бір секунд, жазбаларыма қарайын.",
        ],
        2: [
            "Қазір жобада үш негізгі бағыт бар.",
            "Деректерді жинау шамамен екі ай уақыт алды.",
            "Пайдаланушылардың көбі мобильді қосымшадан келеді.",
            "Команда прототипті жиырма адаммен сынады.",
        ],
        3: [
            "Ең маңызды нәтиже: жауап беру уақыты екі есе қысқарды.",
            "Келесі айдан бастап жаңа модельді іске қосамыз.",
            "Басты тәуекел: бюджет екінші кезеңге жетпеуі мүмкін.",
            "Пайдаланушылар қорытындылар көп уақыт үнемдейтінін айтты.",
        ],
        4: [
            "Негізгі шешім: өнімді үш тілде іске қосамыз.",
            "Қысқаша айтқанда, сүзгілеу қорытынды сапасын сақтап, уақытты үнемдейді.",
            "Пилот тоқсан соңына дейін аяқталуы керек деп келістік.",
        ],
    },
}

SUMMARY_PREFIX = {
    "en": "[MOCK SUMMARY] ",
    "ru": "[ТЕСТОВАЯ СВОДКА] ",
    "kk": "[ТЕСТІЛІК ҚОРЫТЫНДЫ] ",
}


# ---------------------------------------------------------------- helpers


def _audio_duration(path: str) -> float:
    """Duration in seconds via mutagen, falling back to ffprobe."""
    try:
        import mutagen  # type: ignore

        f = mutagen.File(path)
        if f is not None and f.info is not None and getattr(f.info, "length", 0) > 0:
            return float(f.info.length)
    except Exception:
        pass
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", path],
            capture_output=True, text=True, timeout=30, check=True,
        )
        return float(out.stdout.strip())
    except Exception as exc:  # unreadable / not audio
        raise PipelineError("transcribing", f"cannot read audio duration: {exc}") from exc


def _file_seed(path: str) -> int:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    h.update(os.getenv("MOCK_SEED", "").encode())
    return int(h.hexdigest()[:16], 16)


def _maybe_fail(stage: Stage) -> None:
    if os.getenv("MOCK_FAIL_STAGE", "").strip().lower() == stage:
        raise PipelineError(stage, f"simulated failure (MOCK_FAIL_STAGE={stage})")


def _run_stage(stage: Stage, seconds: float, on_progress: Optional[ProgressCallback], steps: int = 10) -> float:
    """Sleep `seconds` in `steps` chunks, reporting progress. Returns elapsed time."""
    t0 = time.perf_counter()
    _maybe_fail(stage)
    if on_progress:
        on_progress(stage, 0.0)
    for i in range(1, steps + 1):
        if seconds > 0:
            time.sleep(seconds / steps)
        if on_progress:
            on_progress(stage, i / steps)
    return round(time.perf_counter() - t0, 3)


def _make_segments(duration: float, lang: Lang, rng: random.Random) -> list[tuple[float, float, str, int, str]]:
    scores, weights = zip(*SCORE_WEIGHTS.items())
    pools = PHRASES[lang]
    out, t, speaker = [], 0.0, 0
    while t < duration - 0.5:
        length = min(rng.uniform(6.0, 10.0), duration - t)
        score = rng.choices(scores, weights)[0]
        if rng.random() < 0.35:  # speaker change
            speaker = 1 - speaker
        out.append((round(t, 2), round(t + length, 2), f"SPEAKER_{speaker:02d}", score, rng.choice(pools[score])))
        t += length
    return out


def _summary(texts: list[str], lang: Lang) -> str:
    seen, unique = set(), []
    for t in texts:
        if t not in seen:
            seen.add(t)
            unique.append(t)
    return SUMMARY_PREFIX[lang] + " ".join(unique)


# ---------------------------------------------------------------- entry point


def run_pipeline(
    audio_path: str,
    lang: Lang,
    mode: Mode,
    threshold: int = 2,
    on_progress: Optional[ProgressCallback] = None,
) -> PipelineResult:
    if lang not in PHRASES:
        raise PipelineError("transcribing", f"unsupported language: {lang}")
    if mode not in ("filtered", "baseline", "both"):
        raise PipelineError("transcribing", f"unsupported mode: {mode}")
    if not 0 <= threshold <= 4:
        raise PipelineError("scoring", f"threshold must be 0-4, got {threshold}")
    if not os.path.isfile(audio_path):
        raise PipelineError("transcribing", f"file not found: {audio_path}")

    base = float(os.getenv("MOCK_STAGE_SECONDS", "3"))
    duration = _audio_duration(audio_path)
    rng = random.Random(_file_seed(audio_path))
    timings: dict[str, float] = {}

    # 1. "Transcription + diarization"
    timings["transcribing"] = _run_stage("transcribing", base * 2, on_progress)
    raw = _make_segments(duration, lang, rng)

    # 2. "Importance scoring" (skipped in baseline-only mode)
    use_scores = mode in ("filtered", "both")
    if use_scores:
        timings["scoring"] = _run_stage("scoring", base * 0.5, on_progress)

    segments = [
        Segment(
            idx=i, speaker=spk, start=start, end=end, text=text,
            score=score if use_scores else None,
            kept=(score >= threshold) if use_scores else True,
        )
        for i, (start, end, spk, score, text) in enumerate(raw)
    ]

    # 3. "Summarization" — time scales with how many segments go in
    summaries = Summaries()
    kept = [s for s in segments if s.kept]
    n_total = max(len(segments), 1)
    if mode in ("filtered", "both"):
        share = len(kept) / n_total
        timings["summarizing_filtered"] = _run_stage("summarizing", base * (0.3 + share), on_progress)
        top = sorted(kept, key=lambda s: (-(s.score or 0), s.idx))[:6]
        summaries.filtered = _summary([s.text for s in sorted(top, key=lambda s: s.idx)], lang)
    if mode in ("baseline", "both"):
        timings["summarizing_baseline"] = _run_stage("summarizing", base * 1.3, on_progress)
        summaries.baseline = _summary([s.text for s in segments[:6]], lang)

    return PipelineResult(
        language=lang,
        duration_sec=round(duration, 2),
        segments=segments,
        summaries=summaries,
        timings_sec=timings,
    )


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Run the SummyAI mock pipeline on an audio file")
    ap.add_argument("audio")
    ap.add_argument("--lang", default="en", choices=["en", "ru", "kk"])
    ap.add_argument("--mode", default="both", choices=["filtered", "baseline", "both"])
    ap.add_argument("--threshold", type=int, default=2)
    args = ap.parse_args()

    res = run_pipeline(
        args.audio, args.lang, args.mode, args.threshold,
        on_progress=lambda st, p: print(f"  {st:<12} {p:4.0%}", flush=True) if p in (0.0, 1.0) else None,
    )
    print(json.dumps(res.model_dump(), ensure_ascii=False, indent=2))
