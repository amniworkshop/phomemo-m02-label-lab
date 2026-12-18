// Label canvas → printer bitmap (1-bit, MSB first, rows across the print head).
window.Render = (() => {
  /** Rotate (if needed) so the image is exactly `dots` wide, then threshold/dither. */
  function toPrintCanvas(src, { orientation, dots, flip = false }) {
    let c = src;
    if (orientation === "strip") {
      // label is wide; print head runs along its height → rotate 90°
      const r = Gen.blankCanvas(src.height, src.width);
      const ctx = r.getContext("2d");
      ctx.translate(r.width / 2, r.height / 2);
      ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
      ctx.drawImage(src, -src.width / 2, -src.height / 2);
      c = r;
    } else if (flip) {
      const r = Gen.blankCanvas(src.width, src.height);
      const ctx = r.getContext("2d");
      ctx.translate(r.width, r.height);
      ctx.rotate(Math.PI);
      ctx.drawImage(src, 0, 0);
      c = r;
    }
    if (c.width !== dots) {
      const r = Gen.blankCanvas(dots, Math.round(c.height * dots / c.width));
      r.getContext("2d").drawImage(c, 0, 0, r.width, r.height);
      c = r;
    }
    return c;
  }

  /** Threshold / dither into a mono canvas + bit array. */
  function mono(c, opts) {
    const out = Gen.blankCanvas(c.width, c.height);
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(c, 0, 0);
    const id = ctx.getImageData(0, 0, out.width, out.height);
    const bits = Gen.toMono(id, opts);
    ctx.putImageData(id, 0, 0);
    return { canvas: out, bits, width: out.width, height: out.height };
  }

  /** Stack several mono images (copies / batch) with gaps + optional cut marks. */
  function stack(images, { gapRows = 0, cutMarks = false, leadRows = 0, tailRows = 0 }) {
    const w = images[0].width;
    let total = leadRows + tailRows;
    images.forEach((im, i) => (total += im.height + (i ? gapRows : 0)));
    const bits = new Uint8Array(w * total);
    let y = leadRows;
    images.forEach((im, i) => {
      if (i) {
        if (cutMarks && gapRows >= 3) {
          const mid = y + Math.floor(gapRows / 2);
          for (let x = 0; x < w; x++) if ((x >> 3) % 2 === 0) bits[mid * w + x] = 1;
        }
        y += gapRows;
      }
      bits.set(im.bits, y * w);
      y += im.height;
    });
    return { bits, width: w, height: total };
  }

  function pack({ bits, width, height }) {
    const wb = Math.ceil(width / 8);
    const out = new Uint8Array(wb * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (bits[y * width + x]) out[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
    return { widthBytes: wb, height, data: out };
  }

  function b64(u8) {
    let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /** Make a preview canvas (label orientation) from a mono print canvas. */
  function previewFrom(src, opts) {
    return mono(src, opts).canvas;
  }

  return { toPrintCanvas, mono, stack, pack, b64, previewFrom };
})();
