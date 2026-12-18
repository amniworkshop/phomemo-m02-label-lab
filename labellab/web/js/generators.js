// Pixel-exact generators for QR codes, barcodes, clipart and photos.
// Everything is rendered at the printer's native dot size so it prints crisply.
window.Gen = (() => {
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];

  function blankCanvas(w, hgt) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(hgt));
    return c;
  }

  /** QR → canvas of roughly `target` px, integer module size. */
  function qr(data, { ecl = "M", target = 160, quiet = 1, invert = false } = {}) {
    const q = qrcode(0, ecl);
    q.addData(data || " ");
    q.make();
    const n = q.getModuleCount();
    const mod = Math.max(1, Math.floor(target / (n + quiet * 2)));
    const size = mod * (n + quiet * 2);
    const c = blankCanvas(size, size);
    const ctx = c.getContext("2d");
    ctx.fillStyle = invert ? "#000" : "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = invert ? "#fff" : "#000";
    for (let r = 0; r < n; r++)
      for (let col = 0; col < n; col++)
        if (q.isDark(r, col)) ctx.fillRect((col + quiet) * mod, (r + quiet) * mod, mod, mod);
    return { canvas: c, modules: n, module: mod };
  }

  const BARCODE_FORMATS = [
    { id: "CODE128", name: "Code 128", hint: "Any text — best all-rounder", sample: "BIN-001" },
    { id: "CODE39", name: "Code 39", hint: "A–Z, 0–9, - . $ / + %", sample: "BIN-001" },
    { id: "EAN13", name: "EAN-13", hint: "12–13 digits (retail)", sample: "590123412345" },
    { id: "UPC", name: "UPC-A", hint: "11–12 digits (US retail)", sample: "12345678901" },
    { id: "EAN8", name: "EAN-8", hint: "7–8 digits", sample: "9638507" },
    { id: "ITF14", name: "ITF-14", hint: "13–14 digits (cartons)", sample: "1234567890123" },
    { id: "codabar", name: "Codabar", hint: "Digits, - $ : / . + (libraries)", sample: "A12345B" },
  ];

  /** Barcode → canvas. Throws on invalid data. */
  function barcode(data, { format = "CODE128", module = 2, height = 90, showText = true, fontSize = 22 } = {}) {
    const c = document.createElement("canvas");
    let valid = true;
    JsBarcode(c, data || " ", {
      format, width: Math.max(1, Math.round(module)), height: Math.max(10, Math.round(height)),
      displayValue: showText, font: "Space Mono", fontOptions: "bold", fontSize,
      textMargin: 2, margin: 0, background: "#ffffff", lineColor: "#000000",
      valid: (v) => (valid = v),
    });
    if (!valid) throw new Error(`"${data}" isn't valid for ${format}`);
    return c;
  }

  /** Tabler icon → standalone SVG string for fabric. */
  function iconSVG(name, { filled = false, stroke = 2 } = {}) {
    const ic = window.TABLER_ICONS[name];
    if (!ic) return null;
    if ((filled && ic.f) || !ic.o)
      return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="#000">${ic.f}</svg>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${ic.o}</svg>`;
  }

  /** Grayscale + threshold or Floyd–Steinberg. Mutates ImageData to pure B/W.
   *  Returns Uint8Array of 1 (black) / 0 (white) per pixel. */
  function toMono(img, { mode = "threshold", threshold = 128, brightness = 0, contrast = 0, invert = false } = {}) {
    const { data, width: w, height: hh } = img;
    const g = new Float32Array(w * hh);
    const cf = (259 * (contrast + 255)) / (255 * (259 - contrast));
    for (let i = 0, p = 0; p < g.length; p++, i += 4) {
      const a = data[i + 3] / 255;
      // composite over white paper
      let v = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * a + 255 * (1 - a);
      v = cf * (v + brightness - 128) + 128;
      g[p] = invert ? 255 - v : v;
    }
    const out = new Uint8Array(w * hh);
    if (mode === "dither") {
      for (let y = 0; y < hh; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          const old = g[p];
          const nv = old < 128 ? 0 : 255;
          out[p] = nv === 0 ? 1 : 0;
          const err = old - nv;
          if (x + 1 < w) g[p + 1] += (err * 7) / 16;
          if (y + 1 < hh) {
            if (x > 0) g[p + w - 1] += (err * 3) / 16;
            g[p + w] += (err * 5) / 16;
            if (x + 1 < w) g[p + w + 1] += err / 16;
          }
        }
      }
    } else if (mode === "halftone") {
      const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
      for (let y = 0; y < hh; y++)
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          out[p] = g[p] < ((B[y & 3][x & 3] + 0.5) * 16) ? 1 : 0;
        }
    } else {
      for (let p = 0; p < g.length; p++) out[p] = g[p] < threshold ? 1 : 0;
    }
    for (let p = 0, i = 0; p < out.length; p++, i += 4) {
      const v = out[p] ? 0 : 255;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
    return out;
  }

  /** Photo/graphic → B/W canvas at exactly w×h dots. */
  function photo(srcImg, w, hgt, opts) {
    const c = blankCanvas(w, hgt);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(srcImg, 0, 0, c.width, c.height);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    toMono(id, opts);
    if (opts && opts.transparent) {
      // white → transparent so photos can sit on top of other things
      for (let i = 0; i < id.data.length; i += 4) if (id.data[i] === 255) id.data[i + 3] = 0;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }

  function loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = src;
    });
  }

  /** Downscale a user's photo so saved designs stay small. */
  async function shrinkDataURL(dataURL, max = 1000) {
    const im = await loadImage(dataURL);
    const s = Math.min(1, max / Math.max(im.width, im.height));
    if (s === 1 && dataURL.length < 1.5e6) return dataURL;
    const c = blankCanvas(im.width * s, im.height * s);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  }

  function wifiString({ ssid = "", password = "", security = "WPA", hidden = false }) {
    const esc = (s) => s.replace(/([\\;,:"])/g, "\\$1");
    return `WIFI:T:${security};S:${esc(ssid)};P:${esc(password)};${hidden ? "H:true;" : ""};`;
  }

  return { qr, barcode, BARCODE_FORMATS, iconSVG, toMono, photo, loadImage, shrinkDataURL, wifiString, blankCanvas };
})();
