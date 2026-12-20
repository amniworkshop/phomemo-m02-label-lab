# Label Lab

[![Build](https://github.com/amniworkshop/phomemo-m02-label-lab/actions/workflows/build.yml/badge.svg)](https://github.com/amniworkshop/phomemo-m02-label-lab/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-blue)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

A label designer for the **Phomemo M02** thermal printer, as a desktop app or right in the browser. It prints over Bluetooth serial, so you don't need the phone app.

**Just want to make labels?** Open **https://amniworkshop.github.io/phomemo-m02-label-lab/app/** in Chrome or Edge, with nothing to install. The website has screenshots and the desktop downloads: **https://amniworkshop.github.io/phomemo-m02-label-lab/**

This README is for people who want to build, hack on, or reuse the code.

<p align="center"><img src="docs/images/hero-quick.jpg" alt="Label Lab editor" width="760"></p>

---

## Contents

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [The M02 protocol](#the-m02-protocol)
- [Browser version](#browser-version)
- [HTTP API](#http-api)
- [Project layout](#project-layout)
- [Tests](#tests)
- [Building & releasing](#building--releasing)
- [Code signing](#code-signing)
- [Platform notes](#platform-notes)
- [Contributing](#contributing)
- [Credits & license](#credits--license)

## Quick start

```bash
git clone https://github.com/amniworkshop/phomemo-m02-label-lab.git
cd phomemo-m02-label-lab
python -m venv .venv && . .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python -m labellab                                # opens the app window
```

| Flag | Effect |
|---|---|
| `--port N` | Serve on `127.0.0.1:N`. The default is `47823`. |
| `--no-window` | Don't open a browser window. Open `http://127.0.0.1:47823/` yourself, which is handy with DevTools. |
| `--stay` | Keep the server running after the window closes. |
| `LABELLAB_DEBUG=1` | Turn on Werkzeug request logging. |

You need Python 3.10+ and Edge, Chrome or Chromium for the app window. **There is no JS build step.** The front end is plain ES modules with vendored libraries, so you can edit `labellab/web/**` and reload the page.

No printer? Every print request writes the exact bitmap it would send to `last-print.pbm` in the data folder. You can open it in GIMP or IrfanView. To skip the serial port entirely, `POST` `"dryRun": true` to `/api/print`.

## Architecture

```
┌──────────────────────── App window (Edge/Chrome --app) ────────────────────────┐
│  labellab/web  — fabric.js editor, designs at real printer resolution (8 dot/mm) │
│  render.js: rotate → threshold to 1-bit → pack MSB-first → base64               │
└───────────────┬──────────────────────────────────────────────────────────────┬──┘
                │ POST /api/print {widthBytes, height, data, …}                 │ /api/ping every 5 s
┌───────────────▼──────────────────────────────────────────────────────────────▼──┐
│  Flask (labellab/app.py + api.py) on 127.0.0.1, served by Werkzeug (threaded)    │
│  same-origin guard on non-GET · no-store caching · watchdog shuts down on close  │
└───────────────┬─────────────────────────────────────────────────────────────────┘
                │ printer.build_job() → printer.send()
┌───────────────▼──────────────┐
│ pyserial → Bluetooth SPP COM │  ⇢  Phomemo M02 (384 dots, 203 dpi)
└──────────────────────────────┘
```

Design choices worth knowing:

- **Pixel-exact editing.** The canvas works in printer dots, not CSS pixels. QR codes, barcodes and images are rasters regenerated from their parameters (`obj.ll`), with smoothing off and positions snapped to whole dots, so what you see is what prints.
- **The browser renders and Python transports.** All layout, fonts and rasterising happen in the page. The backend only receives a packed 1-bit bitmap, which keeps `printer.py` small and testable.
- **Local only.** The server binds to `127.0.0.1` and rejects non-GET requests with a foreign `Origin`, so other websites can't drive your printer.
- **Lifecycle.** The page pings `/api/ping` every 5 s and sends a beacon to `/api/bye` on unload. The server exits 6 s after a "bye", or 200 s after the last ping.

## Browser version

The same app runs with nothing installed at **https://amniworkshop.github.io/phomemo-m02-label-lab/app/**, in Chrome or Edge on a computer. It's the same `labellab/web` folder the desktop builds bundle, deployed to GitHub Pages by CI.

Only one layer differs. `web/js/backend.js` defines two backends with identical methods, and `ui.js` only ever calls `Backend.*`:

| | Desktop (`Backends.desktop`) | Browser (`Backends.browser`) |
|---|---|---|
| Chosen when | the page was served by the Python helper (`/api/hello` answers on 127.0.0.1) | anything else, including a plain static server on localhost |
| Printer | `/api/print` → `printer.py` → pyserial | `m02.js` builds the job → **Web Serial** (`navigator.serial`) |
| Finding the port | `ports.py` picks the outgoing Bluetooth COM port | the user allows ports in the browser's chooser (it remembers them); `detectPrinter()` tries each allowed port and keeps the one that answers |
| Settings | `settings.json` in the data folder | `localStorage` |
| Designs | `Documents/Label Lab/*.label.json` | IndexedDB, plus the usual Export / Import |

To try the browser backend locally, serve the folder with any static server and open it in Chrome or Edge:

```bash
python -m http.server 8000 --directory labellab/web    # then open http://127.0.0.1:8000/
```

Web Serial needs a secure page, so `backend.js` redirects `http://` to `https://` everywhere except localhost. Firefox, Safari and mobile browsers don't have Web Serial: the editor still works there, and the print button explains why it can't print.

### Keeping the two in sync

- **One front end.** There's no copy of the web app in the repo. CI's `pages` job copies `labellab/web` to `/app/` on every push to `main`, after the tests pass, so the website always runs the same code as a desktop build from that commit.
- **The protocol exists twice, and a test pins them together.** `printer.py` and `web/js/m02.js` must produce identical bytes. `tests/test_web_parity.py` runs both through Node on random bitmaps (including `0x0a` bytes, >255-row jobs and every density) and the test pattern, and fails on any difference. If you change one, change the other.
- **The backends must match.** The same test checks that both backends expose the same methods (`Backends.METHODS`), that `safeName()` matches `paths.safe_name()`, that every `/api/*` route `backend.js` calls exists in Flask, and that `ui.js` never calls `/api` directly.
- CI installs Node for these tests. Locally they're skipped if Node isn't installed; in CI they fail instead.

## The M02 protocol

The M02 speaks a small ESC/POS dialect over Bluetooth SPP. `labellab/printer.py` implements it, and `labellab/web/js/m02.js` is its byte-for-byte twin for the browser version:

| Part | Bytes | Notes |
|---|---|---|
| Header | `1b 40` · `1b 61 01` · `1f 11 02 04` | Reset, centre, and set density (`1f 11 02 nn`) |
| Raster block | `1d 76 30 00 xL xH yL yH` + data | `GS v 0`. Width is in **bytes** (48 for 384 dots), and each block holds at most 255 rows. |
| Footer | `1b 64 02` ×2 · `1f 11 08` `1f 11 0e` `1f 11 07` `1f 11 09` | Feeds the paper, then sends four status queries |

Gotchas, learned the hard way:

1. **Don't close the port early.** Windows' Bluetooth stack buffers aggressively. If you close the COM port as soon as `write()` returns, the printer gets a truncated job and prints one vertical line. `send()` writes in 512-byte chunks, waits for `out_waiting` to reach 0, then reads until the footer queries have been answered. That reply is the "job done" signal.
2. **Two COM ports per pairing.** On Windows the *outgoing* SPP port has the device MAC in its hardware ID, and the incoming one has all zeros. `ports.py` picks the outgoing port and gets the friendly name from `HKLM\SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices`.
3. **`0x0a` in raster data** gets replaced with `0x14`. Some firmware treats a raw LF inside image data as a command.
4. **The wrong port hangs instead of failing (browser version).** With Web Serial, opening or writing to the Windows COM port that doesn't print can simply never finish. `backend.js` puts a time limit on every step and always releases the port, so one bad port can't block the next attempt.
5. **M02S / M02 Pro** use 576 dots at 12 dots/mm. The editor supports them, but they haven't been tested on hardware.

Protocol references: [vivier/phomemo-tools](https://github.com/vivier/phomemo-tools) and [theacodes/phomemo_m02s](https://github.com/theacodes/phomemo_m02s).

## HTTP API

Every route is under `/api`. Request and response bodies are JSON.

| Method | Route | Purpose |
|---|---|---|
| GET | `/hello` | Returns `{app: "labellab"}`. `already_running()` uses it to detect an existing instance. |
| POST | `/ping`, `/bye` | Heartbeat. `bye` accepts a `sendBeacon` with a text/plain body. |
| GET | `/ports` | Lists serial ports with a Phomemo score, plus the best guess |
| GET | `/info?port=` | Queries the printer for its firmware, battery and paper status |
| POST | `/print` | `{widthBytes, height, data, density?, port?, dryRun?}`, where `data` is base64 of 1-bit rows packed MSB-first. Returns `{ok, port, bytes, acked, seconds}`. Copies and batches are stacked into one bitmap in the page. |
| POST | `/test` | Prints a test pattern. Takes `{dots?, port?}`. |
| GET/POST | `/settings` | App settings, stored as JSON in the data folder |
| GET | `/designs` | Lists saved designs with their thumbnails |
| GET/POST/DELETE | `/design?name=` | Loads, saves or deletes a design. Names are sanitised and kept inside the designs folder. |

Errors return `{error}` with status 400 (bad input), 403 (cross-site request) or 502 (printer or serial failure).

**Files:**
- Settings and `last-print.pbm`: `%APPDATA%\LabelLab` on Windows, `~/Library/Application Support/LabelLab` on macOS, `$XDG_CONFIG_HOME/LabelLab` on Linux
- Designs: `~/Documents/Label Lab/*.label.json`

## Project layout

```
labellab/
  __main__.py      CLI entry (argparse); redirects stdio when windowed
  app.py           create_app(config) – Flask factory, static UI, origin guard
  api.py           /api blueprint (routes above)
  printer.py       Bitmap, build_job(), send(), query_info(), test_pattern()
  ports.py         Bluetooth serial discovery (Windows registry, macOS /dev/cu.*, Linux rfcomm)
  paths.py         resource_dir() (PyInstaller-aware), data/designs dirs, safe_name()
  server.py        browser discovery, --app window, watchdog, run()
  web/
    index.html, css/app.css
    js/util.js       DOM helper h(), icons, api(), toast, modal
    js/m02.js        M02 protocol for the browser version (twin of printer.py)
    js/backend.js    desktop (/api) and browser (Web Serial + IndexedDB) backends
    js/catalog.js    printers, paper rolls, curated clipart sets, label lengths
    js/generators.js QR, barcodes, icon SVG, image → mono (threshold/dither/halftone)
    js/editor.js     fabric.js editor: snapping, auto-fit text, rasters, history, doc I/O
    js/render.js     label → print canvas → 1-bit packed bytes; batch stacking
    js/templates.js  built-in templates
    js/ui.js         panels, props, dialogs, print flow, batch, shortcuts
    vendor/ fonts/ icons/   vendored assets (see tools/)
tests/             pytest: protocol bytes, Flask API (fake serial), desktop/web parity
tools/             fetch_assets.mjs – re-bundles fonts, icons and JS libs from npm
docs/              GitHub Pages landing page (static, no build); CI adds labellab/web as /app/
packaging/         macOS entitlements
build.ps1          local Windows one-file build
launcher.py        PyInstaller entry point
```

### Adding things

- **A template:** add a `def(id, name, blurb, lengthMm, async ({w, h, mm, E}) => [...objects])` to `web/js/templates.js`. Build it from `E.makeText`, `E.makeIcon`, `E.makeShape` and `{qr|barcode}` specs, and give text a `region` so it auto-fits.
- **A font:** add it to `tools/fetch_assets.mjs` and the font list in `web/js/catalog.js`, then run `node fetch_assets.mjs`.
- **A paper roll:** add an entry to `PAPERS` in `web/js/catalog.js`. Each roll has a preview colour or texture and a suggested density.
- **A printer model:** add an entry to `PRINTERS` with its dots, dots per mm and protocol quirks. If it isn't M02-family, add its job format in both `printer.py` and `web/js/m02.js`, with parity cases in `tests/test_web_parity.py`.
- **A backend feature:** add the method to both backends in `web/js/backend.js` and to `METHODS`, plus a Flask route if the desktop needs one.

## Tests

```bash
python -m pytest -q
```

The tests don't need a printer. `test_printer.py` checks the job bytes: header, block splitting, the `0x0a` substitution and the footer. `test_api.py` drives the Flask app with a fake `SEND` and temporary directories. It covers printing, dry runs, the cross-site 403, design CRUD and path-traversal names, and beacon bodies. `test_web_parity.py` keeps the browser version in step with the desktop app (see [Keeping the two in sync](#keeping-the-two-in-sync)); it needs Node.js.

## Building & releasing

**Locally on Windows**, the following builds `dist\LabelLab.exe`, a single windowed file of about 11 MB:

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

**Re-bundling front-end assets** is optional. They're already committed.

```bash
cd tools && npm install && node fetch_assets.mjs
```

**CI** is `.github/workflows/build.yml`. It runs pytest. On pushes to `main` it then deploys `docs/` plus the browser version (`labellab/web` at `/app/`) to GitHub Pages. That needs the repo's Pages source set to **GitHub Actions** (Settings → Pages). It also builds with PyInstaller on four runners:

| Runner | Artifact |
|---|---|
| `windows-latest` | `LabelLab-windows.zip` (one-file `.exe`) |
| `macos-latest` | `LabelLab-macos-arm64.zip` (`Label Lab.app`) |
| `macos-15-intel` | `LabelLab-macos-x64.zip` |
| `ubuntu-22.04` | `LabelLab-linux-x64.tar.gz` (built on older glibc so it runs on more distros) |

Pushing a `v*` tag attaches those artifacts to a GitHub Release:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

## Code signing

Builds are unsigned until these repository secrets exist. Signing then turns on automatically.

**Windows: [Azure Artifact Signing](https://azure.microsoft.com/products/artifact-signing)**
- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`: an app registration with the *Artifact Signing Certificate Profile Signer* role
- `AZURE_SIGNING_ENDPOINT`: for example `https://eus.codesigning.azure.net/`
- `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`

**macOS: Apple Developer Program**, for signing plus notarization
- `MACOS_CERTIFICATE`: a Developer ID Application `.p12`, base64-encoded
- `MACOS_CERTIFICATE_PASSWORD`
- `MACOS_SIGNING_IDENTITY`: for example `Developer ID Application: Name (TEAMID)`
- `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD`

## Platform notes

| | Status | Pairing |
|---|---|---|
| Windows 10/11 | ✅ Tested on hardware | Pair in Settings → Bluetooth. Label Lab finds the outgoing COM port. |
| macOS | ⚠️ Builds, untested on hardware | Pair in System Settings. The port appears as `/dev/cu.<name>`. |
| Linux | ⚠️ Builds, untested on hardware | Pair, then `sudo rfcomm bind 0 <MAC> 1` creates `/dev/rfcomm0`. You may also need the `dialout` group. |
| Browser (Chrome / Edge) | ✅ Tested on Windows with an M02 | Pair in the OS as above, then press **Choose printer** and pick a port marked "Paired". Windows makes two per printer and the browser can't tell them apart, so if the first doesn't answer, allow the other too. `detectPrinter()` then tries each allowed port and keeps the one that answers. |

Reports from Mac and Linux users who own an M02 are very welcome.

## Contributing

Issues and PRs are welcome. Coding agents (and people) should read [AGENTS.md](AGENTS.md) for the rules that keep the desktop and browser versions in sync. Before you open a PR:

1. Run `python -m pytest -q` and make sure it passes.
2. If you change UI behaviour, try it in the app, and in the browser version if it touches printing or saving. The editor has no build step, so a reload picks up changes.
3. Keep it offline-first: no CDNs and no telemetry. New assets go through `tools/fetch_assets.mjs`.

## Credits & license

The bundled fabric.js, JsBarcode, qrcode-generator, Tabler Icons and 30 Google Fonts are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Label Lab is MIT licensed; see [LICENSE](LICENSE). It is not affiliated with Phomemo.
