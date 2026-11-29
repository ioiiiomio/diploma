"""Server-side audio probing (duration) before a job is queued."""
import subprocess


def probe_duration(path: str) -> float | None:
    """Duration in seconds via mutagen, falling back to ffprobe. None if the file is not readable audio."""
    try:
        import mutagen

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
        value = float(out.stdout.strip())
        return value if value > 0 else None
    except Exception:
        return None
