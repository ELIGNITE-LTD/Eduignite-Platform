"""Settings, all from the environment so the same code runs in the sandbox and in the studio container."""
from __future__ import annotations

import os
import shlex
from dataclasses import dataclass, field
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parent


@dataclass
class Config:
    demo_frontend_url: str = field(default_factory=lambda: os.environ.get('STUDIO_DEMO_FRONTEND_URL', 'http://demo-frontend:3000'))
    demo_api_url: str = field(default_factory=lambda: os.environ.get('STUDIO_DEMO_API_URL', 'http://demo-backend:5000'))
    # Command that puts the demo database back to its seeded state (run before each take).
    reset_cmd: list = field(default_factory=lambda: shlex.split(os.environ.get(
        'STUDIO_RESET_CMD', 'python manage.py reset_demo --fast')))
    reset_cwd: str = field(default_factory=lambda: os.environ.get('STUDIO_RESET_CWD', str(ENGINE_DIR.parent)))
    models_dir: Path = field(default_factory=lambda: Path(os.environ.get('STUDIO_MODELS_DIR', '/var/cache/studio/models')))
    repo_root: Path = field(default_factory=lambda: Path(os.environ.get('STUDIO_REPO_ROOT', str(ENGINE_DIR.parent.parent))))
    chromium_path: str = field(default_factory=lambda: os.environ.get('STUDIO_CHROMIUM_PATH', ''))
    min_free_gb: float = field(default_factory=lambda: float(os.environ.get('STUDIO_MIN_FREE_GB', '8')))
    max_minutes: int = 20
    demo_password: str = field(default_factory=lambda: os.environ.get('STUDIO_DEMO_PASSWORD', 'Demo@Studio2026'))
    fps: int = 30
    # laptop capture: CSS viewport and scale factor (1536x864 @1.5 = 2304x1296 pixels)
    laptop_viewport: tuple = (1536, 864)
    laptop_scale: float = 1.5
    phone_viewport: tuple = (390, 844)
    phone_scale: float = 2.5

    @property
    def allowed_hosts(self) -> list:
        return [self.demo_frontend_url, self.demo_api_url]

    def voice_for(self, language: str) -> str:
        return {
            'en': os.environ.get('STUDIO_VOICE_EN', 'en_US-lessac-high'),
            'fr': os.environ.get('STUDIO_VOICE_FR', 'fr_FR-siwis-medium'),
        }[language]
