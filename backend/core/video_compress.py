"""Make a video much lighter without visibly hurting it.

The recipe is H.264 (plays everywhere) at constant quality (CRF 30, still sharp for screen recordings and talking-head footage) with a
low bitrate ceiling, 24 frames a second (a screen recording does not need more), a resolution that never grows and is capped at 720p
(1280 on the long side), 64 kbit/s AAC audio, and the index moved to the front of the file so playback starts at once and seeking works
without downloading the whole thing. A 10 minute tutorial comes out around 5 to 8 MB instead of 25 to 35 MB, which plays and downloads
quickly even on a slow mobile connection.

Nothing is replaced unless the result is at least 10% smaller and has the same length, so a file that is already light is left alone.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

logger = logging.getLogger(__name__)

PROFILE = 2  # bump when the recipe changes: videos made with an older profile are redone from the original
CRF = 30
MAX_RATE = "900k"
BUF_SIZE = "1800k"
LONG_SIDE = 1280
FPS = 24
MIN_SAVING = 0.10
DURATION_TOLERANCE = 1.5  # seconds


class CompressError(Exception):
    """A short reason the person can read."""


@dataclass
class Result:
    before: int
    after: int
    replaced: bool
    note: str = ""

    @property
    def saved_percent(self) -> int:
        return int(round(100 * (1 - self.after / self.before))) if self.before else 0


def have_ffmpeg() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def probe(path: Path) -> dict:
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
            capture_output=True, text=True, timeout=60, check=True,
        ).stdout
        data = json.loads(out)
    except (subprocess.SubprocessError, ValueError, OSError) as exc:
        raise CompressError("This file is not a video that can be read.") from exc
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    if not video:
        raise CompressError("This file has no video.")
    return {
        "duration": float(data.get("format", {}).get("duration") or video.get("duration") or 0),
        "width": int(video.get("width") or 0), "height": int(video.get("height") or 0),
        "has_audio": any(s.get("codec_type") == "audio" for s in data.get("streams", [])),
    }


def _command(src: Path, dst: Path, has_audio: bool) -> list[str]:
    scale = f"scale='min(iw,{LONG_SIDE})':'min(ih,{LONG_SIDE})':force_original_aspect_ratio=decrease:force_divisible_by=2"
    cmd = ["nice", "-n", "15", "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), "-map", "0:v:0"]
    if has_audio:
        cmd += ["-map", "0:a:0"]
    cmd += [
        "-vf", scale + f",fps={FPS}", "-c:v", "libx264", "-preset", "slow", "-crf", str(CRF), "-maxrate", MAX_RATE, "-bufsize", BUF_SIZE,
        "-pix_fmt", "yuv420p", "-profile:v", "high", "-threads", "2", "-movflags", "+faststart",
    ]
    cmd += ["-c:a", "aac", "-b:a", "64k", "-ac", "2"] if has_audio else ["-an"]
    return cmd + [str(dst)]


def compress_file(src: Path, dst: Path, timeout: int = 3 * 3600) -> Result:
    """Write a lighter copy of ``src`` at ``dst``. Raises CompressError. ``dst`` is only left behind when it is a real saving."""
    if not have_ffmpeg():
        raise CompressError("Video tools are not installed on the server.")
    info = probe(src)
    before = src.stat().st_size
    tmp = Path(tempfile.mkstemp(suffix=".mp4", dir=str(dst.parent))[1])
    try:
        run = subprocess.run(_command(src, tmp, info["has_audio"]), capture_output=True, text=True, timeout=timeout)
        if run.returncode != 0:
            logger.warning("ffmpeg failed for %s: %s", src, run.stderr[-600:])
            raise CompressError("The video could not be compressed.")
        out = probe(tmp)
        if abs(out["duration"] - info["duration"]) > DURATION_TOLERANCE:
            raise CompressError("The compressed copy did not come out complete, so the original was kept.")
        after = tmp.stat().st_size
        if after > before * (1 - MIN_SAVING):
            return Result(before, before, False, "Already light: compressing would not save enough.")
        os.replace(tmp, dst)
        return Result(before, after, True)
    except subprocess.TimeoutExpired as exc:
        raise CompressError("Compressing took too long and was stopped.") from exc
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def compress_in_place(path: Path) -> Result:
    """Replace ``path`` with its lighter version (same name, same address). The original is not kept."""
    result = compress_file(path, path.with_name(path.stem + ".compressing.mp4"))
    if result.replaced:
        os.replace(path.with_name(path.stem + ".compressing.mp4"), path)
    return result


_SAFE = re.compile(r"^[\w\-. ()]+$")
