// The label canvas: fabric.js setup, object factory, history, snapping, export.
window.Ed = (() => {
  const PROPS = ["ll", "snapAngle", "strokeUniform", "lockMovementX", "lockMovementY", "lockScalingX",
    "lockScalingY", "lockRotation", "selectable", "evented", "imageSmoothing", "charSpacing", "lineHeight"];
  const listeners = {};
  const on = (ev, fn) => ((listeners[ev] ||= []).push(fn));
  const emit = (ev, ...a) => (listeners[ev] || []).forEach((fn) => fn(...a));

  const st = {
    printer: CATALOG.PRINTERS[0],
    lengthMm: 70,
    orientation: "strip", // strip = text runs along the roll; tag = across
    paperId: "white-sticker",
    name: "Untitled label",
    zoom: 2,
    userZoom: 1,
  };
  let cv; // fabric.Canvas
  let loading = false;
  let exporting = false;
  let guides = [];
  const undo = [];
  const redo = [];

  // ---------- geometry ----------
  const mm = (v) => Math.round(v * st.printer.dpmm);
  function labelSize() {
    const across = st.printer.dots;
    const along = mm(st.lengthMm);
    return st.orientation === "strip" ? { w: along, h: across } : { w: across, h: along };
  }
  const SAFE_MM = 1.5;

  // ---------- setup ----------
  function init(el) {
    Object.assign(fabric.Object.prototype, {
      transparentCorners: false, cornerStyle: "circle", cornerSize: 11, cornerColor: "#ffffff",
      cornerStrokeColor: "#7c5cff", borderColor: "#7c5cff", borderScaleFactor: 2, padding: 3,
      borderDashArray: null,
    });
    fabric.Object.prototype.controls.mtr.offsetY = -28;
    cv = new fabric.Canvas(el, {
      preserveObjectStacking: true, backgroundColor: null, selectionColor: "rgba(124,92,255,.12)",
      selectionBorderColor: "#7c5cff", selectionLineWidth: 1.5, stopContextMenu: true, fireRightClick: true,
      enableRetinaScaling: true, targetFindTolerance: 6,
    });
    cv.on("selection:created", () => emit("selection"));
    cv.on("selection:updated", () => emit("selection"));
    cv.on("selection:cleared", () => emit("selection"));
    cv.on("object:modified", (e) => { normalize(e.target); changed(); emit("selection"); });
    cv.on("object:added", () => changed());
    cv.on("object:removed", () => changed());
    cv.on("text:changed", () => { changed(); emit("textchange"); });
    cv.on("object:moving", snapMove);
    cv.on("mouse:up", () => { if (guides.length) { guides = []; cv.requestRenderAll(); } });
    cv.on("after:render", (e) => drawGuides(e.ctx));
    resize();
  }

  // ---------- size / zoom ----------
  function fitZoom() {
    const stage = $("#stage");
    const { w, h: hh } = labelSize();
    const pad = st.orientation === "strip" ? 2 * mm(2.5) : 0;
    const padW = st.orientation === "tag" ? 2 * mm(2.5) : 0;
    const zw = (stage.clientWidth - 140) / (w + padW);
    const zh = (stage.clientHeight - 170) / (hh + pad);
    return clamp(Math.min(zw, zh), 0.25, 4);
  }
  function resize() {
    if (!cv) return;
    const { w, h: hh } = labelSize();
    st.zoom = fitZoom() * st.userZoom;
    cv.setDimensions({ width: Math.round(w * st.zoom), height: Math.round(hh * st.zoom) });
    cv.setZoom(st.zoom);
    cv.calcOffset();
    cv.requestRenderAll();
    emit("size");
  }
  function setZoom(z) { st.userZoom = clamp(z, 0.3, 4); resize(); }

  function setLength(lengthMm) {
    st.lengthMm = clamp(Math.round(lengthMm), 12, 400);
    resize();
    keepInside();
    changed();
  }
  function setOrientation(o) {
    if (o === st.orientation) return;
    const before = labelSize();
    st.orientation = o;
    const after = labelSize();
    // keep objects roughly centred
    cv.getObjects().forEach((ob) => {
      const c = ob.getCenterPoint();
      ob.setPositionByOrigin(new fabric.Point(c.x / before.w * after.w, c.y / before.h * after.h), "center", "center");
      ob.setCoords();
    });
    resize();
    keepInside();
    changed();
  }
  function setPaper(id) { st.paperId = id; emit("size"); changed(); }
  function setPrinter(id) {
    const p = CATALOG.PRINTERS.find((x) => x.id === id) || CATALOG.PRINTERS[0];
    if (p.id === st.printer.id) return;
    const k = p.dpmm / st.printer.dpmm;
    st.printer = p;
    cv.getObjects().forEach((ob) => {
      ob.set({ left: ob.left * k, top: ob.top * k, scaleX: ob.scaleX * k, scaleY: ob.scaleY * k });
      normalize(ob);
      ob.setCoords();
    });
    resize();
    changed();
  }
  function keepInside() {
    const { w, h: hh } = labelSize();
    cv.getObjects().forEach((ob) => {
      const c = ob.getCenterPoint();
      if (c.x > w || c.y > hh) {
        ob.setPositionByOrigin(new fabric.Point(Math.min(c.x, w * 0.8), Math.min(c.y, hh * 0.8)), "center", "center");
        ob.setCoords();
      }
    });
    cv.requestRenderAll();
  }

  // ---------- snapping ----------
  function snapMove(e) {
    const ob = e.target;
    const { w, h: hh } = labelSize();
    const tol = 7 / st.zoom;
    const safe = mm(SAFE_MM);
    const br = ob.getBoundingRect(true, true);
    const c = ob.getCenterPoint();
    guides = [];
    let dx = 0, dy = 0;
    const xs = [[c.x, w / 2, "v", w / 2], [br.left, safe, "v", safe], [br.left + br.width, w - safe, "v", w - safe]];
    const ys = [[c.y, hh / 2, "h", hh / 2], [br.top, safe, "h", safe], [br.top + br.height, hh - safe, "h", hh - safe]];
    for (const [val, target, dir, at] of xs) if (!dx && Math.abs(val - target) < tol) { dx = target - val; guides.push([dir, at]); }
    for (const [val, target, dir, at] of ys) if (!dy && Math.abs(val - target) < tol) { dy = target - val; guides.push([dir, at]); }
    if (dx || dy) ob.set({ left: ob.left + dx, top: ob.top + dy });
  }
  function drawGuides(ctx) {
    if (exporting || !guides.length) return;
    const { w, h: hh } = labelSize();
    ctx.save();
    ctx.setTransform(st.zoom * (cv.getRetinaScaling ? cv.getRetinaScaling() : 1), 0, 0, st.zoom * (cv.getRetinaScaling ? cv.getRetinaScaling() : 1), 0, 0);
    ctx.strokeStyle = "#ff4fa3";
    ctx.lineWidth = 1.2 / st.zoom;
    ctx.setLineDash([5 / st.zoom, 4 / st.zoom]);
    for (const [dir, at] of guides) {
      ctx.beginPath();
      if (dir === "v") { ctx.moveTo(at, 0); ctx.lineTo(at, hh); } else { ctx.moveTo(0, at); ctx.lineTo(w, at); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- normalisation after transforms ----------
  function normalize(ob) {
    if (!ob || !ob.ll) return;
    const k = ob.ll.kind;
    if (k === "text" && ob.ll.region) {
      if (Math.abs(ob.scaleY - 1) > 1e-3 || Math.abs(ob.scaleX - 1) > 1e-3) ob.ll.region = null; // user sized it by hand
      else {
        const c = ob.getCenterPoint();
        const r = ob.ll.region;
        ob.ll.region = { ...r, x: c.x - r.w / 2, y: c.y - r.h / 2 };
      }
    }
    if (k === "text" && (Math.abs(ob.scaleY - 1) > 1e-3)) {
      const s = ob.scaleY;
      ob.set({ fontSize: Math.max(4, ob.fontSize * s), scaleX: ob.scaleX / s, scaleY: 1 });
      if (Math.abs(ob.scaleX - 1) < 0.02) ob.scaleX = 1;
      ob.initDimensions && ob.initDimensions();
      ob.setCoords();
    }
    if ((k === "qr" || k === "barcode" || k === "image") && (Math.abs(ob.scaleX - 1) > 1e-3 || Math.abs(ob.scaleY - 1) > 1e-3)) {
      if (k === "qr") ob.ll.size = Math.round(ob.width * Math.max(ob.scaleX, ob.scaleY));
      if (k === "barcode") {
        ob.ll.module = clamp(Math.round(ob.ll.module * ob.scaleX), 1, 8);
        ob.ll.height = clamp(Math.round(ob.ll.height * ob.scaleY), 16, 2000);
      }
      if (k === "image") { ob.ll.w = Math.round(ob.width * ob.scaleX); ob.ll.h = Math.round(ob.height * ob.scaleY); }
      ob.set({ scaleX: 1, scaleY: 1 });
      rebuildRaster(ob);
    }
    if (k === "qr" || k === "barcode" || k === "image") pixelSnap(ob);
  }
  function pixelSnap(ob) {
    const c = ob.getCenterPoint();
    const ox = (ob.width % 2) / 2, oy = (ob.height % 2) / 2;
    const swap = Math.round(ob.angle / 90) % 2 !== 0;
    const nx = Math.round(c.x - (swap ? oy : ox)) + (swap ? oy : ox);
    const ny = Math.round(c.y - (swap ? ox : oy)) + (swap ? ox : oy);
    ob.setPositionByOrigin(new fabric.Point(nx, ny), "center", "center");
    ob.setCoords();
  }

  // ---------- factories ----------
  const centerOf = () => { const { w, h: hh } = labelSize(); return { x: w / 2, y: hh / 2 }; };
  function place(ob, at) {
    const c = at || centerOf();
    ob.set({ originX: "center", originY: "center", left: c.x, top: c.y });
    return ob;
  }
  function add(ob, select = true) {
    cv.add(ob);
    if (select) cv.setActiveObject(ob);
    ob.setCoords();
    cv.requestRenderAll();
    return ob;
  }

  function makeText(text, o = {}) {
    const t = new fabric.IText(text, {
      fontFamily: o.font || "Fredoka", fontSize: o.size || mm(9), fontWeight: o.weight || 400,
      fontStyle: o.italic ? "italic" : "normal", underline: !!o.underline,
      fill: o.invert ? "#ffffff" : "#000000", backgroundColor: o.invert ? "#000000" : "",
      textAlign: o.align || "center", lineHeight: o.lineHeight || 1.05, charSpacing: o.spacing || 0,
      stroke: o.outline ? "#000000" : null, strokeWidth: o.outline || 0, paintFirst: "stroke",
      editingBorderColor: "#ff4fa3", cursorColor: "#ff4fa3",
      ll: { kind: "text", role: o.role || null, region: o.region || null, invert: !!o.invert },
    });
    place(t, o.at);
    if (o.angle) t.rotate(o.angle);
    if (o.region) fitText(t, o.region);
    return t;
  }
  function addText(text = "Double-click me", o = {}) { return add(makeText(text, o)); }

  /** Biggest font size that fits text into region {x,y,w,h} (label px). Centres it there. */
  function fitText(t, region, { maxSize = 400 } = {}) {
    if (!region) return;
    let lo = 4, hi = maxSize;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      t.set({ fontSize: mid });
      t.initDimensions();
      const fits = t.width * t.scaleX <= region.w && t.height <= region.h;
      if (fits) lo = mid; else hi = mid;
    }
    t.set({ fontSize: Math.floor(lo) });
    t.initDimensions();
    t.ll.region = region;
    t.setPositionByOrigin(new fabric.Point(region.x + region.w / 2, region.y + region.h / 2), "center", "center");
    t.setCoords();
  }

  function makeIcon(name, o = {}) {
    return new Promise((res) => {
      const svg = Gen.iconSVG(name, { filled: o.filled, stroke: o.stroke || 2 });
      if (!svg) return res(null);
      fabric.loadSVGFromString(svg, (objs, opts) => {
        const g = fabric.util.groupSVGElements(objs, opts);
        const target = o.size || mm(14);
        const s = target / Math.max(g.width, g.height);
        g.set({ scaleX: s, scaleY: s, ll: { kind: "icon", name, filled: !!o.filled, stroke: o.stroke || 2, role: o.role || null } });
        place(g, o.at);
        if (o.angle) g.rotate(o.angle);
        res(g);
      });
    });
  }
  async function addIcon(name, o) { const g = await makeIcon(name, o); return g && add(g); }
  async function rebuildIcon(ob) {
    const g = await makeIcon(ob.ll.name, { filled: ob.ll.filled, stroke: ob.ll.stroke, role: ob.ll.role });
    if (!g) return;
    const was = Math.max(ob.width * ob.scaleX, ob.height * ob.scaleY);
    const k = was / Math.max(g.width, g.height);
    g.set({ scaleX: k, scaleY: k, angle: ob.angle, flipX: ob.flipX, flipY: ob.flipY });
    g.setPositionByOrigin(ob.getCenterPoint(), "center", "center");
    const i = cv.getObjects().indexOf(ob);
    loading = true;
    cv.remove(ob);
    cv.insertAt(g, i);
    loading = false;
    cv.setActiveObject(g);
    g.setCoords();
    cv.requestRenderAll();
    changed();
    return g;
  }

  /** Raster kinds: element is regenerated from ll params at exact dot size. */
  function rasterFor(ll, vars) {
    const sub = (s) => substitute(s, vars);
    if (ll.kind === "qr") return Gen.qr(sub(ll.data), { ecl: ll.ecl, target: ll.size, quiet: ll.quiet ?? 1, invert: ll.invert }).canvas;
    if (ll.kind === "barcode") return Gen.barcode(sub(ll.data), ll);
    if (ll.kind === "image") return Gen.photo(ll._img, ll.w, ll.h, ll);
    return null;
  }
  function makeRaster(ll, at) {
    const el = rasterFor(ll);
    const img = new fabric.Image(el, { imageSmoothing: false, ll, snapAngle: 90 });
    if (ll.kind === "image") img.snapAngle = 0;
    place(img, at);
    pixelSnap(img);
    return img;
  }
  function rebuildRaster(ob, vars) {
    const c = ob.getCenterPoint();
    let el;
    try { el = rasterFor(ob.ll, vars); } catch (err) { if (!vars) toast(err.message, "err"); return false; }
    ob.setElement(el);
    ob.set({ width: el.width, height: el.height, cropX: 0, cropY: 0, imageSmoothing: false });
    ob.setPositionByOrigin(c, "center", "center");
    if (!vars) pixelSnap(ob);
    ob.setCoords();
    (ob.canvas || cv).requestRenderAll();
    return true;
  }
  function addQR(data, o = {}) {
    return add(makeRaster({ kind: "qr", data, ecl: o.ecl || "M", size: o.size || mm(24), quiet: 1, qtype: o.qtype || "text", role: o.role || null, form: o.form || null }, o.at));
  }
  function addBarcode(data, o = {}) {
    const ll = { kind: "barcode", data, format: o.format || "CODE128", module: o.module || 2, height: o.height || mm(10), showText: o.showText !== false, fontSize: o.fontSize || mm(2.8), role: o.role || null };
    try { return add(makeRaster(ll, o.at)); } catch (err) { toast(err.message, "err"); return null; }
  }
  async function addImage(dataURL, o = {}) {
    const src = await Gen.shrinkDataURL(dataURL);
    const im = await Gen.loadImage(src);
    const { w, h: hh } = labelSize();
    const s = Math.min((w * 0.6) / im.width, (hh * 0.85) / im.height);
    const ll = { kind: "image", src, _img: im, w: Math.round(im.width * s), h: Math.round(im.height * s), mode: o.mode || "dither", brightness: 0, contrast: 0, threshold: 128, invert: false, transparent: false };
    return add(makeRaster(ll, o.at));
  }

  function makeShape(type, o = {}) {
    const { w, h: hh } = labelSize();
    const sw = o.strokeWidth ?? mm(0.6);
    const base = { fill: o.fill ?? "", stroke: "#000", strokeWidth: sw, strokeUniform: true, ll: { kind: "shape", shape: type, role: o.role || null } };
    let ob;
    switch (type) {
      case "rect": ob = new fabric.Rect({ ...base, width: o.w || mm(20), height: o.h || mm(12), rx: o.r ?? 0, ry: o.r ?? 0 }); break;
      case "rounded": ob = new fabric.Rect({ ...base, width: o.w || mm(20), height: o.h || mm(12), rx: o.r ?? mm(2.5), ry: o.r ?? mm(2.5) }); break;
      case "circle": ob = new fabric.Ellipse({ ...base, rx: o.rx || mm(7), ry: o.ry || mm(7) }); break;
      case "triangle": ob = new fabric.Triangle({ ...base, width: mm(14), height: mm(12) }); break;
      case "line": ob = new fabric.Rect({ ...base, width: o.w || mm(30), height: o.h || Math.max(2, sw), fill: "#000", strokeWidth: 0 }); break;
      case "star": {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? mm(3.2) : mm(7.5), a = (Math.PI / 5) * i - Math.PI / 2;
          pts.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
        }
        ob = new fabric.Polygon(pts, { ...base, strokeLineJoin: "round" });
        break;
      }
      case "frame": case "frame-double": case "frame-dashed": {
        const inset = o.inset ?? mm(1.5);
        const rr = o.r ?? mm(2.5);
        ob = new fabric.Rect({ ...base, width: w - 2 * inset - sw, height: hh - 2 * inset - sw, rx: rr, ry: rr,
          strokeWidth: type === "frame-double" ? Math.max(2, mm(0.4)) : sw, strokeDashArray: type === "frame-dashed" ? [mm(2), mm(1.4)] : null });
        if (type === "frame-double") {
          const g2 = mm(1.2);
          const inner = new fabric.Rect({ ...base, width: ob.width - 2 * g2, height: ob.height - 2 * g2, rx: Math.max(0, rr - g2), ry: Math.max(0, rr - g2), strokeWidth: Math.max(2, mm(0.4)), originX: "center", originY: "center", left: 0, top: 0 });
          ob.set({ originX: "center", originY: "center", left: 0, top: 0 });
          ob = new fabric.Group([ob, inner], { ll: { kind: "shape", shape: type, role: o.role || null } });
        }
        break;
      }
      default: return null;
    }
    place(ob, o.at);
    return ob;
  }
  function addShape(type, o) { const ob = makeShape(type, o); return ob && add(ob); }

  // ---------- selection ops ----------
  const active = () => cv.getActiveObject();
  function remove() {
    const objs = cv.getActiveObjects();
    if (!objs.length) return;
    if (active().isEditing) return;
    cv.discardActiveObject();
    objs.forEach((o) => cv.remove(o));
    cv.requestRenderAll();
  }
  function duplicate() {
    const ob = active();
    if (!ob) return;
    ob.clone((cl) => {
      cv.discardActiveObject();
      cl.set({ left: cl.left + mm(3), top: cl.top + mm(3) });
      if (cl.type === "activeSelection") {
        cl.canvas = cv;
        cl.forEachObject((o) => { reviveRaster(o, cv.getObjects()); cv.add(o); });
        cl.setCoords();
      } else {
        reviveRaster(cl, [ob]);
        cv.add(cl);
      }
      cv.setActiveObject(cl);
      cv.requestRenderAll();
    }, PROPS);
  }
  function reviveRaster(o) { if (o.ll && o.ll.kind === "image" && !o.ll._img) attachImg(o); }
  async function attachImg(o) { o.ll._img = await Gen.loadImage(o.ll.src); }

  function align(how) {
    const ob = active();
    if (!ob) return;
    const { w, h: hh } = labelSize();
    const safe = mm(SAFE_MM);
    const br = ob.getBoundingRect(true, true);
    const c = ob.getCenterPoint();
    let x = c.x, y = c.y;
    if (how === "left") x = safe + br.width / 2;
    if (how === "hcenter") x = w / 2;
    if (how === "right") x = w - safe - br.width / 2;
    if (how === "top") y = safe + br.height / 2;
    if (how === "vcenter") y = hh / 2;
    if (how === "bottom") y = hh - safe - br.height / 2;
    ob.setPositionByOrigin(new fabric.Point(x + (c.x - (br.left + br.width / 2)), y + (c.y - (br.top + br.height / 2))), "center", "center");
    ob.setCoords();
    cv.requestRenderAll();
    changed();
  }
  function fitToLabel() {
    const ob = active();
    if (!ob) return;
    const { w, h: hh } = labelSize();
    const pad = mm(2.5);
    if (ob.ll?.kind === "text") return fitText(ob, { x: pad, y: pad, w: w - 2 * pad, h: hh - 2 * pad }), cv.requestRenderAll(), changed();
    const br = ob.getBoundingRect(true, true);
    const s = Math.min((w - 2 * pad) / br.width, (hh - 2 * pad) / br.height);
    ob.set({ scaleX: ob.scaleX * s, scaleY: ob.scaleY * s });
    ob.setPositionByOrigin(new fabric.Point(w / 2, hh / 2), "center", "center");
    normalize(ob);
    ob.setCoords();
    cv.requestRenderAll();
    changed();
  }
  function layer(how) {
    const ob = active();
    if (!ob) return;
    ({ up: () => cv.bringForward(ob), down: () => cv.sendBackwards(ob), top: () => cv.bringToFront(ob), bottom: () => cv.sendToBack(ob) })[how]();
    cv.requestRenderAll();
    changed();
  }
  function nudge(dx, dy) {
    const ob = active();
    if (!ob || ob.isEditing) return false;
    ob.set({ left: ob.left + dx, top: ob.top + dy });
    ob.setCoords();
    cv.requestRenderAll();
    changedSoon();
    return true;
  }

  // ---------- document / history ----------
  function toDoc() {
    const json = cv.toJSON(PROPS);
    json.objects.forEach(stripRuntime);
    return { app: "labellab", version: 1, name: st.name, printer: st.printer.id, lengthMm: st.lengthMm, orientation: st.orientation, paperId: st.paperId, fabric: json };
  }
  function stripRuntime(o) {
    if (o.ll) { o.ll = { ...o.ll }; delete o.ll._img; }
    if (o.ll && o.ll.kind === "image") o.src = ""; // regenerated from ll.src
    (o.objects || []).forEach(stripRuntime);
  }
  async function prepJSON(json) {
    // restore raster elements from their parameters
    const objs = json.objects || [];
    for (const o of objs) {
      if (!o.ll) continue;
      if (o.ll.kind === "image") o.ll._img = await Gen.loadImage(o.ll.src);
      if (["qr", "barcode", "image"].includes(o.ll.kind)) {
        try { o.src = rasterFor(o.ll).toDataURL(); } catch { /* keep old */ }
      }
    }
    return json;
  }
  async function loadDoc(doc, { record = true } = {}) {
    loading = true;
    st.printer = CATALOG.PRINTERS.find((p) => p.id === doc.printer) || st.printer;
    st.lengthMm = doc.lengthMm || 70;
    st.orientation = doc.orientation || "strip";
    st.paperId = doc.paperId || st.paperId;
    st.name = doc.name || "Untitled label";
    const json = await prepJSON(structuredClone(doc.fabric || { objects: [] }));
    await new Promise((res) => cv.loadFromJSON(json, res, (o, ob) => {
      if (ob.ll && ["qr", "barcode", "image"].includes(ob.ll.kind)) ob.imageSmoothing = false;
      if (ob.ll && ob.ll.kind === "image") ob.ll._img = (json.objects.find((x) => x.ll && x.ll.src === ob.ll.src) || {}).ll?._img;
    }));
    cv.discardActiveObject();
    loading = false;
    resize();
    cv.requestRenderAll();
    emit("doc");
    if (record) snapshot();
  }
  function clear() {
    loading = true;
    cv.clear();
    cv.backgroundColor = null;
    loading = false;
    changed();
  }

  let lastSnap = "";
  function snapshot() {
    const s = JSON.stringify(toDoc());
    if (s === lastSnap) return;
    if (lastSnap) { undo.push(lastSnap); if (undo.length > 80) undo.shift(); }
    redo.length = 0;
    lastSnap = s;
    try { localStorage.setItem("labellab.autosave", s); } catch { /* full */ }
    emit("history");
  }
  const changedSoon = debounce(snapshot, 300);
  function changed() { if (!loading) { changedSoon(); emit("changed"); } }
  async function undoStep() {
    snapshot(); // flush any pending (debounced) change first
    if (!undo.length) return;
    redo.push(lastSnap);
    lastSnap = undo.pop();
    await loadDoc(JSON.parse(lastSnap), { record: false });
    emit("history");
  }
  async function redoStep() {
    if (!redo.length) return;
    undo.push(lastSnap);
    lastSnap = redo.pop();
    await loadDoc(JSON.parse(lastSnap), { record: false });
    emit("history");
  }

  // ---------- export ----------
  function substitute(s, vars) {
    if (typeof s !== "string") return s;
    const v = { date: todayStr(), n: "1", ...(vars || {}) };
    return s.replace(/\{\{\s*([\w]+)\s*\}\}/g, (m, k) => (k in v ? v[k] : m));
  }
  /** Render the current design (optionally with batch variables) to a 1:1 canvas on white. */
  async function renderLabel(vars) {
    const { w, h: hh } = labelSize();
    const sc = new fabric.StaticCanvas(null, { width: w, height: hh, backgroundColor: "#ffffff", enableRetinaScaling: false });
    const json = cv.toJSON(PROPS);
    // keep live image elements (avoid re-decoding)
    const live = cv.getObjects();
    json.objects.forEach((o, i) => { if (o.ll && live[i].ll) o.ll._img = live[i].ll._img; });
    await new Promise((res) => sc.loadFromJSON(json, res));
    for (const ob of sc.getObjects()) {
      if (ob.type === "i-text" || ob.type === "text" || ob.type === "textbox") {
        const t = substitute(ob.text, vars);
        if (t !== ob.text) {
          ob.set({ text: t });
          ob.initDimensions();
          if (ob.ll && ob.ll.region) fitText(ob, ob.ll.region);
        }
      }
      if (ob.ll && ["qr", "barcode"].includes(ob.ll.kind)) {
        ob.imageSmoothing = false;
        if (vars && /\{\{/.test(ob.ll.data)) rebuildRaster(ob, vars);
      }
      if (ob.ll && ob.ll.kind === "image") ob.imageSmoothing = false;
    }
    sc.renderAll();
    const out = sc.toCanvasElement(1);
    sc.dispose();
    return out;
  }
  function thumbnail(max = 260) {
    exporting = true;
    const was = cv.getActiveObject();
    cv.discardActiveObject();
    const { w } = labelSize();
    const url = cv.toDataURL({ format: "png", multiplier: Math.min(1, max / w) / st.zoom });
    if (was) cv.setActiveObject(was);
    exporting = false;
    cv.requestRenderAll();
    return url;
  }

  return {
    st, on, init, resize, setZoom, setLength, setOrientation, setPaper, setPrinter, labelSize, mm,
    get canvas() { return cv; }, active, addText, makeText, fitText, addIcon, makeIcon, rebuildIcon,
    addQR, addBarcode, addImage, addShape, makeShape, rebuildRaster, remove, duplicate, align, fitToLabel,
    layer, nudge, toDoc, loadDoc, clear, snapshot, changed, undo: undoStep, redo: redoStep,
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0, renderLabel, thumbnail, substitute, SAFE_MM,
    set loading(v) { loading = v; },
  };
})();
