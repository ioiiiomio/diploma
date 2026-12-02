"""Stage 3: summarization with an instruction-tuned LLM running on the same GPU.

The filtered summary (kept segments only) and the baseline summary (all segments) go through exactly the same
procedure, so the comparison in the UI measures the effect of importance filtering and nothing else:

- the transcript is rendered as "[SPEAKER_00] text" lines;
- if it fits in SUMMARY_CHUNK_TOKENS, one LLM call writes the summary;
- otherwise map-reduce: each chunk -> notes, then the notes -> the final summary (repeated if the notes are still too long).

Decoding is greedy (no sampling), so the same input always gives the same summary.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable

from .config import RealPipelineConfig

log = logging.getLogger(__name__)

LANG_NAMES = {"en": "English", "ru": "Russian", "kk": "Kazakh"}

NOTHING_KEPT = {
    "en": "No segment reached the importance threshold, so there is nothing to summarize.",
    "ru": "Ни один фрагмент не достиг порога важности, поэтому сводку составить не из чего.",
    "kk": "Бірде-бір үзінді маңыздылық шегіне жетпеді, сондықтан қорытынды жасауға мәтін жоқ.",
}

SYSTEM = (
    "You summarize transcripts of recorded speech (lectures, meetings, interviews, podcasts). "
    "Be faithful to the transcript: do not add facts that are not in it. Transcripts come from speech "
    "recognition and may contain recognition errors; infer the intended meaning when it is obvious."
)

FINAL_PROMPT = (
    "Summarize the following transcript in {language}. Write a concise summary of the main points, "
    "decisions and conclusions as a short paragraph followed by 3-7 bullet points. "
    "Write only the summary, in {language}.\n\nTranscript:\n{text}"
)

MAP_PROMPT = (
    "This is part {i} of {n} of a long transcript. Write concise notes in {language} with the key points, "
    "facts, numbers and decisions from this part. Write only the notes.\n\nTranscript part:\n{text}"
)

REDUCE_PROMPT = (
    "Below are notes made from consecutive parts of one long transcript. Combine them into one summary in "
    "{language}: a short paragraph with the main points, decisions and conclusions, followed by 3-7 bullet "
    "points. Remove repetition. Write only the summary, in {language}.\n\nNotes:\n{text}"
)

Generate = Callable[[str], str]
CountTokens = Callable[[str], int]


def chunk_lines(lines: list[str], count_tokens: CountTokens, max_tokens: int) -> list[str]:
    """Greedy packing of whole lines into chunks of at most max_tokens (a single over-long line gets its own chunk)."""
    chunks, current, size = [], [], 0
    for line in lines:
        n = count_tokens(line) + 1
        if current and size + n > max_tokens:
            chunks.append("\n".join(current))
            current, size = [], 0
        current.append(line)
        size += n
    if current:
        chunks.append("\n".join(current))
    return chunks


def summarize_lines(lines: list[str], lang: str, generate: Generate, count_tokens: CountTokens, chunk_tokens: int,
                    progress: Callable[[float], None] | None = None) -> str:
    language = LANG_NAMES[lang]
    if not lines:
        return NOTHING_KEPT[lang]
    if progress:
        progress(0.0)
    chunks = chunk_lines(lines, count_tokens, chunk_tokens)
    if len(chunks) == 1:
        out = generate(FINAL_PROMPT.format(language=language, text=chunks[0]))
        if progress:
            progress(1.0)
        return out

    # map-reduce; the progress estimate counts the map calls plus one reduce call
    total_calls, done = len(chunks) + 1, 0
    notes = []
    for i, chunk in enumerate(chunks, 1):
        notes.append(generate(MAP_PROMPT.format(i=i, n=len(chunks), language=language, text=chunk)))
        done += 1
        if progress:
            progress(min(done / total_calls, 0.95))
    while True:
        joined = "\n\n".join(notes)
        if count_tokens(joined) <= chunk_tokens or len(notes) == 1:
            break
        # still too long: merge groups of notes and try again
        groups = chunk_lines(notes, count_tokens, chunk_tokens)
        if len(groups) == len(notes):  # every note is already a chunk on its own: merging cannot shrink it
            break
        notes =[generate(REDUCE_PROMPT.format(language=language, text=g)) for g in groups]
    out = generate(REDUCE_PROMPT.format(language=language, text=joined))
    if progress:
        progress(1.0)
    return out


_THINK = re.compile(r"<think>.*?</think>", re.DOTALL)
_cache: dict[str, tuple] = {}


def _load(cfg: RealPipelineConfig):
    key = cfg.summarizer_model
    if key not in _cache:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        log.info("loading summarizer", extra={"model": key})
        kw = {"token": cfg.hf_token or None, "cache_dir": f"{cfg.model_dir}/hf"}
        tok = AutoTokenizer.from_pretrained(key, **kw)
        dtype = torch.bfloat16 if cfg.device.startswith("cuda") else torch.float32
        model = AutoModelForCausalLM.from_pretrained(key, torch_dtype=dtype, **kw).to(cfg.device).eval()
        _cache[key] = (tok, model, torch)
    return _cache[key]


def ensure_loaded(cfg: RealPipelineConfig) -> None:
    _load(cfg)


def preload(cfg: RealPipelineConfig) -> None:
    _load(cfg)


def _llm(cfg: RealPipelineConfig) -> tuple[Generate, CountTokens]:
    tok, model, torch = _load(cfg)

    def count_tokens(text: str) -> int:
        return len(tok.encode(text, add_special_tokens=False))

    def generate(prompt: str) -> str:
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]
        # enable_thinking=False switches off Qwen3's reasoning mode; other chat templates ignore the flag
        text = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
        enc = tok(text, return_tensors="pt", add_special_tokens=False).to(cfg.device)
        with torch.inference_mode():
            out = model.generate(
                **enc, max_new_tokens=cfg.summary_max_new_tokens, do_sample=False,
                repetition_penalty=1.05, pad_token_id=tok.pad_token_id or tok.eos_token_id,
            )
        answer = tok.decode(out[0, enc["input_ids"].shape[1]:], skip_special_tokens=True)
        return _THINK.sub("", answer).strip()

    return generate, count_tokens


def summarize(lines: list[str], lang: str, cfg: RealPipelineConfig,
              progress: Callable[[float], None] | None = None) -> str:
    if not lines:
        return NOTHING_KEPT[lang]
    generate, count_tokens = _llm(cfg)
    return summarize_lines(lines, lang, generate, count_tokens, cfg.summary_chunk_tokens, progress)
