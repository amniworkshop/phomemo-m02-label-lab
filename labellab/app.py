"""Flask application factory: serves the editor UI and mounts the API."""
from __future__ import annotations

from urllib.parse import urlparse

from flask import Flask, jsonify, request, send_from_directory

from . import printer
from .api import bp as api_bp
from .paths import default_data_dir, default_designs_dir, resource_dir


def create_app(config: dict | None = None) -> Flask:
    web = resource_dir()
    app = Flask(__name__, static_folder=str(web), static_url_path="")
    app.config.update(
        DATA_DIR=str(default_data_dir()),
        DESIGNS_DIR=str(default_designs_dir()),
        SEND=printer.send,  # swapped out in tests
        MAX_CONTENT_LENGTH=32 * 1024 * 1024,
        JSON_SORT_KEYS=False,
    )
    app.config.update(config or {})
    app.extensions["labellab.heartbeat"] = {"last_ping": 0.0, "bye_at": 0.0}

    @app.before_request
    def same_origin_only():
        # The API listens on localhost; refuse requests made by *other* web pages
        # the user has open (they'd carry a foreign Origin header).
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("Origin")
            if origin and urlparse(origin).netloc != request.host:
                return jsonify(ok=False, error="forbidden"), 403
        return None

    @app.after_request
    def no_cache(resp):
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.get("/")
    def index():
        return send_from_directory(web, "index.html")

    app.register_blueprint(api_bp)
    return app
