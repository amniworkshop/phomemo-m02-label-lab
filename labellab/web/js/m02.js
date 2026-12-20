// Phomemo M02 raster protocol (ESC/POS dialect): the JavaScript twin of labellab/printer.py.
//
// The browser-only version (GitHub Pages) builds print jobs here; the desktop app builds
// them in Python. tests/test_web_parity.py runs both on the same bitmaps and fails if a
// single byte differs, so change the two files together.
//
//   header  : ESC @  ESC a 1  US 0x11 0x02 0x04
//   raster  : GS v 0 m  xL xH  yL yH  <data>       (<= 255 rows per block)
//   footer  : ESC d 2  ESC d 2  US 0x11 0x08  US 0x11 0x0E  US 0x11 0x07  US 0x11 0x09
(function (root) {
  const ESC = 0x1b, GS = 0x1d, US = 0x1f;
  const HEADER = [ESC, 0x40, ESC, 0x61, 0x01, US, 0x11, 0x02, 0x04];
  const FOOTER = [ESC, 0x64, 0x02, ESC, 0x64, 0x02, US, 0x11, 0x08, US, 0x11, 0x0e, US, 0x11, 0x07, US, 0x11, 0x09];
  const MAX_BLOCK_ROWS = 255;
  const QUERY = { firmware: [US, 0x11, 0x07], battery: [US, 0x11, 0x08], paper: [US, 0x11, 0x11] };

  /** Print darkness (ESC N 0x04 n), clamped to 1..5. */
  function densityCmd(level) {
    level = Math.max(1, Math.min(5, Math.trunc(level)));
    return Uint8Array.of(ESC, 0x4e, 0x04, level);
  }

  /** bmp: {widthBytes, height, data: Uint8Array} with rows packed MSB-first, 1 = black. */
  function rasterBlocks(bmp) {
    const wb = bmp.widthBytes;
    const out = [];
    for (let top = 0; top < bmp.height; top += MAX_BLOCK_ROWS) {
      const rows = Math.min(MAX_BLOCK_ROWS, bmp.height - top);
      const pkt = new Uint8Array(8 + rows * wb);
      pkt.set([GS, 0x76, 0x30, 0x00, wb & 0xff, wb >> 8, rows & 0xff, rows >> 8]);
      pkt.set(bmp.data.subarray(top * wb, (top + rows) * wb), 8);
      // The firmware treats a lone 0x0A in raster data as a line feed; swap it for 0x14.
      for (let i = 8; i < pkt.length; i++) if (pkt[i] === 0x0a) pkt[i] = 0x14;
      out.push(pkt);
    }
    return out;
  }

  /** The job as a list of packets (send them in order). */
  function buildJob(bmp, density = null) {
    if (bmp.data.length !== bmp.widthBytes * bmp.height)
      throw new Error(`bitmap data is ${bmp.data.length} bytes, expected ${bmp.widthBytes} x ${bmp.height}`);
    const packets = [Uint8Array.from(HEADER)];
    if (density) packets.push(densityCmd(density));
    packets.push(...rasterBlocks(bmp));
    packets.push(Uint8Array.from(FOOTER));
    return packets;
  }

  function concat(packets) {
    const out = new Uint8Array(packets.reduce((n, p) => n + p.length, 0));
    let off = 0;
    for (const p of packets) { out.set(p, off); off += p.length; }
    return out;
  }

  /** A border, a diagonal and a checker strip — handy for checking alignment. */
  function testPattern(dots = 384) {
    const wb = Math.floor(dots / 8);
    const h = 160;
    const data = new Uint8Array(wb * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < wb * 8; x++) {
        const border = x < 3 || x >= dots - 3 || y < 3 || y >= h - 3;
        const diag = Math.abs(Math.floor((x * h) / dots) - y) < 2;
        const checker = y >= 60 && y < 100 && (Math.floor(x / 16) + Math.floor(y / 16)) % 2 === 0;
        if (border || diag || checker) data[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
      }
    return { widthBytes: wb, height: h, data };
  }

  const M02 = { HEADER, FOOTER, MAX_BLOCK_ROWS, QUERY, densityCmd, rasterBlocks, buildJob, concat, testPattern };
  if (typeof module !== "undefined" && module.exports) module.exports = M02;
  else root.M02 = M02;
})(typeof window !== "undefined" ? window : globalThis);
