"""Keeps the desktop app and the browser-only version in step.

Both versions share one front end (labellab/web). The only code that exists twice is the
M02 protocol: Python builds print jobs for the desktop app (labellab/printer.py) and
JavaScript builds them for the web version (labellab/web/js/m02.js). These tests run both
on the same bitmaps and fail on any byte that differs. They also check that the two
backends in backend.js offer the same methods, and that every /api route the desktop
backend calls exists in Flask.

Needs Node.js. Locally the tests are skipped without it; in CI (CI=true) they fail instead.
"""
import json
import os
import random
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from labellab import printer  # noqa: E402
from labellab.app import create_app  # noqa: E402

WEB = ROOT / "labellab" / "web"
NODE = shutil.which("node")
if not NODE:
    if os.environ.get("CI"):
        raise RuntimeError("Node.js is required for the web parity tests in CI")
    pytest.skip("Node.js not installed", allow_module_level=True)


def run_node(script: str, payload) -> object:
    r = subprocess.run([NODE, "-e", script], input=json.dumps(payload), capture_output=True, encoding="utf-8",
                       text=True, cwd=ROOT, check=False)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


JS_JOBS = r"""
const M02 = require("./labellab/web/js/m02.js");
const cases = JSON.parse(require("fs").readFileSync(0, "utf8"));
const out = cases.map((c) => {
  const bmp = c.pattern != null ? M02.testPattern(c.pattern)
    : { widthBytes: c.wb, height: c.h, data: Uint8Array.from(Buffer.from(c.data, "hex")) };
  return M02.buildJob(bmp, c.density).map((p) => Buffer.from(p).toString("hex"));
});
process.stdout.write(JSON.stringify(out));
"""


def _cases():
    rnd = random.Random(1234)
    cases = []
    for wb, h in [(1, 1), (48, 1), (48, 255), (48, 256), (48, 600), (72, 300)]:
        data = bytes(rnd.choice([0x00, 0x0A, 0xFF, rnd.randrange(256)]) for _ in range(wb * h))
        for density in (None, 0, 1, 3, 5, 9, -2):
            cases.append({"wb": wb, "h": h, "data": data.hex(), "density": density})
    cases += [{"pattern": 384, "density": None}, {"pattern": 576, "density": None}]
    return cases


def _python_job(c):
    if c.get("pattern") is not None:
        bmp = printer.test_pattern(c["pattern"])
    else:
        bmp = printer.Bitmap(c["wb"], c["h"], bytes.fromhex(c["data"]))
    return [p.hex() for p in printer.build_job(bmp, c["density"])]


def test_print_jobs_match_byte_for_byte():
    cases = _cases()
    js = run_node(JS_JOBS, cases)
    for c, js_job in zip(cases, js):
        py_job = _python_job(c)
        what = f"pattern {c['pattern']}" if c.get("pattern") else f"{c['wb']}x{c['h']} density={c['density']}"
        assert js_job == py_job, f"m02.js and printer.py disagree for {what}"


JS_BACKENDS = r"""
const store = {};
globalThis.window = globalThis;
globalThis.location = { hostname: "example.org", protocol: "https:", href: "https://example.org/" };
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
globalThis.document = { documentElement: { dataset: {} } };
require("./labellab/web/js/backend.js");
const { METHODS, desktop, browser, safeName } = window.Backends;
const names = JSON.parse(require("fs").readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify({
  methods: METHODS,
  desktop: Object.keys(desktop).filter((k) => typeof desktop[k] === "function").sort(),
  browser: Object.keys(browser).filter((k) => typeof browser[k] === "function").sort(),
  props: [desktop, browser].map((b) => Object.keys(b).filter((k) => typeof b[k] !== "function").sort()),
  safe: names.map(safeName),
}));
"""


def test_backends_offer_the_same_methods():
    names = ["  My label  ", "a/b\\c:d", "..hidden..", "", "Café & Co (2)!", "x" * 100, "tab\there"]
    r = run_node(JS_BACKENDS, names)
    assert r["desktop"] == r["browser"] == sorted(r["methods"])
    assert r["props"][0] == r["props"][1]
    from labellab.paths import safe_name
    assert r["safe"] == [safe_name(n) for n in names], "backend.js safeName differs from paths.safe_name"


def test_desktop_backend_only_calls_routes_that_exist():
    src = (WEB / "js" / "backend.js").read_text("utf-8")
    called = set(re.findall(r'"(/api/[a-z]+)', src))
    assert called, "no /api calls found in backend.js"
    rules = {r.rule for r in create_app({"TESTING": True}).url_map.iter_rules()}
    assert called <= rules, f"backend.js calls missing routes: {sorted(called - rules)}"


def test_ui_talks_only_through_the_backend():
    ui = (WEB / "js" / "ui.js").read_text("utf-8")
    assert "/api/" not in ui, "ui.js must call Backend methods, not /api directly"


def test_index_loads_backend_before_ui():
    html = (WEB / "index.html").read_text("utf-8")
    order = [html.index(f'src="js/{n}.js"') for n in ("util", "m02", "backend", "ui")]
    assert order == sorted(order)
