// Ready-made label layouts. Each builder gets label size (w,h in dots) and mm().
// Objects with role "title"/"subtitle"/"icon" are wired to the Quick Label panel.
window.Templates = (() => {
  const T = [];
  const def = (id, name, desc, lengthMm, build, extra = {}) => T.push({ id, name, desc, lengthMm, build, orientation: "strip", ...extra });

  const R = (x, y, w, h) => ({ x, y, w, h });

  def("bin", "Storage Bin", "Big icon + title — the classic", 80, async ({ w, h, mm, E }) => {
    const p = mm(2.5);
    const isz = h * 0.66;
    return [
      await E.makeIcon("box", { size: isz, at: { x: p + isz / 2 + mm(1), y: h / 2 }, role: "icon", stroke: 1.75 }),
      E.makeText("HOLIDAY LIGHTS", { font: "Bebas Neue", role: "title", region: R(isz + p * 2.2, p, w - isz - p * 3.2, h * 0.64 - p) }),
      E.makeText("Garage · Shelf B", { font: "Nunito", weight: 800, role: "subtitle", region: R(isz + p * 2.2, h * 0.66, w - isz - p * 3.2, h * 0.27) }),
    ];
  });

  def("bin-qr", "Bin + Contents QR", "Scan to see what's inside", 90, async ({ w, h, mm, E }) => {
    const p = mm(2);
    const q = h - 2 * p;
    return [
      E.makeText("CRAFT SUPPLIES", { font: "Oswald", weight: 700, role: "title", region: R(p * 1.5, p, w - q - p * 4, h * 0.6) }),
      E.makeText("Bin 3 · Closet", { font: "Inter", weight: 700, role: "subtitle", region: R(p * 1.5, h * 0.64, w - q - p * 4, h * 0.26) }),
      { qr: "Craft Supplies\n- Glue sticks\n- Markers\n- Felt\n- Googly eyes", size: q, at: { x: w - p - q / 2, y: h / 2 }, role: "qr", form: "list" },
    ];
  }, { tags: "qr" });

  def("pantry", "Pantry Jar", "Pretty script + date", 60, async ({ w, h, mm, E }) => [
    E.makeShape("frame", { r: mm(4), strokeWidth: mm(0.5) }),
    E.makeText("Flour", { font: "Pacifico", role: "title", region: R(mm(5), mm(3), w - mm(10), h * 0.62) }),
    E.makeText("Packed " + todayStr(), { font: "Caveat", weight: 700, role: "subtitle", region: R(mm(6), h * 0.68, w - mm(12), h * 0.2) }),
  ]);

  def("toys", "Toy Box", "Chunky & fun for the kids", 80, async ({ w, h, mm, E }) => {
    const isz = h * 0.5;
    return [
      E.makeShape("frame-dashed", { r: mm(5), strokeWidth: mm(0.7) }),
      await E.makeIcon("horse-toy", { size: isz, at: { x: mm(4) + isz / 2, y: h / 2 }, role: "icon" }),
      await E.makeIcon("puzzle", { size: isz * 0.8, at: { x: w - mm(4) - isz * 0.4, y: h / 2 }, angle: 12 }),
      E.makeText("LEGO", { font: "Luckiest Guy", role: "title", region: R(mm(5) + isz, mm(4), w - isz * 1.8 - mm(14), h - mm(8)) }),
    ];
  });

  def("holiday", "Holiday Tote", "Fancy serif + double border", 90, async ({ w, h, mm, E }) => {
    const isz = h * 0.42;
    return [
      E.makeShape("frame-double", { r: mm(3) }),
      await E.makeIcon("christmas-tree", { size: isz, at: { x: mm(5) + isz / 2, y: h / 2 }, role: "icon" }),
      await E.makeIcon("christmas-tree", { size: isz, at: { x: w - mm(5) - isz / 2, y: h / 2 } }),
      E.makeText("ORNAMENTS", { font: "Cinzel", weight: 700, role: "title", region: R(isz + mm(7), mm(5), w - 2 * isz - mm(14), h * 0.55 - mm(4)) }),
      E.makeText("Tote 2 of 6", { font: "Playfair Display", italic: true, role: "subtitle", region: R(isz + mm(9), h * 0.6, w - 2 * isz - mm(18), h * 0.26) }),
    ];
  });

  def("cable", "Cable Flag", "Wraps around a cord — text on both ends", 70, async ({ w, h, mm, E }) => {
    const third = w / 3;
    const out = [
      E.makeText("ROUTER", { font: "Oswald", weight: 700, role: "title", region: R(mm(2), mm(4), third - mm(4), h - mm(8)) }),
      E.makeText("ROUTER", { font: "Oswald", weight: 700, region: R(2 * third + mm(2), mm(4), third - mm(4), h - mm(8)) }),
      E.makeShape("line", { w: mm(0.4), h: h - mm(6), at: { x: third, y: h / 2 } }),
      E.makeShape("line", { w: mm(0.4), h: h - mm(6), at: { x: 2 * third, y: h / 2 } }),
      await E.makeIcon("plug-connected", { size: third * 0.5, at: { x: w / 2, y: h / 2 }, role: "icon" }),
    ];
    return out;
  });

  def("name", "Hello, My Name Is", "Name tag for parties & lunchboxes", 70, async ({ w, h, mm, E }) => {
    const band = h * 0.36;
    return [
      E.makeShape("rounded", { w: w - mm(2), h: band, r: mm(3), fill: "#000", strokeWidth: 0, at: { x: w / 2, y: band / 2 + mm(1) } }),
      E.makeText("HELLO", { font: "Archivo Black", invert: false, region: R(mm(6), mm(2), w - mm(12), band * 0.62) }),
      E.makeText("my name is", { font: "Nunito", weight: 800, region: R(mm(10), band * 0.64, w - mm(20), band * 0.3) }),
      E.makeText("Alex", { font: "Permanent Marker", role: "title", region: R(mm(4), band + mm(2.5), w - mm(8), h - band - mm(5)) }),
    ].map((o, i) => (i === 1 || i === 2 ? (o.set({ fill: "#ffffff" }), o) : o));
  });

  def("fragile", "Fragile Box", "Bold warning with icons", 90, async ({ w, h, mm, E }) => {
    const isz = h * 0.46;
    const textX = isz + mm(8);
    const textW = w - 2 * isz - mm(16);
    return [
      E.makeShape("frame", { r: mm(2), strokeWidth: mm(0.9) }),
      await E.makeIcon("glass-full", { size: isz, at: { x: mm(4) + isz / 2, y: h * 0.5 }, role: "icon" }),
      await E.makeIcon("arrow-big-up-lines", { size: isz, at: { x: w - mm(4) - isz / 2, y: h * 0.5 } }),
      E.makeText("FRAGILE", { font: "Archivo Black", role: "title", region: R(textX, mm(5), textW, h * 0.5) }),
      E.makeText("THIS SIDE UP", { font: "Oswald", weight: 700, spacing: 150, role: "subtitle", region: R(textX, h * 0.62, textW, h * 0.24) }),
    ];
  });

  def("inventory", "Inventory Barcode", "Scannable bin number", 70, async ({ w, h, mm, E }) => [
    E.makeText("Screws & Nails", { font: "Montserrat", weight: 800, role: "title", region: R(mm(3), mm(2), w - mm(6), h * 0.34) }),
    { barcode: "BIN-001", format: "CODE128", module: 2, height: h * 0.4, at: { x: w / 2, y: h * 0.66 }, role: "barcode" },
  ], { tags: "barcode" });

  def("freezer", "Freezer Bag", "What & when it went in", 60, async ({ w, h, mm, E }) => {
    const isz = h * 0.46;
    return [
      await E.makeIcon("snowflake", { size: isz, at: { x: mm(3) + isz / 2, y: h * 0.38 }, role: "icon" }),
      E.makeText("Chili", { font: "Fredoka", weight: 700, role: "title", region: R(isz + mm(5), mm(3), w - isz - mm(8), h * 0.58) }),
      E.makeText("Frozen " + todayStr(), { font: "Patrick Hand", role: "subtitle", region: R(mm(3), h * 0.72, w - mm(6), h * 0.22) }),
    ];
  });

  def("folder", "File Folder", "Clean & simple, left-aligned", 60, async ({ w, h, mm, E }) => [
    E.makeText("Taxes", { font: "Inter", weight: 700, align: "left", role: "title", region: R(mm(3), mm(3), w - mm(6), h * 0.5) }),
    E.makeShape("line", { w: w - mm(6), h: mm(0.5), at: { x: w / 2, y: h * 0.62 } }),
    E.makeText("2026 · Receipts", { font: "Space Mono", align: "left", role: "subtitle", region: R(mm(3), h * 0.68, w - mm(6), h * 0.24) }),
  ]);

  def("wifi", "Guest Wi-Fi", "Scan to join — great on the fridge", 90, async ({ w, h, mm, E }) => {
    const p = mm(2);
    const q = h - 2 * p;
    const leftW = w - q - mm(7);
    const isz = h * 0.3;
    return [
      E.makeText("Guest Wi-Fi", { font: "Poppins", weight: 700, role: "title", region: R(mm(3), mm(4), leftW, h * 0.42) }),
      await E.makeIcon("wifi", { size: isz, at: { x: mm(3) + isz / 2, y: h * 0.74 }, role: "icon" }),
      E.makeText("Scan me!", { font: "Caveat", weight: 700, role: "subtitle", region: R(mm(5) + isz, h * 0.56, leftW - isz - mm(3), h * 0.36) }),
      { qr: Gen.wifiString({ ssid: "MyNetwork", password: "password123" }), size: q, at: { x: w - p - q / 2, y: h / 2 }, role: "qr", form: "wifi" },
    ];
  }, { tags: "qr" });

  def("blank", "Big Text", "Just one big word", 50, async ({ w, h, mm, E }) => [
    E.makeText("Batteries", { font: "Fredoka", weight: 700, role: "title", region: R(mm(3), mm(3), w - mm(6), h - mm(6)) }),
  ]);

  /** Build all objects for a template on the given editor. */
  async function apply(tpl) {
    Ed.loading = true;
    Ed.st.orientation = tpl.orientation;
    Ed.st.lengthMm = tpl.lengthMm;
    Ed.resize();
    const { w, h } = Ed.labelSize();
    const specs = await tpl.build({ w, h, mm: Ed.mm, E: Ed });
    Ed.canvas.clear();
    for (const s of specs) {
      if (!s) continue;
      if (s.qr !== undefined) Ed.addQR(s.qr, { size: s.size, at: s.at, role: s.role, form: s.form });
      else if (s.barcode !== undefined) Ed.addBarcode(s.barcode, s);
      else Ed.canvas.add(s);
    }
    Ed.canvas.discardActiveObject();
    Ed.st.name = tpl.name;
    Ed.loading = false;
    Ed.canvas.requestRenderAll();
    Ed.snapshot();
  }

  return { list: T, apply };
})();
