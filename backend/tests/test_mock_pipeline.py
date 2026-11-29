import math
import struct
import wave

import pytest

from pipeline import PipelineError, get_pipeline


@pytest.fixture(autouse=True)
def fast_mock(monkeypatch):
    monkeypatch.setenv("MOCK_STAGE_SECONDS", "0")
    monkeypatch.setenv("PIPELINE_IMPL", "mock")
    monkeypatch.delenv("MOCK_FAIL_STAGE", raising=False)


@pytest.fixture
def audio(tmp_path):
    """A 90-second 16 kHz mono sine-wave WAV."""
    path = tmp_path / "sample.wav"
    rate, seconds = 16000, 90
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        frames = b"".join(
            struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * i / rate)))
            for i in range(rate * seconds)
        )
        w.writeframes(frames)
    return str(path)


def test_both_mode_returns_full_result(audio):
    stages = []
    res = get_pipeline()(audio, "ru", "both", threshold=2, on_progress=lambda s, p: stages.append(s))
    assert res.duration_sec == pytest.approx(90, abs=0.5)
    assert len(res.segments) >= 9
    assert res.segments[-1].end <= res.duration_sec + 0.01
    assert all(s.score is not None and s.kept == (s.score >= 2) for s in res.segments)
    assert res.summaries.filtered and res.summaries.baseline
    assert {"transcribing", "scoring", "summarizing_filtered", "summarizing_baseline"} <= res.timings_sec.keys()
    assert {"transcribing", "scoring", "summarizing"} <= set(stages)


def test_deterministic_for_same_file(audio):
    run = get_pipeline()
    a, b = run(audio, "en", "filtered"), run(audio, "en", "filtered")
    assert [s.score for s in a.segments] == [s.score for s in b.segments]
    assert a.summaries.filtered == b.summaries.filtered


def test_baseline_mode_has_no_scores(audio):
    res = get_pipeline()(audio, "kk", "baseline")
    assert all(s.score is None and s.kept for s in res.segments)
    assert res.summaries.filtered is None and res.summaries.baseline
    assert "scoring" not in res.timings_sec


def test_threshold_changes_kept(audio):
    run = get_pipeline()
    low, high = run(audio, "en", "filtered", threshold=0), run(audio, "en", "filtered", threshold=4)
    assert all(s.kept for s in low.segments)
    assert sum(s.kept for s in high.segments) < len(high.segments)


def test_simulated_failure(audio, monkeypatch):
    monkeypatch.setenv("MOCK_FAIL_STAGE", "scoring")
    with pytest.raises(PipelineError) as exc:
        get_pipeline()(audio, "en", "both")
    assert exc.value.stage == "scoring"


def test_result_serializes_to_contract_json(audio):
    data = get_pipeline()(audio, "en", "both").model_dump()
    assert set(data) == {"language", "duration_sec", "segments", "summaries", "timings_sec"}
    assert set(data["segments"][0]) == {"idx", "speaker", "start", "end", "text", "score", "kept"}
