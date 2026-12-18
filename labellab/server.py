"""Tiny local HTTP server: serves the web UI and exposes the printer to it."""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import ports as portmod
from . import printer

APP_NAME = "Label Lab"
DEFAULT_PORT = 47823


def resource_dir() -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / "labellab" / "web"


def data_dir() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or Path.home())
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    root = base / "LabelLab"
    root.mkdir(parents=True, exist_ok=True)
    return root


def designs_dir() -> Path:
    docs = Path.home() / "Documents"
    d = (docs if docs.exists() else Path.home()) / "Label Lab"
    d.mkdir(parents=True, exist_ok=True)
    return d


SAFE_NAME = re.compile(r"[^\w\- .()&'!]+", re.UNICODE)


def safe_name(name: str) -> str:
    name = SAFE_NAME.sub("_", (name or "").strip())[:80].strip(" .")
    return name or "Untitled"


class State:
    last_ping = 0.0
    bye_at = 0.0  # set when the page unloads; a reload pings again quickly
    print_lock = threading.Lock()


class Handler(SimpleHTTPRequestHandler):
    server_version = "LabelLab/1.0"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(resource_dir()), **kw)

    def log_message(self, fmt, *args):  # keep the console quiet
        if os.environ.get("LABELLAB_DEBUG"):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # ---------- helpers ----------
    def _json(self, obj, status=HTTPStatus.OK):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def _q(self) -> dict:
        return {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}

    def _local_only(self) -> bool:
        # Refuse cross-site requests from other web pages the user might have open.
        origin = self.headers.get("Origin")
        host = self.headers.get("Host", "")
        if origin and urlparse(origin).netloc != host:
            self._json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
            return False
        return True

    # ---------- routes ----------
    def do_GET(self):
        path = urlparse(self.path).path
        if not path.startswith("/api/"):
            return super().do_GET()
        q = self._q()
        try:
            if path == "/api/hello":
                return self._json({"app": "labellab"})
            if path == "/api/ports":
                return self._json({"ports": portmod.list_ports(), "best": portmod.best_port()})
            if path == "/api/info":
                return self._json(printer.query_info(q["port"]))
            if path == "/api/settings":
                f = data_dir() / "settings.json"
                return self._json(json.loads(f.read_text("utf-8")) if f.exists() else {})
            if path == "/api/designs":
                items = []
                for f in sorted(designs_dir().glob("*.label.json"),
                                key=lambda p: p.stat().st_mtime, reverse=True):
                    try:
                        d = json.loads(f.read_text("utf-8"))
                        items.append({"name": f.name[:-len(".label.json")],
                                      "modified": f.stat().st_mtime,
                                      "thumb": d.get("thumb", "")})
                    except Exception:  # noqa: BLE001 - skip unreadable files
                        continue
                return self._json({"designs": items, "folder": str(designs_dir())})
            if path == "/api/design":
                f = designs_dir() / (safe_name(q["name"]) + ".label.json")
                if not f.exists():
                    return self._json({"error": "not found"}, HTTPStatus.NOT_FOUND)
                return self._json(json.loads(f.read_text("utf-8")))
        except Exception as e:  # noqa: BLE001
            return self._json({"error": str(e)}, HTTPStatus.INTERNAL_SERVER_ERROR)
        self._json({"error": "unknown endpoint"}, HTTPStatus.NOT_FOUND)

    def do_POST(self):
        path = urlparse(self.path).path
        if not self._local_only():
            return
        try:
            body = self._body()
            if path == "/api/ping":
                State.last_ping = time.time()
                State.bye_at = 0.0
                return self._json({"ok": True})
            if path == "/api/bye":
                State.bye_at = time.time()
                return self._json({"ok": True})
            if path == "/api/print":
                bmp = printer.Bitmap(int(body["widthBytes"]), int(body["height"]),
                                     base64.b64decode(body["data"]))
                # Keep a copy of the last job (PBM = the exact packed bits) for troubleshooting.
                (data_dir() / "last-print.pbm").write_bytes(
                    f"P4\n{bmp.width_bytes * 8} {bmp.height}\n".encode() + bmp.data)
                if body.get("dryRun"):
                    return self._json({"ok": True, "dryRun": True})
                return self._print(body.get("port"), printer.build_job(bmp, body.get("density")), bmp.height)
            if path == "/api/test":
                bmp = printer.test_pattern(int(body.get("dots", 384)))
                return self._print(body.get("port"), printer.build_job(bmp), bmp.height)
            if path == "/api/settings":
                (data_dir() / "settings.json").write_text(json.dumps(body, indent=1), "utf-8")
                return self._json({"ok": True})
            if path == "/api/design":
                name = safe_name(body.get("name", ""))
                f = designs_dir() / (name + ".label.json")
                f.write_text(json.dumps(body, indent=1), "utf-8")
                return self._json({"ok": True, "name": name})
        except printer.PrinterError as e:
            return self._json({"ok": False, "error": str(e)}, HTTPStatus.BAD_GATEWAY)
        except Exception as e:  # noqa: BLE001
            return self._json({"ok": False, "error": str(e)}, HTTPStatus.BAD_REQUEST)
        self._json({"error": "unknown endpoint"}, HTTPStatus.NOT_FOUND)

    def do_DELETE(self):
        if not self._local_only():
            return
        if urlparse(self.path).path == "/api/design":
            f = designs_dir() / (safe_name(self._q().get("name", "")) + ".label.json")
            if f.exists():
                f.unlink()
            return self._json({"ok": True})
        self._json({"error": "unknown endpoint"}, HTTPStatus.NOT_FOUND)

    def _print(self, port, packets, rows):
        port = port or portmod.best_port()
        if not port:
            return self._json({"ok": False, "error": "No printer port found. Pair the M02 in "
                               "Windows Bluetooth settings, then pick its COM port."},
                              HTTPStatus.BAD_GATEWAY)
        if not State.print_lock.acquire(timeout=60):
            return self._json({"ok": False, "error": "Printer is busy"}, HTTPStatus.CONFLICT)
        try:
            r = printer.send(port, packets, rows=rows)
            return self._json({"ok": True, "port": port, **r})
        finally:
            State.print_lock.release()


# ---------- launching ----------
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
        profile = data_dir() / "window-profile"
        subprocess.Popen([exe, f"--app={url}", f"--user-data-dir={profile}",
                          "--window-size=1500,920", "--no-first-run",
                          "--no-default-browser-check", "--disable-features=Translate"])
    else:
        webbrowser.open(url)


def already_running(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/hello", timeout=1) as r:
            return json.load(r).get("app") == "labellab"
    except Exception:  # noqa: BLE001
        return False


def run(port: int = DEFAULT_PORT, window: bool = True, idle_exit: bool = True) -> None:
    url = f"http://127.0.0.1:{port}/"
    if already_running(port):
        print(f"{APP_NAME} is already running - opening a window.")
        if window:
            open_window(url)
        return
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"{APP_NAME} running at {url}  (Ctrl+C to quit)")

    if idle_exit:
        def watchdog():
            # Quit once the window has been closed (no heartbeat for a while).
            while True:
                time.sleep(3)
                now = time.time()
                closed = State.bye_at and now - State.bye_at > 6
                # Hidden windows get their timers throttled to ~1/min, so be generous.
                silent = State.last_ping and now - State.last_ping > 200
                if closed or silent:
                    print("Window closed - bye!")
                    httpd.shutdown()
                    return
        threading.Thread(target=watchdog, daemon=True).start()

    if window:
        threading.Timer(0.3, open_window, args=(url,)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
