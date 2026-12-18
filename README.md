# Label Lab 🏷️

A friendly label maker for the **Phomemo M02** thermal printer, for Windows (tested), macOS and Linux. It talks to the printer directly over its Bluetooth serial port. You don't need the phone app.

## Download

Grab the latest build for your system from **Releases**:
- Windows: `LabelLab-windows.zip`
- Mac: `LabelLab-macos-arm64.zip` (Apple Silicon) or `LabelLab-macos-x64.zip` (Intel)
- Linux: `LabelLab-linux-x64.tar.gz`

**Pairing the printer, per system:**
- **Windows:** pair it in Settings → Bluetooth. Label Lab finds the right COM port automatically.
- **macOS:** pair it in System Settings → Bluetooth. It appears as `/dev/cu.Mr.in_M02` or similar. *(Not yet tested on real hardware.)*
- **Linux:** pair it, then run `sudo rfcomm bind 0 <printer MAC> 1` to create `/dev/rfcomm0`. You may need to add yourself to the `dialout` group. *(Not yet tested on real hardware.)*

## Start it

- **Family:** double-click `dist\LabelLab.exe`. It opens as its own app window and closes itself when you close the window.
- **Dev:** run `pip install -r requirements.txt`, then `python -m labellab`. You can also double-click `Label Lab.bat`.

The printer has to be **paired** in Windows Settings → Bluetooth first. Label Lab finds the right COM port by itself. Pairing creates two ports, and only the *outgoing* one can print. Click the printer pill in the top bar to change ports, run a test print, or adjust darkness, paper feed and the gap between copies.

## What's in it

| | |
|---|---|
| **Quick** | Type the label text, pick an icon it suggests from your words, pick a style, then print. |
| **Templates** | Storage bin, bin + contents QR, pantry jar, toy box, holiday tote, cable flag, name tag, fragile box, inventory barcode, freezer bag, file folder, guest Wi-Fi |
| **Text** | 30 bundled open-source fonts (Google Fonts / OFL) that work offline. Solid, outline and white-on-black styles. Text auto-fits its space. |
| **Clipart** | About 4,500 Tabler icons (MIT), with curated household sets. Outline or solid, with adjustable line weight. |
| **QR codes** | Text, link, Wi-Fi join, contents list ("what's in this bin") and contact |
| **Barcodes** | Code 128, Code 39, EAN-13/8, UPC-A, ITF-14 and Codabar. Bars are snapped to whole printer dots so they scan. |
| **Pictures** | Drop, paste or pick an image. You can print it as dithered dots, sharp black and white, or a halftone pattern, with brightness and contrast controls. |
| **Paper** | Preview on every 53 mm M02 roll: white, plain, transparent, frosted, gold/silver sparkle and pastels |
| **Pro mode** | Layers, lock, exact mm positioning, letter and line spacing, a trim-to-content length, and batch printing |
| **Batch** | Put `{{1}}`, `{{2}}`, `{{n}}` or `{{date}}` in any text, QR code or barcode. You can paste a list or columns from Excel, or just count `BIN-001…BIN-050`. |

Designs are saved to `Documents\Label Lab\*.label.json`. Your current label is also autosaved.

**Shortcuts:**
- `Ctrl+P`: print (`Ctrl+Shift+P` skips the preview)
- `Ctrl+S` / `Ctrl+O`: save / open
- `Ctrl+Z` / `Ctrl+Y`: undo / redo
- `Ctrl+D`: duplicate
- Arrows: nudge (hold Shift to move 10 dots)
- `Del`: delete

## How it works

- `labellab/server.py` is a small local web server on `127.0.0.1:47823`. It opens the UI in an Edge or Chrome app window and quits once that window closes.
- `labellab/printer.py` holds the M02 raster protocol: an ESC/POS header, `GS v 0` blocks of up to 255 rows, and a footer. It follows [vivier/phomemo-tools](https://github.com/vivier/phomemo-tools) and [theacodes/phomemo_m02s](https://github.com/theacodes/phomemo_m02s).
- `labellab/ports.py` finds the Bluetooth COM port and reads the device name from the registry.
- `labellab/web/` is the editor, built on fabric.js. It designs at the printer's real resolution: 8 dots/mm and 384 dots across on the M02, or 576 dots on the M02S/Pro. What you see is what prints.

## Builds & code signing (GitHub Actions)

`.github/workflows/build.yml` builds Windows, macOS (Apple Silicon and Intel) and Linux on every push. Pushing a tag like `v1.0.0` also publishes a GitHub Release. Builds are **unsigned** until you add these repository secrets, and signing then switches on automatically:

**Windows: [Azure Artifact Signing](https://azure.microsoft.com/products/artifact-signing)** (~$10/month)
- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`: an app registration with the *Artifact Signing Certificate Profile Signer* role
- `AZURE_SIGNING_ENDPOINT`: for example `https://eus.codesigning.azure.net/`
- `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`: your signing account and certificate profile names

**macOS: Apple Developer Program** ($99/year), for signing plus notarization
- `MACOS_CERTIFICATE`: your "Developer ID Application" certificate as a base64 `.p12` (`base64 -i cert.p12 | pbcopy`)
- `MACOS_CERTIFICATE_PASSWORD`: the password for that `.p12`
- `MACOS_SIGNING_IDENTITY`: for example `Developer ID Application: Your Name (TEAMID)`
- `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD`: the last one is an app-specific password from appleid.apple.com

Linux needs no signing.

## Rebuilding

```powershell
cd tools; npm install; node fetch_assets.mjs   # re-bundle fonts, icons, JS libs (optional)
python tests\test_printer.py                    # protocol tests, no printer needed
powershell -ExecutionPolicy Bypass -File build.ps1   # -> dist\LabelLab.exe (local Windows build)
```

## Credits

Bundled libraries, fonts and icons are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT, see [LICENSE](LICENSE). Bundled fonts are under the SIL Open Font License.
