"""Contract between the SummyAI backend and the ML pipeline.

The backend only ever imports from this module and calls `run_pipeline`.
Both the mock (`mock_pipeline.py`) and the real implementation
(`real/`, added later) must follow this exact signature and result shape.
"""
from __future__ import annotations

from typing import Callable, Literal, Optional, Protocol

from pydantic import BaseModel, Field

Stage = Literal["transcribing", "scoring", "summarizing"]
Mode = Literal["filtered", "baseline", "both"]
Lang = Literal["en", "ru", "kk"]

ProgressCallback = Callable[[Stage, float], None]  # fraction 0.0-1.0 within the stage


class Segment(BaseModel):
    idx: int
    speaker: str
    start: float = Field(description="seconds")
    end: float = Field(description="seconds")
    text: str
    score: Optional[int] = Field(default=None, ge=0, le=4, description="importance 0-4; null in baseline mode")
    kept: bool = Field(description="score >= threshold (always true in baseline mode)")


class Summaries(BaseModel):
    filtered: Optional[str] = None  # present for mode = filtered | both
    baseline: Optional[str] = None  # present for mode = baseline | both


class PipelineResult(BaseModel):
    language: Lang
    duration_sec: float
    segments: list[Segment]
    summaries: Summaries
    timings_sec: dict[str, float]  # transcribing, scoring, summarizing_filtered, summarizing_baseline


class PipelineError(Exception):
    """Raised by any pipeline implementation; the worker marks the job as failed."""

    def __init__(self, stage: Stage | str, message: str):
        self.stage = stage
        self.message = message
        super().__init__(f"[{stage}] {message}")


class Pipeline(Protocol):
    def __call__(
        self,
        audio_path: str,
        lang: Lang,
        mode: Mode,
        threshold: int = 2,
        on_progress: Optional[ProgressCallback] = None,
    ) -> PipelineResult: ...
