"""Pipeline selector. The worker calls `get_pipeline()` and never imports an implementation directly.

PIPELINE_IMPL=mock (default) -> pipeline.mock_pipeline.run_pipeline
PIPELINE_IMPL=real           -> pipeline.real.run_pipeline (added later by Zhaniya)
"""
import os

from .interface import Lang, Mode, Pipeline, PipelineError, PipelineResult, Segment, Stage, Summaries


def get_pipeline() -> Pipeline:
    impl = os.getenv("PIPELINE_IMPL", "mock").strip().lower()
    if impl == "mock":
        from .mock_pipeline import run_pipeline
    elif impl == "real":
        from .real import run_pipeline  # type: ignore[no-redef]
    else:
        raise ValueError(f"PIPELINE_IMPL must be 'mock' or 'real', got {impl!r}")
    return run_pipeline


__all__ = [
    "get_pipeline", "Pipeline", "PipelineError", "PipelineResult",
    "Segment", "Summaries", "Lang", "Mode", "Stage",
]
