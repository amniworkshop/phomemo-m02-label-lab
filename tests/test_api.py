"""API tests using Flask's test client — no printer or browser needed."""
import base64
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from labellab.app import create_app  # noqa: E402


@pytest.fixture
def sent():
    return []


@pytest.fixture
def client(tmp_path, sent):
    def fake_send(port, packets, rows=0):
        sent.append((port, packets, rows))
        return {"bytes": sum(map(len, packets)), "acked": True, "seconds": 0.1}

    app = create_app({"DATA_DIR": str(tmp_path / "data"), "DESIGNS_DIR": str(tmp_path / "designs"),
                      "SEND": fake_send, "TESTING": True})
    return app.test_client()


def test_index_and_static(client):
    assert b"Label Lab" in client.get("/").data
    assert client.get("/js/ui.js").status_code == 200


def test_hello(client):
    assert client.get("/api/hello").json == {"app": "labellab"}


def test_print_sends_job_and_saves_debug_copy(client, sent, tmp_path):
    data = bytes([0xFF] * 48 * 10)
    r = client.post("/api/print", json={"port": "COM9", "widthBytes": 48, "height": 10,
                                        "data": base64.b64encode(data).decode()})
    assert r.status_code == 200 and r.json["ok"] and r.json["acked"]
    port, packets, rows = sent[0]
    assert port == "COM9" and rows == 10
    assert packets[1][:4] == b"\x1d\x76\x30\x00"
    assert (tmp_path / "data" / "last-print.pbm").read_bytes().startswith(b"P4\n384 10\n")


def test_dry_run_does_not_print(client, sent):
    r = client.post("/api/print", json={"widthBytes": 1, "height": 1, "data": "AA==", "dryRun": True})
    assert r.json["dryRun"] and not sent


def test_bad_print_request_is_400(client):
    r = client.post("/api/print", json={"widthBytes": 48})
    assert r.status_code == 400 and not r.json["ok"]


def test_settings_roundtrip(client):
    assert client.get("/api/settings").json == {}
    client.post("/api/settings", json={"mode": "pro"})
    assert client.get("/api/settings").json == {"mode": "pro"}


def test_designs_crud_and_safe_names(client, tmp_path):
    r = client.post("/api/design", json={"name": "../../evil<>", "thumb": "x", "fabric": {}})
    name = r.json["name"]
    assert "/" not in name and "\\" not in name
    saved = list((tmp_path / "designs").iterdir())
    assert [p.name for p in saved] == [f"{name}.label.json"]  # stayed inside the folder
    assert client.get("/api/designs").json["designs"][0]["name"] == name
    assert client.get("/api/design", query_string={"name": name}).json["thumb"] == "x"
    client.delete("/api/design", query_string={"name": name})
    assert client.get("/api/design", query_string={"name": name}).status_code == 404


def test_cross_site_post_is_refused(client, sent):
    r = client.post("/api/test", json={}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403 and not sent


def test_heartbeat_accepts_beacon(client):
    assert client.post("/api/bye", data="{}", content_type="text/plain").json["ok"]
