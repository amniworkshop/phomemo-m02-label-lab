"""Where Label Lab keeps its files."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path


def resource_dir() -> Path:
    """The bundled web UI (works from source and from a PyInstaller build)."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / "labellab" / "web"


def default_data_dir() -> Path:
    """Settings + troubleshooting files (per-user app data folder)."""
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or Path.home())
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "LabelLab"


def default_designs_dir() -> Path:
    """Saved labels live somewhere the user can find them."""
    docs = Path.home() / "Documents"
    return (docs if docs.exists() else Path.home()) / "Label Lab"


SAFE_NAME = re.compile(r"[^\w\- .()&'!]+", re.UNICODE)


def safe_name(name: str) -> str:
    """Turn a label name into a safe file name (no path tricks)."""
    name = SAFE_NAME.sub("_", (name or "").strip())[:80].strip(" .")
    return name or "Untitled"
