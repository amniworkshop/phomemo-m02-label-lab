"""Launching: run the Flask app locally, open it in an app window, quit when it closes."""
from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

from werkzeug.serving import make_server

from .app import create_app
from .paths import default_data_dir

APP_NAME = "Label Lab"
DEFAULT_PORT = 47823


def find_browser() -> str | None:
    """A Chromium-based browser that supports --app windows, if one is installed."""
    if sys.platform == "win32":
        cands = [
            shutil.which("msedge"),
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            shutil.which("chrome"),
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
        ]
    elif sys.platform == "darwin":
        cands = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ]
    else:
        cands = [shutil.which(n) for n in ("google-chrome", "google-chrome-stable", "chromium",
                                           "chromium-browser", "microsoft-edge", "brave-browser")]
    return next((c for c in cands if c and os.path.exists(c)), None)


def open_window(url: str) -> None:
    exe = find_browser()
    if exe:
        profile = default_data_dir() / "window-profile"
        subprocess.Popen([exe, f"--app={url}", f"--user-data-dir={profile}",
                          "--window-size=1500,920", "--no-first-run",
                          "--no-default-browser-check", "--disable-features=Translate"])
    else:
        webbrowser.open(url)


def already_running(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/hello", timeout=1) as r:
            return json.load(r).get("app") == "labellab"
    except Exception:  # noqa: BLE001 - nothing there, or something else is
        return False


def run(port: int = DEFAULT_PORT, window: bool = True, idle_exit: bool = True) -> None:
    url = f"http://127.0.0.1:{port}/"
    if already_running(port):
        print(f"{APP_NAME} is already running - opening a window.")
        if window:
            open_window(url)
        return

    if not os.environ.get("LABELLAB_DEBUG"):
        logging.getLogger("werkzeug").setLevel(logging.ERROR)  # no per-request log lines
    app = create_app()
    server = make_server("127.0.0.1", port, app, threaded=True)
    print(f"{APP_NAME} running at {url}  (Ctrl+C to quit)")

    if idle_exit:
        hb = app.extensions["labellab.heartbeat"]

        def watchdog():
            # Quit once the window has been closed (no heartbeat for a while).
            while True:
                time.sleep(3)
                now = time.time()
                closed = hb["bye_at"] and now - hb["bye_at"] > 6
                # Hidden windows get their timers throttled to ~1/min, so be generous.
                silent = hb["last_ping"] and now - hb["last_ping"] > 200
                if closed or silent:
                    print("Window closed - bye!")
                    server.shutdown()
                    return

        threading.Thread(target=watchdog, daemon=True).start()

    if window:
        threading.Timer(0.3, open_window, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
