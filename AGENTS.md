# Label Lab agent guide

A label designer for the Phomemo M02 thermal printer. One front end (`labellab/web/`) ships two ways:

- **Browser version**: published at `/app/` on the site. No install. Prints with Web Serial (Chrome / Edge on a computer) and keeps designs in IndexedDB.
- **Desktop app**: a small Flask helper (`labellab/`) serves the same page on 127.0.0.1 and prints with pyserial. Built with PyInstaller for Windows, macOS and Linux.

Public site: https://amniworkshop.github.io/phomemo-m02-label-lab/ (app: `/app/`)
Repo: https://github.com/amniworkshop/phomemo-m02-label-lab

The README is the full developer guide: architecture, protocol, API, layout, builds. Read it before larger changes.

## Keep the two versions in sync

This is the main rule. There must be only one copy of the editor.

- Never copy `labellab/web` into `docs/` or anywhere else in the repo. CI copies it to `/app/` when it deploys Pages.
- `ui.js` talks only to `Backend.*` (`web/js/backend.js`), never to `/api` directly. A new capability goes into **both** backends (`Backends.desktop` and `Backends.browser`) and into `Backends.METHODS`. Add a Flask route if the desktop needs one.
- The M02 protocol exists twice: `labellab/printer.py` (desktop) and `labellab/web/js/m02.js` (browser). Change them together. `tests/test_web_parity.py` checks that both produce the same bytes, that both backends have the same methods, that `safeName()` matches `paths.safe_name()`, and that every `/api` route `backend.js` calls exists.
- Return the same response shapes from both backends (`{ok, error, acked, seconds, port}` and so on), so `ui.js` doesn't branch on the backend. Branch on `Backend.kind` / `canChoosePort` only for wording and the "Choose printer" flow.

## Printer gotchas

- Windows makes two Bluetooth COM ports per paired printer and only one prints. The desktop's `ports.py` picks the right one. The browser can't tell them apart (`getInfo()` is empty for COM ports), so `detectPrinter()` tries each port the user has allowed.
- On the wrong port, Web Serial `open()` or `write()` can hang forever instead of failing. Every step in `backend.js` has a time limit, and `link.close()` always releases the port. Don't remove those.
- Don't close the port as soon as writes return. Wait for the printer's answers to the footer's status queries (see `printer.send()` and `sendJob()`).
- `requestPort()` needs a user click. Call it from a click handler, such as `connectPrinter()` in `ui.js`.

## Run and test

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest -q            # needs Node.js for the parity tests (skipped locally without it, required in CI)
python -m labellab             # desktop app
python -m http.server 8000 --bind 127.0.0.1 --directory labellab/web   # browser version: open http://127.0.0.1:8000/
```

There's no build step: reload the page after editing `labellab/web`. Test UI changes in both versions when they touch printing, saving or settings. Browser grants and storage are per origin, so `localhost` and `127.0.0.1` behave like two different first-time users. To test printing without hardware, replace `navigator.serial.getPorts` with a fake port in DevTools, or use `"dryRun": true` with the desktop's `/api/print`.

## Publishing

`.github/workflows/build.yml` runs pytest (Python and Node). On pushes to `main` it then deploys `docs/` plus `labellab/web` (at `/app/`) to GitHub Pages, and builds the desktop apps. A `v*` tag attaches the desktop builds to a GitHub Release. Pages must stay set to **GitHub Actions** as its source. Don't commit `_site/`.

The AMNI Workshop homepage (`amniworkshop/amniworkshop.github.io`) links to this project and has a privacy page that describes both versions. Update it if what the app stores or sends changes.

## Change discipline

- Plain JS, no framework, bundler or CDN. Keep it offline-first: new assets go through `tools/fetch_assets.mjs`, and nothing loads from other sites.
- The app pages have no analytics. Only the landing page (`docs/index.html`) counts visits.
- Add or update tests when behavior changes.
- Don't commit or push unless asked. The default branch is `main`.
