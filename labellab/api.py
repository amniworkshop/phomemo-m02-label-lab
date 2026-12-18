"""The JSON API the web UI talks to (Flask blueprint mounted at /api)."""
from __future__ import annotations

import base64
import json
import threading
import time
from pathlib import Path

from flask import Blueprint, current_app, jsonify, request

from . import ports as portmod
from . import printer
from .paths import safe_name

bp = Blueprint("api", __name__, url_prefix="/api")

_print_lock = threading.Lock()


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ---------- helpers ----------
def _data_dir() -> Path:
    d = Path(current_app.config["DATA_DIR"])
    d.mkdir(parents=True, exist_ok=True)
    return d


def _designs_dir() -> Path:
    d = Path(current_app.config["DESIGNS_DIR"])
    d.mkdir(parents=True, exist_ok=True)
    return d


def _design_file(name: str) -> Path:
    return _designs_dir() / (safe_name(name) + ".label.json")


def _body() -> dict:
    # sendBeacon posts as text/plain, so don't insist on a JSON content type
    data = request.get_json(force=True, silent=True)
    return data if isinstance(data, dict) else {}


def _heartbeat():
    return current_app.extensions["labellab.heartbeat"]


# ---------- errors ----------
@bp.errorhandler(ApiError)
def _api_error(e: ApiError):
    return jsonify(ok=False, error=str(e)), e.status


@bp.errorhandler(printer.PrinterError)
def _printer_error(e: printer.PrinterError):
    return jsonify(ok=False, error=str(e)), 502


@bp.errorhandler(KeyError)
@bp.errorhandler(ValueError)
def _bad_request(e: Exception):
    return jsonify(ok=False, error=f"Bad request: {e}"), 400


# ---------- app lifecycle ----------
@bp.get("/hello")
def hello():
    return jsonify(app="labellab")


@bp.post("/ping")
def ping():
    hb = _heartbeat()
    hb["last_ping"] = time.time()
    hb["bye_at"] = 0.0
    return jsonify(ok=True)


@bp.post("/bye")
def bye():
    _heartbeat()["bye_at"] = time.time()
    return jsonify(ok=True)


# ---------- printer ----------
@bp.get("/ports")
def ports():
    return jsonify(ports=portmod.list_ports(), best=portmod.best_port())


@bp.get("/info")
def info():
    port = request.args.get("port") or ""
    if not port:
        raise ApiError("port is required")
    return jsonify(printer.query_info(port))


@bp.post("/print")
def print_label():
    body = _body()
    bmp = printer.Bitmap(int(body["widthBytes"]), int(body["height"]),
                         base64.b64decode(body["data"]))
    # Keep a copy of the last job (PBM = the exact packed bits) for troubleshooting.
    (_data_dir() / "last-print.pbm").write_bytes(
        f"P4\n{bmp.width_bytes * 8} {bmp.height}\n".encode() + bmp.data)
    if body.get("dryRun"):
        return jsonify(ok=True, dryRun=True)
    return _send(body.get("port"), printer.build_job(bmp, body.get("density")), bmp.height)


@bp.post("/test")
def test_print():
    body = _body()
    bmp = printer.test_pattern(int(body.get("dots", 384)))
    return _send(body.get("port"), printer.build_job(bmp), bmp.height)


def _send(port: str | None, packets: list[bytes], rows: int):
    port = port or portmod.best_port()
    if not port:
        raise ApiError("No printer port found. Pair the M02 in your Bluetooth settings, "
                       "then pick its port.", 502)
    if not _print_lock.acquire(timeout=60):
        raise ApiError("Printer is busy", 409)
    try:
        result = current_app.config["SEND"](port, packets, rows=rows)
        return jsonify(ok=True, port=port, **result)
    finally:
        _print_lock.release()


# ---------- settings ----------
@bp.get("/settings")
def get_settings():
    f = _data_dir() / "settings.json"
    return jsonify(json.loads(f.read_text("utf-8")) if f.exists() else {})


@bp.post("/settings")
def save_settings():
    (_data_dir() / "settings.json").write_text(json.dumps(_body(), indent=1), "utf-8")
    return jsonify(ok=True)


# ---------- saved designs ----------
@bp.get("/designs")
def list_designs():
    items = []
    files = sorted(_designs_dir().glob("*.label.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    for f in files:
        try:
            d = json.loads(f.read_text("utf-8"))
        except (OSError, ValueError):
            continue  # skip unreadable files
        items.append({"name": f.name[:-len(".label.json")], "modified": f.stat().st_mtime,
                      "thumb": d.get("thumb", "")})
    return jsonify(designs=items, folder=str(_designs_dir()))


@bp.get("/design")
def get_design():
    f = _design_file(request.args["name"])
    if not f.exists():
        raise ApiError("not found", 404)
    return jsonify(json.loads(f.read_text("utf-8")))


@bp.post("/design")
def save_design():
    body = _body()
    name = safe_name(body.get("name", ""))
    _design_file(name).write_text(json.dumps(body, indent=1), "utf-8")
    return jsonify(ok=True, name=name)


@bp.delete("/design")
def delete_design():
    f = _design_file(request.args.get("name", ""))
    if f.exists():
        f.unlink()
    return jsonify(ok=True)
