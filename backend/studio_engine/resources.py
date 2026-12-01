"""Keep the studio polite: low priority, enough disk, scratch always cleaned."""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from .errors import ResourceError


def lower_priority() -> None:
    """nice 19 (and idle IO class) for this process and every child it starts."""
    try:
        os.nice(19)
    except OSError:
        pass
    try:
        subprocess.run(['ionice', '-c', '3', '-p', str(os.getpid())], check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except FileNotFoundError:
        pass


def free_gb(path) -> float:
    return shutil.disk_usage(path).free / 1024 ** 3


def require_free_disk(path, min_gb: float) -> None:
    free = free_gb(path)
    if free < min_gb:
        raise ResourceError(f'Not enough free disk space: {free:.1f} GB free, {min_gb:.1f} GB required. Job not started.')


def dir_size_mb(path) -> float:
    total = 0
    for p in Path(path).rglob('*'):
        if p.is_file():
            total += p.stat().st_size
    return total / 1024 ** 2


def wipe(path) -> None:
    shutil.rmtree(path, ignore_errors=True)
