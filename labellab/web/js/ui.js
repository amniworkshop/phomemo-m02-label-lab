// Label Lab UI: panels, properties, printing, persistence.
(async function main() {
  const S = {
    panel: "quick",
    ports: [],
    port: null,
    info: null,
    settings: {
      mode: "simple", printerId: "m02", port: null, density: 0, feedMm: 4, gapMm: 3, cutMarks: true, flip: false,
      clipStyle: "outline", lastPaper: "white-sticker",
    },
  };
  const mm = (v) => Ed.mm(v);
  const FAV_FONTS = [
    ["Bebas Neue", 400], ["Fredoka", 700], ["Luckiest Guy", 400], ["Pacifico", 400],
    ["Permanent Marker", 400], ["Cinzel", 700], ["Archivo Black", 400], ["Press Start 2P", 400],
  ];

  // ---------- boot ----------
  $("#logo").innerHTML = ti("tag", { size: 22, stroke: 2.2 });
  $("#printIco").innerHTML = ti("printer", { size: 20 });
  for (const [id, ic] of [["btnNew", "file-plus"], ["btnOpen", "folder-open"], ["btnSave", "device-floppy"], ["btnUndo", "arrow-back-up"], ["btnRedo", "arrow-forward-up"], ["zoomIn", "zoom-in"], ["zoomOut", "zoom-out"]])
    $("#" + id).innerHTML = ti(ic);

  await Promise.all(FONT_LIST.flatMap((f) => f.weights.map((w) => document.fonts.load(`${w} 24px "${f.family}"`).catch(() => null))));
  await document.fonts.ready;
  fabric.util.clearFabricFontCache && fabric.util.clearFabricFontCache();

  const B = await backendReady;
  try { Object.assign(S.settings, await B.getSettings()); } catch { /* first run */ }
  const saveSettings = debounce(() => B.saveSettings(S.settings), 400);

  Ed.st.printer = CATALOG.PRINTERS.find((p) => p.id === S.settings.printerId) || CATALOG.PRINTERS[0];
  Ed.st.paperId = S.settings.lastPaper || "white-sticker";
  Ed.init($("#c"));

  // ---------- mode ----------
  function setMode(m) {
    S.settings.mode = m;
    document.body.classList.toggle("simple", m === "simple");
    document.body.classList.toggle("pro", m === "pro");
    $$("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
    const p = PANELS.find((x) => x.id === S.panel);
    if (p && p.pro && m === "simple") S.panel = "quick";
    renderRail(); renderDrawer(); renderProps(); renderLabelbar(); renderFoot();
    saveSettings();
  }
  $$("#modeSeg button").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

  // ---------- small control builders ----------
  const section = (title, ...kids) => h("div.section", title ? h("label", title) : null, ...kids);
  function slider(value, min, max, step, onInput, fmt = (v) => v) {
    const val = h("span.val", fmt(value));
    const inp = h("input", { type: "range", min, max, step, value, oninput: () => { val.textContent = fmt(+inp.value); onInput(+inp.value); }, onchange: () => Ed.changed() });
    return h("div.range", inp, val);
  }
  function toggle(label, value, onChange, hint) {
    const sw = h("button.switch" + (value ? ".on" : ""), { onclick: () => { sw.classList.toggle("on"); onChange(sw.classList.contains("on")); } });
    return h("div", h("div.toggle-row", h("span", label), sw), hint ? h("div.hint", hint) : null);
  }
  function seg(options, value, onChange, cls = "chips") {
    const wrap = h("div." + cls);
    options.forEach(([v, label, ic]) => wrap.append(h(cls === "chips" ? "button.chip" : "button.tbtn", {
      class: (cls === "chips" ? "chip" : "tbtn") + (v === value ? " on" : ""), title: typeof label === "string" ? label : "",
      onclick: (e) => { $$(":scope > button", wrap).forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); onChange(v); },
      html: ic ? ti(ic, { size: 18 }) + (cls === "chips" ? " " + label : "") : label,
    })));
    return wrap;
  }
  function numBox(prefix, value, onChange, step = 0.5) {
    const inp = h("input", { value: step >= 1 ? Math.round(+value) : (+value).toFixed(1), type: "number", step, onchange: () => onChange(parseFloat(inp.value) || 0) });
    return h("div.num", h("span", prefix), inp);
  }
  function fontButton(current, onPick) {
    const b = h("button.btn.block", { style: { justifyContent: "space-between", fontFamily: `"${current}"`, fontSize: "17px" } },
      h("span", current), h("span.ico", { html: ti("chevron-down", { size: 16 }) }));
    b.onclick = () => popover(b, () => fontList(current, (f) => { closePop(); onPick(f); }), "font-pop");
    return b;
  }
  function fontList(current, onPick, sample) {
    const wrap = h("div.font-list");
    let cat = "";
    for (const f of FONT_LIST) {
      if (f.category !== cat) { cat = f.category; wrap.append(h("div.font-cat", cat)); }
      wrap.append(h("button.font-item" + (f.family === current ? ".on" : ""), {
        style: { fontFamily: `"${f.family}"`, fontWeight: f.weights.includes(700) ? 700 : f.weights[f.weights.length - 1] > 400 ? f.weights[f.weights.length - 1] : 400, fontSize: f.family === "Press Start 2P" ? "14px" : "22px" },
        onclick: () => onPick(f.family),
      }, sample || f.family, sample ? h("small", f.family) : null));
    }
    return wrap;
  }

  let popEl = null;
  function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
  function popover(anchor, build, cls = "") {
    closePop();
    const r = anchor.getBoundingClientRect();
    popEl = h("div.pop" + (cls ? "." + cls : ""), build());
    document.body.append(popEl);
    const pr = popEl.getBoundingClientRect();
    popEl.style.left = clamp(r.left, 8, innerWidth - pr.width - 8) + "px";
    popEl.style.top = (r.bottom + 6 + pr.height > innerHeight ? Math.max(8, r.top - pr.height - 6) : r.bottom + 6) + "px";
    setTimeout(() => document.addEventListener("mousedown", function off(e) {
      if (popEl && !popEl.contains(e.target)) { closePop(); document.removeEventListener("mousedown", off); }
    }), 0);
  }

  // ---------- rail & drawers ----------
  const PANELS = [
    { id: "quick", name: "Quick", icon: "bolt", c: "#ffb547", render: panelQuick },
    { id: "templates", name: "Templates", icon: "layout-grid", c: "#9b85ff", render: panelTemplates },
    { id: "text", name: "Text", icon: "typography", c: "#ff4fa3", render: panelText },
    { id: "clipart", name: "Clipart", icon: "mood-smile", c: "#3ee0b5", render: panelClipart },
    { id: "qr", name: "QR Code", icon: "qrcode", c: "#4fb3ff", render: panelQR },
    { id: "barcode", name: "Barcode", icon: "barcode", c: "#a3e635", render: panelBarcode },
    { id: "shapes", name: "Shapes", icon: "shape", c: "#f472b6", render: panelShapes },
    { id: "image", name: "Picture", icon: "photo", c: "#fbbf24", render: panelImage },
    { sep: true, pro: true },
    { id: "batch", name: "Batch", icon: "stack-2", c: "#22d3ee", render: panelBatch, pro: true },
    { id: "layers", name: "Layers", icon: "stack", c: "#c084fc", render: panelLayers, pro: true },
  ];
  function renderRail() {
    const rail = $("#rail");
    rail.innerHTML = "";
    for (const p of PANELS) {
      if (p.sep) { rail.append(h("div.rail-sep" + (p.pro ? ".pro-only" : ""))); continue; }
      rail.append(h("button.rail-btn" + (p.id === S.panel ? ".on" : "") + (p.pro ? ".pro-only" : ""), {
        style: { "--c": p.c }, title: p.name,
        onclick: () => { S.panel = S.panel === p.id && S.settings.mode === "pro" ? null : p.id; renderRail(); renderDrawer(); },
      }, h("span.tile", { html: ti(p.icon, { size: 22 }) }), p.name));
    }
  }
  function renderDrawer() {
    const d = $("#drawer");
    const p = PANELS.find((x) => x.id === S.panel);
    d.classList.toggle("closed", !p);
    if (!p) { Ed.resize(); return; }
    const keep = d.scrollTop;
    d.innerHTML = "";
    d.append(p.render());
    d.scrollTop = keep;
    requestAnimationFrame(() => Ed.resize());
  }
  const refreshDrawerIf = (...ids) => { if (ids.includes(S.panel)) renderDrawer(); };

  // ---------- QUICK ----------
  const byRole = (role) => Ed.canvas.getObjects().find((o) => o.ll && o.ll.role === role);
  let iconIndex = null;
  function searchIcons(q, limit = 60) {
    if (!iconIndex) {
      const curated = new Set(Object.values(CATALOG.ICON_SETS).flat());
      iconIndex = Object.entries(TABLER_ICONS).map(([n, v]) => ({ n, hay: (n.replace(/-/g, " ") + " " + v.t).toLowerCase(), cur: curated.has(n) }));
    }
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^\d+$/.test(w));
    if (!words.length) return [];
    const plural = (w) => (w.endsWith("ies") ? w.slice(0, -3) + "y" : w.endsWith("es") && /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.endsWith("s") ? w.slice(0, -1) : w);
    const scored = [];
    for (const it of iconIndex) {
      let s = 0;
      for (const w0 of words) {
        const w = plural(w0);
        if (it.n === w) s += 10;
        else if (it.n.split("-").includes(w)) s += 6;
        else if (it.n.includes(w)) s += 3;
        else if (it.hay.includes(w)) s += 1.5;
      }
      if (s) scored.push([s + (it.cur ? 2 : 0) - it.n.length / 100 - (/-off$|-x$|-minus$|-plus$|-check$|-up$|-down$|-cancel$|-exclamation$|-question$|-search$|-share$|-star$|-dollar$|-code$|-cog$|-pause$|-pin$|-heart$|-bolt$/.test(it.n) ? 3 : 0), it.n]);
    }
    return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
  }

  function panelQuick() {
    const title = byRole("title");
    const sub = byRole("subtitle");
    const ic = byRole("icon");
    const wrap = h("div",
      h("h2", icon("bolt"), "Quick Label"),
      h("p.sub", "Type it, pick a look, print it. That's it!"));
    if (!title) {
      wrap.append(h("div.tip", icon("bulb"), h("span", "This label doesn't have a main title yet. Pick a starting point:")),
        h("div.section", h("div.btn-grid", { style: { gridTemplateColumns: "1fr 1fr" } },
          ["bin", "toys", "pantry", "blank"].map((id) => {
            const t = Templates.list.find((x) => x.id === id);
            return h("button.btn", { onclick: () => applyTemplate(t) }, t.name);
          }))));
      return wrap;
    }
    const refit = (o) => { if (o.ll.region) Ed.fitText(o, o.ll.region); };
    const tIn = h("textarea.input.big", {
      rows: 2, value: title.text, placeholder: "What's in the bin?", spellcheck: false, style: { resize: "none", fontFamily: `"${title.fontFamily}"` },
      oninput: () => { title.set({ text: tIn.value || " " }); refit(title); Ed.canvas.requestRenderAll(); Ed.changed(); suggest(); $$(".style-card").forEach((c) => (c.textContent = (tIn.value.split(/\s+/)[0] || "Label").slice(0, 10))); },
    });
    wrap.append(h("div.quick-hero", h("label.lbl", "Main text"), tIn,
      sub ? h("div", { style: { marginTop: "12px" } }, h("label.lbl", "Second line"),
        h("input.input", { value: sub.text, spellcheck: false, oninput: (e) => { sub.set({ text: e.target.value || " " }); refit(sub); Ed.canvas.requestRenderAll(); Ed.changed(); } })) : null));
    wrap.append(h("div.hint", "Tip: press ", h("kbd", "Enter"), " for a new line — the text auto-shrinks to fit."));

    // icon suggestions
    const sugBox = h("div.suggest");
    function suggest() {
      sugBox.innerHTML = "";
      let names = searchIcons(tIn.value, 11);
      if (names.length < 11) names = [...new Set([...names, ...CATALOG.ICON_SETS.Storage, ...CATALOG.ICON_SETS.Home])].slice(0, 11);
      for (const n of names)
        sugBox.append(h("button.icon-cell", { title: n, html: ti(n, { size: 22 }), onclick: () => setRoleIcon(n) }));
      sugBox.append(h("button.icon-cell", { title: "Browse all clipart", html: ti("dots", { size: 22 }), onclick: () => { S.panel = "clipart"; renderRail(); renderDrawer(); } }));
    }
    async function setRoleIcon(n) {
      const cur = byRole("icon");
      if (cur) { cur.ll.name = n; await Ed.rebuildIcon(cur); Ed.canvas.discardActiveObject(); Ed.canvas.requestRenderAll(); }
      else {
        const { h: hh } = Ed.labelSize();
        await Ed.addIcon(n, { size: hh * 0.55, role: "icon", at: { x: mm(3) + hh * 0.28, y: hh / 2 } });
      }
    }
    suggest();
    wrap.append(section(ic ? "Pick a picture" : "Add a picture", sugBox,
      ic ? h("button.btn.block", { style: { marginTop: "8px" }, onclick: () => { Ed.canvas.remove(ic); renderDrawer(); } }, icon("x"), "No picture") : null));

    // style cards
    const cards = h("div.style-cards");
    for (const [f, w] of FAV_FONTS) {
      cards.append(h("button.style-card" + (title.fontFamily === f ? ".on" : ""), {
        style: { fontFamily: `"${f}"`, fontWeight: w, fontSize: f === "Press Start 2P" ? "12px" : "21px" },
        onclick: (e) => {
          for (const o of [title]) { o.set({ fontFamily: f, fontWeight: w }); refit(o); }
          tIn.style.fontFamily = `"${f}"`;
          $$(".style-card", cards).forEach((c) => c.classList.remove("on"));
          e.currentTarget.classList.add("on");
          Ed.canvas.requestRenderAll(); Ed.changed();
        },
      }, (title.text.split(/\s+/)[0] || "Label").slice(0, 10)));
    }
    wrap.append(section("Pick a style", cards, h("button.btn.block", { style: { marginTop: "8px" }, onclick: () => { S.panel = "text"; renderRail(); renderDrawer(); } }, icon("typography"), "All 30 fonts…")));

    wrap.append(section("Label length",
      slider(Ed.st.lengthMm, 20, 160, 1, (v) => { Ed.setLength(v); refitRoles(); renderLabelbar(); renderFoot(); }, (v) => v + " mm")));
    wrap.append(h("div.section", h("button.btn.primary.big.block", { onclick: () => doPrint({}) }, icon("printer"), "Print it!")));
    setTimeout(() => { tIn.focus(); tIn.setSelectionRange(tIn.value.length, tIn.value.length); }, 30);
    return wrap;
  }
  // When the length changes, stretch title/subtitle regions so the layout stays nice.
  let lastW = null;
  function refitRoles() {
    const { w } = Ed.labelSize();
    if (lastW && lastW !== w) {
      for (const o of Ed.canvas.getObjects()) {
        const r = o.ll && o.ll.region;
        if (!r) continue;
        if (Ed.st.orientation === "strip") r.w = Math.max(mm(8), r.w + (w - lastW) * (r.w / lastW > 0.25 ? 1 : 0));
        Ed.fitText(o, r);
      }
      // move right-anchored things (QR, right icons) with the edge
      for (const o of Ed.canvas.getObjects()) {
        if (o.ll && !o.ll.region && o.ll.kind !== "shape") {
          const c = o.getCenterPoint();
          if (c.x > lastW * 0.6) { o.setPositionByOrigin(new fabric.Point(c.x + (w - lastW), c.y), "center", "center"); o.setCoords(); }
        }
        if (o.ll && o.ll.kind === "shape" && /frame/.test(o.ll.shape)) {
          const k = (o.width * o.scaleX + (w - lastW)) / (o.width * o.scaleX);
          if (o.type === "group") o.set({ scaleX: o.scaleX * k }); else o.set({ width: o.width + (w - lastW) / o.scaleX });
          o.setPositionByOrigin(new fabric.Point(w / 2, o.getCenterPoint().y), "center", "center");
          o.setCoords();
        }
      }
      Ed.canvas.requestRenderAll();
    }
    lastW = w;
  }

  // ---------- TEMPLATES ----------
  const thumbCache = {};
  async function templateThumb(t) {
    if (thumbCache[t.id]) return thumbCache[t.id];
    const save = { len: Ed.st.lengthMm, o: Ed.st.orientation };
    Ed.st.lengthMm = t.lengthMm; Ed.st.orientation = t.orientation;
    const { w, h: hh } = Ed.labelSize();
    const specs = await t.build({ w, h: hh, mm, E: Ed });
    Ed.st.lengthMm = save.len; Ed.st.orientation = save.o;
    const sc = new fabric.StaticCanvas(null, { width: w, height: hh, backgroundColor: "#fff", enableRetinaScaling: false });
    for (const s of specs) {
      if (!s) continue;
      if (s.qr !== undefined) {
        const q = Gen.qr(s.qr, { target: s.size });
        sc.add(new fabric.Image(q.canvas, { originX: "center", originY: "center", left: s.at.x, top: s.at.y, imageSmoothing: false }));
      } else if (s.barcode !== undefined) {
        const c = Gen.barcode(s.barcode, { format: s.format, module: s.module, height: s.height, fontSize: mm(2.8) });
        sc.add(new fabric.Image(c, { originX: "center", originY: "center", left: s.at.x, top: s.at.y }));
      } else sc.add(s);
    }
    sc.renderAll();
    const url = sc.toDataURL({ multiplier: Math.min(1, 320 / w) });
    sc.dispose();
    return (thumbCache[t.id] = url);
  }
  async function applyTemplate(t) {
    await Templates.apply(t);
    lastW = Ed.labelSize().w;
    renderLabelbar(); renderFoot(); renderProps();
    $("#docName").value = Ed.st.name;
    S.panel = "quick";
    renderRail(); renderDrawer();
    toast(`${t.name} template ready — now make it yours!`, "ok", 2200);
  }
  function panelTemplates() {
    const grid = h("div.tpl-grid");
    for (const t of Templates.list) {
      const img = h("img", { alt: "" });
      templateThumb(t).then((u) => (img.src = u));
      grid.append(h("button.tpl", { onclick: () => applyTemplate(t) }, h("div.thumb", img), h("div", h("b", t.name), h("small", `${t.desc} · ${t.lengthMm} mm`))));
    }
    return h("div", h("h2", icon("layout-grid"), "Templates"), h("p.sub", "Start from a design, then change anything."), grid);
  }

  // ---------- TEXT ----------
  function panelText() {
    const sel = Ed.active();
    const isText = sel && sel.ll && sel.ll.kind === "text";
    const { w, h: hh } = Ed.labelSize();
    const presets = h("div.btn-grid", { style: { gridTemplateColumns: "1fr 1fr" } },
      h("button.btn", { onclick: () => Ed.addText("Big Title", { font: "Bebas Neue", size: hh * 0.45 }) }, "Big title"),
      h("button.btn", { onclick: () => Ed.addText("Subheading", { font: "Nunito", weight: 800, size: hh * 0.2 }) }, "Subheading"),
      h("button.btn", { onclick: () => Ed.addText("small print", { font: "Inter", size: hh * 0.11 }) }, "Small print"),
      h("button.btn", { onclick: () => Ed.addText(" BADGE ", { font: "Archivo Black", size: hh * 0.2, invert: true }) }, "Inverted badge"),
      h("button.btn", { onclick: () => Ed.addText(todayStr(), { font: "Space Mono", size: hh * 0.13 }) }, "Today's date"),
      h("button.btn", { onclick: () => Ed.addText("Handwritten", { font: "Caveat", weight: 700, size: hh * 0.3 }) }, "Handwritten"));
    return h("div",
      h("h2", icon("typography"), "Text"),
      h("p.sub", isText ? "Click a font to change the selected text." : "Click a font to add text in that style."),
      h("button.btn.primary.block.big", { onclick: () => Ed.addText("Your text", { font: "Fredoka", weight: 700, size: hh * 0.32 }) }, icon("plus"), "Add text"),
      section("Quick styles", presets),
      section("Fonts", fontList(isText ? sel.fontFamily : null, (f) => {
        const o = Ed.active();
        const meta = FONT_LIST.find((x) => x.family === f);
        const wgt = meta.weights.includes(700) ? 700 : meta.weights[0];
        if (o && o.ll && o.ll.kind === "text") {
          o.set({ fontFamily: f, fontWeight: o.fontWeight >= 600 ? wgt : 400 });
          if (o.ll.region) Ed.fitText(o, o.ll.region);
          Ed.canvas.requestRenderAll(); Ed.changed(); renderProps(); renderDrawer();
        } else Ed.addText(f, { font: f, size: Math.min(hh * 0.3, w * 0.12), weight: wgt === 700 ? 700 : 400 });
      })));
  }

  // ---------- CLIPART ----------
  let clipCat = "Storage", clipQuery = "";
  function panelClipart() {
    const sel = Ed.active();
    const swapping = sel && sel.ll && sel.ll.kind === "icon";
    const grid = h("div.icon-grid");
    const filled = S.settings.clipStyle === "filled";
    function fill() {
      grid.innerHTML = "";
      let names;
      if (clipQuery) names = searchIcons(clipQuery, 240);
      else if (clipCat === "All") names = Object.keys(TABLER_ICONS).filter((n) => !/-off$/.test(n)).slice(0, 400);
      else names = [...new Set(CATALOG.ICON_SETS[clipCat])];
      for (const n of names) {
        if (!TABLER_ICONS[n]) continue;
        grid.append(h("button.icon-cell", {
          title: n.replace(/-/g, " "), html: ti(n, { size: 26, filled }),
          onclick: async () => {
            const cur = Ed.active();
            if (cur && cur.ll && cur.ll.kind === "icon") { cur.ll.name = n; cur.ll.filled = filled && !!TABLER_ICONS[n].f; await Ed.rebuildIcon(cur); }
            else await Ed.addIcon(n, { size: Ed.labelSize().h * 0.5, filled: filled && !!TABLER_ICONS[n].f });
          },
        }));
      }
      if (!grid.children.length) grid.append(h("div.empty", { style: { gridColumn: "1/-1" } }, "No clipart found — try another word."));
    }
    const q = h("input.input", { placeholder: "Search 4,500 pictures… (e.g. cat, tools)", value: clipQuery, oninput: debounce(() => { clipQuery = q.value.trim(); fill(); }, 120) });
    const tabs = h("div.cat-tabs", [...Object.keys(CATALOG.ICON_SETS), "All"].map((c) =>
      h("button.chip" + (c === clipCat && !clipQuery ? ".on" : ""), { onclick: () => { clipCat = c; clipQuery = ""; q.value = ""; renderDrawer(); } }, c)));
    fill();
    return h("div",
      h("h2", icon("mood-smile"), "Clipart"),
      h("p.sub", swapping ? "Click a picture to swap the selected one." : "Click to add. Drag the corners to resize."),
      h("div.search", icon("search", { size: 16 }), q),
      h("div.row", { style: { marginTop: "10px" } }, h("span.lbl", { style: { margin: 0 } }, "Style"),
        seg([["outline", "Outline"], ["filled", "Solid"]], S.settings.clipStyle, (v) => { S.settings.clipStyle = v; saveSettings(); renderDrawer(); })),
      tabs, grid,
      h("div.hint", "Icons by Tabler (MIT). Solid style is available for some icons."));
  }

  // ---------- QR ----------
  const QR_TYPES = [
    ["text", "Text", "file-text"], ["link", "Link", "link"], ["wifi", "Wi-Fi", "wifi"], ["list", "Contents", "list-details"], ["contact", "Contact", "address-book"],
  ];
  function qrDataFrom(type, f) {
    if (type === "link") return f.url && !/^[a-z]+:/i.test(f.url) ? "https://" + f.url : f.url || "";
    if (type === "wifi") return Gen.wifiString({ ssid: f.ssid || "", password: f.password || "", security: f.security || "WPA", hidden: f.hidden });
    if (type === "list") return [f.title, ...(f.items || "").split("\n").filter(Boolean).map((x) => "- " + x)].filter(Boolean).join("\n");
    if (type === "contact") return `MECARD:N:${f.name || ""};TEL:${f.phone || ""};EMAIL:${f.email || ""};;`;
    return f.text || "";
  }
  function panelQR() {
    const sel = Ed.active();
    const editing = sel && sel.ll && sel.ll.kind === "qr" ? sel : null;
    const st = editing ? { type: editing.ll.qtype || "text", f: { ...(editing.ll.fields || { text: editing.ll.data }) } } : (panelQR.st ||= { type: "list", f: { title: "Bin 4 — Camping", items: "Lantern\nSleeping bags\nTent stakes" } });
    const formBox = h("div");
    const apply = debounce(() => {
      const data = qrDataFrom(st.type, st.f);
      if (editing) { editing.ll.data = data; editing.ll.qtype = st.type; editing.ll.fields = { ...st.f }; Ed.rebuildRaster(editing); Ed.changed(); }
    }, 150);
    const field = (key, label, o = {}) => h("div", { style: { marginTop: "10px" } }, h("label.lbl", label),
      h(o.area ? "textarea.textarea" : "input.input", { value: st.f[key] || "", placeholder: o.ph || "", type: o.type || "text", spellcheck: false, oninput: (e) => { st.f[key] = e.target.value; apply(); } }));
    function form() {
      formBox.innerHTML = "";
      if (st.type === "text") formBox.append(field("text", "Text in the code", { area: true, ph: "Anything you like" }));
      if (st.type === "link") formBox.append(field("url", "Web address", { ph: "example.com/manual" }));
      if (st.type === "wifi") formBox.append(field("ssid", "Network name"), field("password", "Password"),
        h("div", { style: { marginTop: "10px" } }, h("label.lbl", "Security"), seg([["WPA", "WPA/WPA2"], ["WEP", "WEP"], ["nopass", "Open"]], st.f.security || "WPA", (v) => { st.f.security = v; apply(); })));
      if (st.type === "list") formBox.append(field("title", "Title", { ph: "Bin 4 — Camping" }), field("items", "What's inside (one per line)", { area: true }),
        h("div.hint", "Scan with any phone camera to see the list — no app or internet needed."));
      if (st.type === "contact") formBox.append(field("name", "Name"), field("phone", "Phone"), field("email", "Email"));
    }
    form();
    return h("div",
      h("h2", icon("qrcode"), "QR Code"),
      h("p.sub", editing ? "Editing the selected QR code — changes apply live." : "Phones scan these with the camera app."),
      seg(QR_TYPES.map(([v, l, ic]) => [v, l, ic]), st.type, (v) => { st.type = v; form(); apply(); }),
      formBox,
      editing
        ? section("Error correction", seg([["L", "Low"], ["M", "Medium"], ["Q", "High"], ["H", "Max"]], editing.ll.ecl, (v) => { editing.ll.ecl = v; Ed.rebuildRaster(editing); Ed.changed(); }),
          h("div.hint", "Higher = survives scratches, but the dots get smaller."))
        : h("div.section", h("button.btn.primary.big.block", {
          onclick: () => {
            const { h: hh, w } = Ed.labelSize();
            const o = Ed.addQR(qrDataFrom(st.type, st.f), { size: Math.min(hh * 0.85, w * 0.9) });
            o.ll.qtype = st.type; o.ll.fields = { ...st.f };
          },
        }, icon("plus"), "Add QR code")));
  }

  // ---------- BARCODE ----------
  function panelBarcode() {
    const sel = Ed.active();
    const editing = sel && sel.ll && sel.ll.kind === "barcode" ? sel : null;
    const st = editing ? editing.ll : (panelBarcode.st ||= { format: "CODE128", data: "BIN-001", showText: true });
    const fmt = Gen.BARCODE_FORMATS.find((f) => f.id === st.format);
    const err = h("div.hint");
    const apply = debounce(() => {
      if (!editing) return;
      err.textContent = "";
      if (!Ed.rebuildRaster(editing)) err.textContent = "⚠ That text doesn't work with this barcode type.";
      Ed.changed();
    }, 150);
    const dataIn = h("input.input", { value: st.data, spellcheck: false, style: { fontFamily: "Space Mono" }, oninput: () => { st.data = dataIn.value; apply(); } });
    return h("div",
      h("h2", icon("barcode"), "Barcode"),
      h("p.sub", editing ? "Editing the selected barcode." : "For inventory, scanners and library-style tracking."),
      section("Type", h("select.select", {
        onchange: (e) => { st.format = e.target.value; const f = Gen.BARCODE_FORMATS.find((x) => x.id === st.format); if (!editing) { st.data = f.sample; } renderDrawer(); apply(); },
      }, Gen.BARCODE_FORMATS.map((f) => h("option", { value: f.id, selected: f.id === st.format }, f.name))), h("div.hint", fmt.hint)),
      section("Value", dataIn, err, h("div.hint.pro-only", "Batch tip: use ", h("code", "BIN-{{n}}"), " to number a run of labels.")),
      toggle("Show the text under the bars", st.showText !== false, (v) => { st.showText = v; apply(); }),
      editing
        ? section("Bar width", slider(editing.ll.module, 1, 6, 1, (v) => { editing.ll.module = v; Ed.rebuildRaster(editing); }, (v) => v + " dot" + (v > 1 ? "s" : "")),
          h("div.hint", "Wider bars scan more easily. 2–3 dots works great on the M02."))
        : h("div.section", h("button.btn.primary.big.block", {
          onclick: () => { const { h: hh } = Ed.labelSize(); Ed.addBarcode(st.data, { format: st.format, showText: st.showText !== false, height: hh * 0.45 }); },
        }, icon("plus"), "Add barcode")));
  }

  // ---------- SHAPES ----------
  function panelShapes() {
    const S2 = (d) => `<svg viewBox="0 0 40 30" fill="none" stroke="currentColor" stroke-width="2.2">${d}</svg>`;
    const shapes = [
      ["rect", "Box", S2('<rect x="5" y="5" width="30" height="20"/>')],
      ["rounded", "Rounded", S2('<rect x="5" y="5" width="30" height="20" rx="6"/>')],
      ["circle", "Circle", S2('<ellipse cx="20" cy="15" rx="11" ry="11"/>')],
      ["triangle", "Triangle", S2('<path d="M20 4l14 22H6z"/>')],
      ["star", "Star", S2('<path d="M20 3l3.5 7.5 8 1-6 5.5 1.6 8L20 21l-7.1 4 1.6-8-6-5.5 8-1z"/>')],
      ["line", "Line", S2('<path d="M4 15h32"/>')],
      ["frame", "Border", S2('<rect x="2" y="3" width="36" height="24" rx="4"/>')],
      ["frame-double", "Double border", S2('<rect x="2" y="2" width="36" height="26" rx="4"/><rect x="6" y="6" width="28" height="18" rx="2"/>')],
      ["frame-dashed", "Dashed border", S2('<rect x="2" y="3" width="36" height="24" rx="4" stroke-dasharray="4 3"/>')],
    ];
    return h("div",
      h("h2", icon("shape"), "Shapes & Borders"),
      h("p.sub", "Borders snap to the label edge. Shapes stay crisp when resized."),
      h("div.shape-grid", shapes.map(([id, name, svg]) => h("button.shape-btn", {
        onclick: () => { const o = Ed.addShape(id); if (o && /frame/.test(id)) Ed.layer("bottom"); },
      }, h("span", { html: svg }), name))),
      h("div.section", h("div.tip", icon("bulb"), h("span", "Make a ", h("b", "filled black box"), ", then put ", h("b", "white text"), " on top for a bold inverted look."))));
  }

  // ---------- IMAGE ----------
  function panelImage() {
    return h("div",
      h("h2", icon("photo"), "Picture"),
      h("p.sub", "Add a photo, logo or drawing. It's turned into black & white dots."),
      h("div.dropzone", { onclick: () => $("#fileImage").click() }, h("span", { html: ti("cloud-upload", { size: 40 }) }), h("b", "Choose a picture"), h("small", "…or drag it onto the label, or paste with Ctrl+V")),
      h("div.section", h("div.tip", icon("bulb"), h("span", "Simple drawings and logos look best. For photos, use ", h("b", "Photo (dots)"), " mode and bump up the contrast."))));
  }
  $("#fileImage").onchange = async (e) => {
    const f = e.target.files[0];
    if (f) await addImageFile(f);
    e.target.value = "";
  };
  async function addImageFile(file) {
    if (!file.type.startsWith("image/")) return toast("That's not a picture file", "err");
    const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
    await Ed.addImage(url, { mode: /png|svg|gif/.test(file.type) ? "threshold" : "dither" });
    toast("Picture added — tweak it on the right →", "ok");
  }

  // ---------- BATCH ----------
  const batch = { rows: "Batteries\nCables|Drawer 2\nLight bulbs|Garage", start: 1, digits: 3, count: 5, useRows: true };
  function panelBatch() {
    const sel = Ed.active();
    const ins = (tok) => {
      const o = Ed.active();
      if (o && o.ll && o.ll.kind === "text") { o.set({ text: o.text + tok }); o.initDimensions(); Ed.canvas.requestRenderAll(); Ed.changed(); }
      else if (o && o.ll && (o.ll.kind === "qr" || o.ll.kind === "barcode")) { o.ll.data += tok; Ed.rebuildRaster(o); Ed.changed(); }
      else toast("Select a text, QR or barcode first", "warn");
    };
    const ta = h("textarea.textarea", { rows: 7, value: batch.rows, spellcheck: false, style: { fontFamily: "Space Mono", fontSize: "12.5px" }, oninput: () => (batch.rows = ta.value) });
    return h("div",
      h("h2", icon("stack-2"), "Batch print"),
      h("p.sub", "Print a whole run of labels from one design — numbered bins, a list of names, a CSV."),
      section("Placeholders", h("div.chips",
        h("button.chip", { onclick: () => ins("{{1}}") }, "{{1}} column 1"),
        h("button.chip", { onclick: () => ins("{{2}}") }, "{{2}} column 2"),
        h("button.chip", { onclick: () => ins("{{n}}") }, "{{n}} number"),
        h("button.chip", { onclick: () => ins("{{date}}") }, "{{date}}")),
        h("div.hint", sel ? "Click to insert into the selected object." : "Select a text/QR/barcode, then click to insert.")),
      section("Source", seg([[true, "From a list"], [false, "Just numbers"]], batch.useRows, (v) => { batch.useRows = v; renderDrawer(); })),
      batch.useRows
        ? h("div", { style: { marginTop: "10px" } }, ta, h("div.hint", "One label per line. Separate columns with ", h("code", "|"), " or a tab (paste from Excel works)."))
        : h("div.kv", { style: { marginTop: "10px" } }, numBox("#", batch.count, (v) => (batch.count = clamp(Math.round(v), 1, 200)), 1), h("div.hint", { style: { margin: 0, alignSelf: "center" } }, "labels")),
      h("div.kv", { style: { marginTop: "10px" } }, numBox("start", batch.start, (v) => (batch.start = Math.round(v)), 1), numBox("digits", batch.digits, (v) => (batch.digits = clamp(Math.round(v), 1, 8)), 1)),
      h("div.hint", "{{n}} counts from start, padded — e.g. 3 digits → 001, 002…"),
      h("div.section", h("button.btn.primary.big.block", { onclick: () => doPrint({ batch: batchVars() }) }, icon("printer"), "Preview & print batch")));
  }
  function batchVars() {
    const pad = (i) => String(batch.start + i).padStart(batch.digits, "0");
    if (!batch.useRows) return Array.from({ length: batch.count }, (_, i) => ({ n: pad(i) }));
    return batch.rows.split(/\r?\n/).filter((l) => l.trim()).slice(0, 200).map((line, i) => {
      const cols = line.split(/\t|\|/).map((c) => c.trim());
      const v = { n: pad(i) };
      cols.forEach((c, j) => (v[j + 1] = c));
      for (let j = cols.length; j < 9; j++) v[j + 1] = "";
      return v;
    });
  }

  // ---------- LAYERS ----------
  const KIND_ICON = { text: "typography", icon: "mood-smile", qr: "qrcode", barcode: "barcode", shape: "shape", image: "photo" };
  function panelLayers() {
    const list = h("div.layer-list");
    const objs = Ed.canvas.getObjects().slice().reverse();
    const act = Ed.canvas.getActiveObjects();
    for (const o of objs) {
      const k = (o.ll && o.ll.kind) || "shape";
      const nm = k === "text" ? o.text.replace(/\n/g, " ") : k === "icon" ? o.ll.name : k === "qr" ? "QR · " + o.ll.data.slice(0, 18) : k === "barcode" ? "Barcode · " + o.ll.data : k === "image" ? "Picture" : (o.ll && o.ll.shape) || "Shape";
      const locked = !!o.lockMovementX;
      list.append(h("div.layer" + (act.includes(o) ? ".on" : ""), { onclick: () => { if (o.selectable !== false) { Ed.canvas.setActiveObject(o); Ed.canvas.requestRenderAll(); } } },
        icon(KIND_ICON[k], { size: 16 }), h("span.nm", nm),
        h("button.icon-btn", { title: o.visible ? "Hide" : "Show", html: ti(o.visible ? "eye" : "eye-off", { size: 16 }), onclick: (e) => { e.stopPropagation(); o.visible = !o.visible; Ed.canvas.requestRenderAll(); Ed.changed(); renderDrawer(); } }),
        h("button.icon-btn", { title: locked ? "Unlock" : "Lock", html: ti(locked ? "lock" : "lock-open", { size: 16 }), onclick: (e) => { e.stopPropagation(); setLock(o, !locked); renderDrawer(); } })));
    }
    return h("div", h("h2", icon("stack"), "Layers"), h("p.sub", "Top of the list is drawn on top."),
      objs.length ? list : h("div.empty", "Nothing here yet."),
      h("div.section", h("div.btn-grid.four",
        [["top", "chevrons-up", "Bring to front"], ["up", "chevron-up", "Forward"], ["down", "chevron-down", "Backward"], ["bottom", "chevrons-down", "Send to back"]].map(([k, ic, t]) =>
          h("button.tbtn", { title: t, html: ti(ic), onclick: () => { Ed.layer(k); renderDrawer(); } })))));
  }
  function setLock(o, v) {
    o.set({ lockMovementX: v, lockMovementY: v, lockScalingX: v, lockScalingY: v, lockRotation: v, hasControls: !v });
    Ed.changed();
  }

  // ---------- PROPERTIES ----------
  function renderProps() {
    const P = $("#props");
    const keep = P.scrollTop;
    P.innerHTML = "";
    const objs = Ed.canvas.getActiveObjects();
    if (!objs.length) P.append(propsLabel());
    else if (objs.length > 1) P.append(propsMulti(objs));
    else P.append(propsObject(objs[0]));
    P.scrollTop = keep;
  }
  function propsLabel() {
    const { w, h: hh } = Ed.labelSize();
    const paper = CATALOG.PAPERS.find((p) => p.id === Ed.st.paperId);
    return h("div",
      h("h2", icon("tag"), "Your label"),
      h("p.sub", `${Ed.st.lengthMm} × 48 mm on ${paper.name.toLowerCase()} · ${w} × ${hh} dots`),
      h("div.tip", icon("hand-click"), h("span", "Click anything on the label to change it. Double-click text to type right on the label.")),
      section("Paper roll", h("div.paper-grid", { style: { width: "auto", gridTemplateColumns: "repeat(3,1fr)" } }, paperOptions(() => renderProps()))),
      section("Shape",
        seg([["strip", "Long strip", "arrows-horizontal"], ["tag", "Tall tag", "arrows-vertical"]], Ed.st.orientation, (v) => { Ed.setOrientation(v); lastW = Ed.labelSize().w; renderLabelbar(); renderFoot(); renderProps(); }),
        h("div.hint", "Strip: text runs along the roll (best for bins). Tag: text runs across it.")),
      h("div.pro-only", section("Keyboard",
        h("div.hint", { style: { lineHeight: 2 } },
          h("kbd", "Ctrl+Z"), " undo  ", h("kbd", "Ctrl+D"), " duplicate  ", h("kbd", "Del"), " delete  ", h("br"),
          h("kbd", "Arrows"), " nudge (Shift = 10)  ", h("kbd", "Ctrl+P"), " print  ", h("kbd", "Ctrl+S"), " save"))),
      h("div.pro-only", section("Content", h("button.btn.block", { onclick: fitLengthToContent }, icon("arrows-horizontal"), "Trim length to content"))));
  }
  function propsMulti(objs) {
    return h("div", h("h2", icon("stack-2"), `${objs.length} things selected`), h("p.sub", "Move them together, or line them up."),
      alignBlock(), actionsBlock());
  }
  function alignBlock() {
    return section("Line up on the label", h("div.btn-grid.six",
      [["left", "layout-align-left"], ["hcenter", "layout-align-center"], ["right", "layout-align-right"], ["top", "layout-align-top"], ["vcenter", "layout-align-middle"], ["bottom", "layout-align-bottom"]].map(([k, ic]) =>
        h("button.tbtn", { title: "Align " + k, html: ti(ic), onclick: () => Ed.align(k) }))));
  }
  function actionsBlock(o) {
    return section("Arrange", h("div.btn-grid.four",
      h("button.tbtn", { title: "Rotate left", html: ti("rotate-2"), onclick: () => rot(-90) }),
      h("button.tbtn", { title: "Rotate right", html: ti("rotate-clockwise-2"), onclick: () => rot(90) }),
      h("button.tbtn", { title: "Flip", html: ti("flip-vertical"), onclick: () => { const a = Ed.active(); a.set({ flipX: !a.flipX }); Ed.canvas.requestRenderAll(); Ed.changed(); } }),
      h("button.tbtn", { title: "Fill the label", html: ti("arrows-maximize"), onclick: () => { Ed.fitToLabel(); renderProps(); } }),
      h("button.tbtn.pro-only", { title: "Bring forward", html: ti("chevron-up"), onclick: () => Ed.layer("up") }),
      h("button.tbtn.pro-only", { title: "Send backward", html: ti("chevron-down"), onclick: () => Ed.layer("down") }),
      o ? h("button.tbtn.pro-only", { title: o.lockMovementX ? "Unlock" : "Lock in place", html: ti(o.lockMovementX ? "lock" : "lock-open"), onclick: () => { setLock(o, !o.lockMovementX); renderProps(); } }) : null,
      h("button.tbtn", { title: "Duplicate (Ctrl+D)", html: ti("copy"), onclick: () => Ed.duplicate() })),
      h("button.btn.danger.block", { style: { marginTop: "10px" }, onclick: () => Ed.remove() }, icon("trash"), "Delete"));
  }
  function rot(d) {
    const a = Ed.active();
    if (!a) return;
    a.rotate(((Math.round(a.angle / 90) * 90 + d) % 360 + 360) % 360);
    a.setCoords();
    Ed.canvas.requestRenderAll();
    Ed.changed();
  }
  function geomBlock(o) {
    const br = o.getBoundingRect(true, true);
    const c = o.getCenterPoint();
    const dp = Ed.st.printer.dpmm;
    const setC = (x, y) => { o.setPositionByOrigin(new fabric.Point(x, y), "center", "center"); o.setCoords(); Ed.canvas.requestRenderAll(); Ed.changed(); };
    return h("div.pro-only", section("Position (mm, centre)",
      h("div.kv", numBox("X", c.x / dp, (v) => setC(v * dp, o.getCenterPoint().y)), numBox("Y", c.y / dp, (v) => setC(o.getCenterPoint().x, v * dp)),
        numBox("W", br.width / dp, (v) => { const s = (v * dp) / br.width; o.set({ scaleX: o.scaleX * s, scaleY: o.scaleY * s }); Ed.canvas.fire("object:modified", { target: o }); Ed.canvas.requestRenderAll(); renderProps(); }),
        numBox("∠", o.angle, (v) => { o.rotate(v); o.setCoords(); Ed.canvas.requestRenderAll(); Ed.changed(); }, 1))));
  }
  function propsObject(o) {
    const k = (o.ll && o.ll.kind) || "shape";
    const titles = { text: "Text", icon: "Clipart", qr: "QR code", barcode: "Barcode", shape: "Shape", image: "Picture" };
    const wrap = h("div", h("h2", icon(KIND_ICON[k]), titles[k]));
    const put = (...kids) => wrap.append(...kids.filter((x) => x != null && x !== false)); // DOM append would print "null"
    const R = () => { Ed.canvas.requestRenderAll(); };
    if (k === "text") {
      const refit = () => { if (o.ll.region) Ed.fitText(o, o.ll.region); };
      put(
        section("Words", h("textarea.textarea", { value: o.text, rows: 2, spellcheck: false, oninput: (e) => { o.set({ text: e.target.value || " " }); o.initDimensions(); refit(); R(); Ed.changed(); } })),
        section("Font", fontButton(o.fontFamily, (f) => {
          const meta = FONT_LIST.find((x) => x.family === f);
          o.set({ fontFamily: f, fontWeight: o.fontWeight >= 600 && meta.weights.some((w) => w >= 600) ? Math.max(...meta.weights) : 400 });
          o.initDimensions(); refit(); R(); Ed.changed(); renderProps();
        })),
        section("Size", slider(Math.round(o.fontSize), 6, Math.max(400, Math.round(o.fontSize)), 1, (v) => { o.set({ fontSize: v }); o.ll.region = null; o.initDimensions(); o.setCoords(); R(); }, (v) => (v / Ed.st.printer.dpmm).toFixed(1) + "mm")),
        section("Style", h("div.btn-grid.six",
          h("button.tbtn" + (o.fontWeight >= 600 ? ".on" : ""), { title: "Bold", html: ti("bold"), onclick: (e) => { o.set({ fontWeight: o.fontWeight >= 600 ? 400 : 700 }); e.currentTarget.classList.toggle("on"); o.initDimensions(); refit(); R(); Ed.changed(); } }),
          h("button.tbtn" + (o.fontStyle === "italic" ? ".on" : ""), { title: "Italic", html: ti("italic"), onclick: (e) => { o.set({ fontStyle: o.fontStyle === "italic" ? "normal" : "italic" }); e.currentTarget.classList.toggle("on"); o.initDimensions(); refit(); R(); Ed.changed(); } }),
          h("button.tbtn" + (o.underline ? ".on" : ""), { title: "Underline", html: ti("underline"), onclick: (e) => { o.set({ underline: !o.underline }); e.currentTarget.classList.toggle("on"); R(); Ed.changed(); } }),
          ...[["left", "align-left"], ["center", "align-center"], ["right", "align-right"]].map(([a, ic]) =>
            h("button.tbtn" + (o.textAlign === a ? ".on" : ""), { title: "Align " + a, html: ti(ic), onclick: () => { o.set({ textAlign: a }); R(); Ed.changed(); renderProps(); } })))),
        section("Look", seg([["solid", "Solid"], ["outline", "Outline"], ["invert", "White on black"]],
          o.ll.invert ? "invert" : o.strokeWidth && o.fill === "#ffffff" ? "outline" : "solid", (v) => {
            o.ll.invert = v === "invert";
            if (v === "solid") o.set({ fill: "#000000", backgroundColor: "", stroke: null, strokeWidth: 0 });
            if (v === "outline") o.set({ fill: "#ffffff", backgroundColor: "", stroke: "#000000", strokeWidth: Math.max(2, o.fontSize / 28) });
            if (v === "invert") o.set({ fill: "#ffffff", backgroundColor: "#000000", stroke: null, strokeWidth: 0 });
            R(); Ed.changed();
          })),
        h("div.pro-only",
          section("Letter spacing", slider(o.charSpacing, -100, 800, 10, (v) => { o.set({ charSpacing: v }); o.initDimensions(); refit(); R(); })),
          section("Line spacing", slider(o.lineHeight, 0.6, 2, 0.05, (v) => { o.set({ lineHeight: v }); o.initDimensions(); refit(); R(); }, (v) => v.toFixed(2))),
          section("Stretch", slider(o.scaleX, 0.5, 2, 0.05, (v) => { o.set({ scaleX: v }); o.setCoords(); R(); }, (v) => Math.round(v * 100) + "%"))),
        o.ll.region ? h("div.hint", "📐 Auto-fit is on — the text grows/shrinks to fill its spot. Drag a corner to size it yourself.") : null);
    }
    if (k === "icon") {
      const ic = TABLER_ICONS[o.ll.name] || {};
      put(h("p.sub", o.ll.name.replace(/-/g, " ")),
        h("button.btn.block", { onclick: () => { S.panel = "clipart"; renderRail(); renderDrawer(); } }, icon("replace"), "Swap picture…"),
        ic.f && ic.o ? section("Style", seg([[false, "Outline"], [true, "Solid"]], !!o.ll.filled, async (v) => { o.ll.filled = v; await Ed.rebuildIcon(o); })) : null,
        !o.ll.filled ? section("Line thickness", slider(o.ll.stroke, 0.75, 3.5, 0.25, debounce(async (v) => { const a = Ed.active(); if (a && a.ll.kind === "icon") { a.ll.stroke = v; await Ed.rebuildIcon(a); } }, 120), (v) => v.toFixed(2))) : null);
    }
    if (k === "qr") {
      put(h("p.sub", "Scans with any phone camera."),
        section("Contents", h("textarea.textarea", { value: o.ll.data, rows: 4, spellcheck: false, oninput: debounce((e) => { o.ll.data = e.target.value; o.ll.qtype = "text"; o.ll.fields = { text: e.target.value }; Ed.rebuildRaster(o); Ed.changed(); }, 150) })),
        h("button.btn.block", { onclick: () => { S.panel = "qr"; renderRail(); renderDrawer(); } }, icon("forms"), "Wi-Fi / link / list helper…"),
        section("Size", slider(o.ll.size, mm(8), mm(46), 1, debounce((v) => { o.ll.size = v; Ed.rebuildRaster(o); Ed.changed(); }, 60), (v) => (v / Ed.st.printer.dpmm).toFixed(0) + "mm")));
    }
    if (k === "barcode") {
      put(section("Value", h("input.input", { value: o.ll.data, spellcheck: false, style: { fontFamily: "Space Mono" }, oninput: debounce((e) => { o.ll.data = e.target.value; Ed.rebuildRaster(o); Ed.changed(); }, 150) })),
        h("button.btn.block", { onclick: () => { S.panel = "barcode"; renderRail(); renderDrawer(); } }, icon("settings"), "Barcode type & options…"),
        section("Bar width", slider(o.ll.module, 1, 6, 1, (v) => { o.ll.module = v; Ed.rebuildRaster(o); }, (v) => v + " dot")),
        section("Height", slider(o.ll.height, mm(4), mm(44), 1, (v) => { o.ll.height = v; Ed.rebuildRaster(o); }, (v) => (v / Ed.st.printer.dpmm).toFixed(0) + "mm")));
    }
    if (k === "image") {
      const upd = debounce(() => { Ed.rebuildRaster(o); Ed.changed(); }, 60);
      put(
        section("Turn into dots", seg([["dither", "Photo (dots)"], ["threshold", "Drawing (sharp)"], ["halftone", "Pattern"]], o.ll.mode, (v) => { o.ll.mode = v; upd(); })),
        section("Brightness", slider(o.ll.brightness, -120, 120, 2, (v) => { o.ll.brightness = v; upd(); })),
        section("Contrast", slider(o.ll.contrast, -100, 160, 2, (v) => { o.ll.contrast = v; upd(); })),
        o.ll.mode === "threshold" ? section("Cut-off", slider(o.ll.threshold, 20, 235, 1, (v) => { o.ll.threshold = v; upd(); })) : null,
        toggle("Invert (negative)", o.ll.invert, (v) => { o.ll.invert = v; upd(); }),
        toggle("See-through white", o.ll.transparent, (v) => { o.ll.transparent = v; upd(); }, "Lets things behind the picture show through."));
    }
    if (k === "shape") {
      const isGroup = o.type === "group";
      const fillNow = o.fill === "#000" || o.fill === "#000000" ? "black" : o.fill === "#fff" || o.fill === "#ffffff" ? "white" : "none";
      put(
        !isGroup && o.ll.shape !== "line" ? section("Fill", seg([["none", "None"], ["black", "Black"], ["white", "White"]], fillNow, (v) => { o.set({ fill: v === "none" ? "" : v === "black" ? "#000000" : "#ffffff" }); R(); Ed.changed(); })) : null,
        !isGroup && o.ll.shape !== "line" ? section("Outline", slider(o.strokeWidth, 0, mm(3), 1, (v) => { o.set({ strokeWidth: v }); o.setCoords(); R(); }, (v) => (v / Ed.st.printer.dpmm).toFixed(1) + "mm")) : null,
        o.type === "rect" && o.ll.shape !== "line" ? section("Corner roundness", slider(o.rx || 0, 0, mm(10), 1, (v) => { o.set({ rx: v, ry: v }); R(); })) : null,
        !isGroup && o.type === "rect" && o.ll.shape !== "line" ? toggle("Dashed", !!o.strokeDashArray, (v) => { o.set({ strokeDashArray: v ? [mm(2), mm(1.4)] : null }); R(); Ed.changed(); }) : null);
    }
    put(alignBlock(), geomBlock(o), actionsBlock(o));
    return wrap;
  }

  function fitLengthToContent() {
    const objs = Ed.canvas.getObjects().filter((o) => o.visible);
    if (!objs.length) return;
    const pad = mm(2.5);
    const strip = Ed.st.orientation === "strip";
    let lo = Infinity, hi = -Infinity;
    for (const o of objs) {
      const b = o.getBoundingRect(true, true);
      lo = Math.min(lo, strip ? b.left : b.top);
      hi = Math.max(hi, strip ? b.left + b.width : b.top + b.height);
    }
    const shift = pad - lo;
    for (const o of objs) { strip ? o.set({ left: o.left + shift }) : o.set({ top: o.top + shift }); o.setCoords(); }
    Ed.setLength((hi - lo + 2 * pad) / Ed.st.printer.dpmm);
    lastW = Ed.labelSize().w;
    renderLabelbar(); renderFoot();
  }

  // ---------- label bar ----------
  function paperOptions(after) {
    return CATALOG.PAPERS.map((p) => h("button.paper-opt" + (p.id === Ed.st.paperId ? ".on" : ""), {
      onclick: () => { Ed.setPaper(p.id); S.settings.lastPaper = p.id; saveSettings(); closePop(); applyPaper(); renderLabelbar(); renderProps(); after && after(); },
    }, h("span.swatch" + (p.fx ? "." + p.fx : ""), { style: { background: p.bg } }), p.name, h("small", p.tag)));
  }
  function renderLabelbar() {
    const bar = $("#labelbar");
    bar.innerHTML = "";
    const paper = CATALOG.PAPERS.find((p) => p.id === Ed.st.paperId) || CATALOG.PAPERS[0];
    const pb = h("button.paper-btn", { title: "Paper roll" },
      h("span.swatch" + (paper.fx ? "." + paper.fx : ""), { style: { background: paper.bg } }), paper.name, h("span", { html: ti("chevron-down", { size: 15 }) }));
    pb.onclick = () => popover(pb, () => h("div", h("div.lbl", "53 mm paper roll"), h("div.paper-grid", paperOptions())));
    const num = h("input.lnum", { value: Ed.st.lengthMm, onchange: () => { Ed.setLength(+num.value || 50); refitRoles(); renderLabelbar(); renderFoot(); } });
    const rng = h("input", { type: "range", min: 20, max: 160, step: 1, value: clamp(Ed.st.lengthMm, 20, 160), oninput: () => { num.value = rng.value; Ed.setLength(+rng.value); refitRoles(); renderFoot(); } });
    const orient = h("div.orient",
      h("button" + (Ed.st.orientation === "strip" ? ".on" : ""), { title: "Long strip", onclick: () => { Ed.setOrientation("strip"); lastW = Ed.labelSize().w; renderLabelbar(); renderFoot(); renderProps(); }, html: ti("arrows-horizontal", { size: 16 }) + "Strip" }),
      h("button" + (Ed.st.orientation === "tag" ? ".on" : ""), { title: "Tall tag", onclick: () => { Ed.setOrientation("tag"); lastW = Ed.labelSize().w; renderLabelbar(); renderFoot(); renderProps(); }, html: ti("arrows-vertical", { size: 16 }) + "Tag" }));
    bar.append(
      h("div.lb-item", pb),
      h("div.lb-item", h("div.len-ctl", h("span", { html: ti("ruler-measure", { size: 16 }) }), rng, num, h("span.unit", "mm"))),
      h("div.lb-item", orient),
      h("div.lb-item.pro-only", h("button.btn", { onclick: fitLengthToContent, title: "Trim length to content" }, icon("scissors"), "Trim")),
    );
  }
  function applyPaper() {
    const paper = CATALOG.PAPERS.find((p) => p.id === Ed.st.paperId) || CATALOG.PAPERS[0];
    const el = $("#paper");
    el.className = "paper" + (paper.fx ? " " + paper.fx : "") + (paper.id === "gold" ? " gold" : paper.id === "silver" ? " silver" : "");
    el.style.setProperty("--paper-bg", paper.bg);
  }
  function layoutPaper() {
    const z = Ed.st.zoom;
    const cw = Ed.canvas.getWidth(), ch = Ed.canvas.getHeight();
    const edge = 2.5 * Ed.st.printer.dpmm * z; // 53mm roll vs 48mm print
    const run = 5 * Ed.st.printer.dpmm * z; // a little roll before/after
    const strip = Ed.st.orientation === "strip";
    const pw = cw + (strip ? 2 * run : 2 * edge), ph = ch + (strip ? 2 * edge : 2 * run);
    const paper = $("#paper");
    paper.style.width = pw + "px";
    paper.style.height = ph + "px";
    const holder = $("#holder");
    holder.style.left = (strip ? run : edge) + "px";
    holder.style.top = (strip ? edge : run) + "px";
    const fade = run * 0.9;
    paper.style.webkitMaskImage = paper.style.maskImage = `linear-gradient(${strip ? "90deg" : "180deg"}, transparent, #000 ${fade}px, #000 calc(100% - ${fade}px), transparent)`;
    const safe = $("#safe");
    const s = Ed.SAFE_MM * Ed.st.printer.dpmm * z;
    Object.assign(safe.style, { left: s + "px", top: s + "px", width: cw - 2 * s + "px", height: ch - 2 * s + "px" });
    $("#zoomVal").textContent = Math.round(Ed.st.userZoom * 100) + "%";
  }
  function renderFoot() {
    const { w, h: hh } = Ed.labelSize();
    const along = Ed.st.lengthMm;
    $("#stageFoot").innerHTML = "";
    $("#stageFoot").append(
      h("span", h("b", `${Ed.st.orientation === "strip" ? along + " × 48" : "48 × " + along} mm`)),
      h("span", `${w} × ${hh} dots`),
      h("span", Ed.st.printer.name),
      h("span.kb.simple-only", "Double-click text to type on the label ✨"),
      h("span.kb.pro-only", "Shift-drag a corner to stretch · Ctrl+D duplicates · arrows nudge"));
  }

  // ---------- printer ----------
  const portName = (dev) => (S.ports.find((p) => p.device === dev) || {}).name || dev;
  function setPill(state, text) {
    const p = $("#printerPill");
    p.className = "printer-pill " + state;
    $(".pp-text", p).textContent = text;
  }
  async function detectPrinter({ query = true } = {}) {
    if (!B.supported) return setPill("warn", "Printing needs Chrome or Edge");
    try {
      const r = await B.ports();
      S.ports = r.ports;
      S.port = S.settings.port && r.ports.some((p) => p.device === S.settings.port) ? S.settings.port : r.best;
    } catch { S.ports = []; S.port = null; }
    if (!S.port) return setPill("err", B.canChoosePort ? "Connect printer" : "No printer paired");
    const label = portName(S.port);
    if (!query) return setPill("", B.kind === "desktop" ? `${label} · ${S.port}` : label);
    setPill("busy", `Connecting to ${label}…`);
    let info = await B.info(S.port).catch(() => ({ ok: false }));
    if (!(info.ok && info.firmware) && B.canChoosePort) {
      // The browser can't tell which allowed port is the printer (Windows makes two per
      // pairing and only one prints), so if this one doesn't answer, try the others.
      for (const p of S.ports) {
        if (p.device === S.port) continue;
        setPill("busy", `Trying ${p.label}…`);
        const alt = await B.info(p.device).catch(() => ({ ok: false }));
        if (alt.ok && alt.firmware) { info = alt; S.port = S.settings.port = p.device; saveSettings(); break; }
      }
    }
    S.info = info;
    if (info.ok && info.firmware) setPill("ok", `${label} · ready`);
    else setPill("warn", `${label} · switch it on?`);
  }
  $("#printerPill").onclick = () => (B.canChoosePort && B.supported && !S.ports.length ? connectDialog() : printerDialog());

  // ---------- connecting (browser version) ----------
  // A web page can't see the printer until the user picks its port in the browser's own list.
  // Windows makes two Bluetooth COM ports for each printer and only one of them prints, and the
  // browser doesn't show which is which, so the steps say so and detectPrinter() tries each
  // allowed port.
  const NOT_ANSWERING = "That port didn't answer. Windows makes two ports for each printer and only one prints: press “Choose printer” again and pick the other one marked “Paired”. Also check the printer is switched on.";
  const connectSteps = () => h("ol.connect-steps",
    h("li", h("b", "Switch the printer on"), " and pair it in your computer's Bluetooth settings, like a pair of headphones. You only do this once."),
    h("li", "Press ", h("b", "Choose printer"), ". Your browser shows a list: pick a port marked ", h("b", "Paired"), " and press ", h("b", "Connect"), "."),
    h("li", "Label Lab checks it. If that port doesn't answer, press ", h("b", "Choose printer"), " again and pick the ", h("b", "other"), " “Paired” port. After that it finds the right one by itself."));
  /** Shows the browser's port list, then checks the printer. Call it from a click. → true / false / null (cancelled) */
  async function connectPrinter() {
    let id;
    try { id = await B.choosePort(); }
    catch (err) { if (err.name !== "NotFoundError") toast("Couldn't use that port: " + err.message, "err"); return null; }
    if (!id) return null;
    S.settings.port = id; saveSettings();
    await detectPrinter();
    return !!(S.info && S.info.ok && S.info.firmware);
  }
  function connectDialog() {
    const msg = h("div.connect-msg");
    return modal("Connect your printer", h("div", connectSteps(), msg), {
      actions: [
        { label: "Not now", value: false },
        { label: "Choose printer", icon: "plug-connected", primary: true, onClick: async (close) => {
          msg.className = "connect-msg"; msg.textContent = "Checking the printer…";
          const ok = await connectPrinter();
          if (ok) { toast("Printer connected!", "ok"); close(true); }
          else if (ok === false) { msg.className = "connect-msg warn"; msg.textContent = "⚠ " + NOT_ANSWERING; }
          else msg.textContent = "";
        } },
      ],
    });
  }
  async function printerDialog() {
    const portSel = h("select.select");
    const fillPorts = () => {
      portSel.innerHTML = "";
      for (const p of S.ports) portSel.append(h("option", { value: p.device, selected: p.device === S.port }, p.label));
      if (!S.ports.length) portSel.append(h("option", { value: "" }, B.canChoosePort ? "Not connected: press “Choose printer”" : "No serial ports found"));
    };
    fillPorts();
    portSel.onchange = () => { S.settings.port = portSel.value; S.port = portSel.value; saveSettings(); };
    const status = h("div.hint", S.info && S.info.ok ? `Firmware ${S.info.firmware} · battery level ${S.info.battery}` : "Not connected yet.");
    const check = async (btn) => { btn.disabled = true; await detectPrinter(); fillPorts(); status.textContent = S.info && S.info.ok && S.info.firmware ? `✅ Connected · firmware ${S.info.firmware} · battery level ${S.info.battery}` : "⚠ No answer. Is it switched on and nearby?" + (B.canChoosePort && S.ports.length < 2 ? " If it is, press “Choose printer” and pick the other “Paired” port." : ""); btn.disabled = false; };
    const choose = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      status.textContent = "Checking the printer…";
      const ok = await connectPrinter();
      fillPorts();
      status.textContent = ok ? `✅ Connected · firmware ${S.info.firmware} · battery level ${S.info.battery}` : ok === false ? "⚠ " + NOT_ANSWERING : "Not connected yet.";
      btn.disabled = false;
    };
    const tip = B.kind === "browser"
      ? (B.supported ? connectSteps()
        : h("span", "Designing works in any browser, but printing needs Chrome or Edge on a computer. Open this page in one of those to print."))
      : h("span", "Pair the printer in your Bluetooth settings first (Linux: also run `sudo rfcomm bind 0 <MAC> 1`). Label Lab picks the right port automatically.");
    const body = h("div",
      h("div.tip", icon("bluetooth"), tip),
      section("Printer port", h("div.row", h("div.grow", portSel),
        B.canChoosePort && B.supported ? h("button.btn", { onclick: choose }, icon("plug-connected"), "Choose printer") : null,
        h("button.btn", { onclick: (e) => check(e.currentTarget) }, icon("refresh"), "Check")), status),
      section("Model", seg(CATALOG.PRINTERS.map((p) => [p.id, p.name]), Ed.st.printer.id, (v) => { S.settings.printerId = v; Ed.setPrinter(v); lastW = Ed.labelSize().w; saveSettings(); renderFoot(); renderLabelbar(); }),
        h("div.hint", "M02 = 384 dots across. M02S / M02 Pro = 576 dots (300 dpi).")),
      section("Darkness", seg([[0, "Printer default"], [1, "Light"], [3, "Medium"], [5, "Dark"]], S.settings.density, (v) => { S.settings.density = v; saveSettings(); }),
        h("div.hint", "Darker is great for glitter & clear rolls, but uses more battery.")),
      section("Paper feed after printing", slider(S.settings.feedMm, 0, 20, 1, (v) => { S.settings.feedMm = v; saveSettings(); }, (v) => v + " mm")),
      section("Gap between copies", slider(S.settings.gapMm, 0, 15, 1, (v) => { S.settings.gapMm = v; saveSettings(); }, (v) => v + " mm")),
      toggle("Dotted cut line between copies", S.settings.cutMarks, (v) => { S.settings.cutMarks = v; saveSettings(); }),
      toggle("Print upside down", S.settings.flip, (v) => { S.settings.flip = v; saveSettings(); }, "Flip 180° if your labels come out the wrong way round."),
    );
    await modal("Printer", body, {
      actions: [
        { label: "Print test pattern", icon: "test-pipe", onClick: async () => { setPill("busy", "Printing test…"); const r = await B.testPrint(S.port, Ed.st.printer.dots); r.ok ? (toast(r.acked ? "Test pattern printed!" : "Test sent, but the printer didn't confirm", r.acked ? "ok" : "warn"), detectPrinter({ query: false })) : (toast(r.error, "err", 6000), setPill("err", "Print failed")); } },
        { label: "Done", primary: true, value: true },
      ],
    });
  }

  // ---------- printing ----------
  async function buildJob(varsList) {
    const dots = Ed.st.printer.dots;
    const imgs = [];
    const previews = [];
    for (const vars of varsList) {
      const label = await Ed.renderLabel(vars);
      const pc = Render.toPrintCanvas(label, { orientation: Ed.st.orientation, dots, flip: S.settings.flip });
      imgs.push(Render.mono(pc, { mode: "threshold" }));
      if (previews.length < 6) previews.push(Render.mono(label, { mode: "threshold" }).canvas);
    }
    const dp = Ed.st.printer.dpmm;
    const job = Render.stack(imgs, { gapRows: Math.round(S.settings.gapMm * dp), cutMarks: S.settings.cutMarks, tailRows: Math.round(S.settings.feedMm * dp) });
    return { job, previews, count: imgs.length };
  }
  async function doPrint({ skipPreview = false, batch: varsBatch = null } = {}) {
    if (!Ed.canvas.getObjects().length) return toast("The label is empty — add some text first!", "warn");
    const copies = clamp(parseInt($("#copies").value, 10) || 1, 1, 50);
    let varsList = varsBatch || Array.from({ length: copies }, () => ({}));
    if (varsBatch && copies > 1) varsList = varsBatch.flatMap((v) => Array(copies).fill(v));
    if (!varsList.length) return toast("The batch list is empty", "warn");
    Ed.canvas.discardActiveObject(); Ed.canvas.requestRenderAll();
    const { job, previews, count } = await buildJob(varsList);
    if (!skipPreview) {
      const paper = CATALOG.PAPERS.find((p) => p.id === Ed.st.paperId);
      const box = h("div.preview-box", h("div", { style: { display: "flex", flexDirection: Ed.st.orientation === "strip" ? "column" : "row", gap: "14px", alignItems: "center" } },
        previews.map((c) => {
          const maxW = Ed.st.orientation === "strip" ? 760 : 300;
          const s = Math.min(maxW / c.width, (Ed.st.orientation === "strip" ? (previews.length > 1 ? 170 : 320) : 440) / c.height, 3);
          c.style.width = c.width * s + "px"; c.style.height = c.height * s + "px";
          return h("div.pv-paper", { style: { background: paper.fx === "clear" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0/14px 14px" : paper.bg } }, c);
        })));
      const lenMm = (job.height / Ed.st.printer.dpmm).toFixed(0);
      const ok = await modal(count > 1 ? `Print ${count} labels?` : "Ready to print!", h("div", box,
        h("div.pv-stats", h("span", "Paper ", h("b", paper.name)), h("span", "Labels ", h("b", count)), h("span", "Paper used ", h("b", `≈ ${lenMm} mm`)),
          h("span", "Printer ", h("b", S.port ? portName(S.port) : "none"))),
        count > previews.length ? h("div.hint", { style: { textAlign: "center" } }, `Showing the first ${previews.length}.`) : null,
        h("div.hint", { style: { textAlign: "center" } }, "This is exactly what the printer will make — every dot.")),
      { wide: true, actions: [{ label: "Back to editing", value: false }, { label: count > 1 ? `Print ${count}` : "Print!", icon: "printer", primary: true, value: true }] });
      if (!ok) return;
    }
    await send(job);
  }
  async function send(job) {
    if (!B.supported) return toast("Printing needs Chrome or Edge on a computer. You can still design here and export the label.", "warn", 8000);
    // first print in the browser version: connect the printer first
    if (!S.port && B.canChoosePort && !(await connectDialog())) return;
    const packed = Render.pack(job);
    const btn = $("#btnPrint");
    btn.classList.add("busy");
    setPill("busy", "Printing…");
    try {
      const r = await B.print(S.port, packed, S.settings.density);
      if (r.ok && !r.acked) { toast(`Sent to ${portName(r.port)}, but the printer never confirmed — check the label, and that the printer is on and has paper.`, "warn", 8000); setPill("warn", "No confirmation from printer"); }
      else if (r.ok) { toast(`Printed! (${r.seconds}s on ${portName(r.port)})`, "ok"); confetti(); setPill("ok", portName(r.port) + " · ready"); }
      else { toast(r.error || "Print failed", "err", 7000); setPill("err", "Print failed — check printer"); }
    } catch (e) {
      toast((B.kind === "desktop" ? "Couldn't reach Label Lab's helper: " : "Printing failed: ") + e.message, "err", 7000);
    } finally {
      btn.classList.remove("busy");
    }
  }
  $("#btnPrint").onclick = (e) => doPrint({ skipPreview: e.shiftKey });
  $("#copiesMinus").onclick = () => ($("#copies").value = clamp((+$("#copies").value || 1) - 1, 1, 50));
  $("#copiesPlus").onclick = () => ($("#copies").value = clamp((+$("#copies").value || 1) + 1, 1, 50));

  // ---------- files ----------
  async function save() {
    const name = ($("#docName").value || "").trim() || Ed.st.name || "Untitled label";
    Ed.st.name = name;
    const doc = Ed.toDoc();
    doc.thumb = Ed.thumbnail();
    const r = await B.saveDesign({ ...doc, name });
    if (r.ok) toast(`Saved "${r.name}"`, "ok"); else toast(r.error || "Save failed", "err");
  }
  async function openDialog() {
    const r = await B.listDesigns();
    const grid = h("div.design-grid");
    const body = h("div", r.folder ? h("p.sub", "Saved in ", h("code", r.folder))
      : h("p.sub", "Saved in this browser on this computer. Use “Export this label” to keep a copy or move it to another computer."), grid);
    for (const d of r.designs) {
      const del = h("button.icon-btn.sm.danger.del", { title: "Delete", html: ti("trash", { size: 16 }) });
      const card = h("div.design", h("div.thumb", d.thumb ? h("img", { src: d.thumb }) : icon("tag")), h("div.nm", d.name), h("small", new Date(d.modified * 1000).toLocaleString()), del);
      card.onclick = async () => {
        const doc = await B.getDesign(d.name);
        await Ed.loadDoc(doc);
        afterDocLoad();
        $(".modal-back")._close(null);
        toast(`Opened "${d.name}"`, "ok", 1800);
      };
      del.onclick = async (e) => {
        e.stopPropagation();
        if (del.dataset.armed) { await B.deleteDesign(d.name); card.remove(); toast("Deleted", "info", 1500); }
        else { del.dataset.armed = 1; del.innerHTML = "Sure?"; del.style.width = "auto"; del.style.padding = "0 8px"; }
      };
      grid.append(card);
    }
    if (!r.designs.length) grid.append(h("div.empty", { style: { gridColumn: "1/-1" } }, "No saved labels yet. Press Save to keep one here!"));
    await modal("My labels", body, {
      wide: true, actions: [
        { label: "Import file…", icon: "upload", onClick: (close) => { close(null); $("#fileDesign").click(); } },
        { label: "Export this label", icon: "download", onClick: () => {
          const doc = Ed.toDoc();
          const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: "application/json" })), download: (Ed.st.name || "label") + ".label.json" });
          a.click();
        } },
        { label: "Close", primary: true, value: null },
      ],
    });
  }
  $("#fileDesign").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const doc = JSON.parse(await f.text());
      if (doc.app !== "labellab") throw new Error("not a Label Lab file");
      await Ed.loadDoc(doc);
      afterDocLoad();
    } catch (err) { toast("Couldn't open that file: " + err.message, "err"); }
  };
  function afterDocLoad() {
    S.settings.printerId = Ed.st.printer.id;
    $("#docName").value = Ed.st.name;
    lastW = Ed.labelSize().w;
    applyPaper(); renderLabelbar(); renderFoot(); renderProps(); renderDrawer();
  }
  $("#btnSave").onclick = save;
  $("#btnOpen").onclick = openDialog;
  $("#btnNew").onclick = async () => {
    const choice = await modal("New label", h("div", h("p.sub", "Start fresh or from a template?")), {
      actions: [{ label: "Blank label", value: "blank" }, { label: "Pick a template", primary: true, value: "tpl" }],
    });
    if (!choice) return;
    Ed.clear();
    Ed.st.name = "Untitled label";
    $("#docName").value = Ed.st.name;
    S.panel = choice === "tpl" ? "templates" : "text";
    renderRail(); renderDrawer(); renderProps();
  };
  $("#docName").onchange = (e) => { Ed.st.name = e.target.value; Ed.changed(); };
  $("#btnUndo").onclick = () => Ed.undo();
  $("#btnRedo").onclick = () => Ed.redo();
  $("#zoomIn").onclick = () => Ed.setZoom(Ed.st.userZoom * 1.2);
  $("#zoomOut").onclick = () => Ed.setZoom(Ed.st.userZoom / 1.2);
  $("#zoomVal").onclick = () => Ed.setZoom(1);

  // ---------- editor events ----------
  const propsSoon = debounce(renderProps, 30);
  Ed.on("selection", () => { propsSoon(); refreshDrawerIf("qr", "barcode", "text", "clipart", "layers", "batch"); });
  Ed.on("size", () => { layoutPaper(); });
  Ed.on("doc", () => afterDocLoad());
  Ed.on("history", () => { $("#btnUndo").disabled = !Ed.canUndo(); $("#btnRedo").disabled = !Ed.canRedo(); });
  Ed.on("changed", debounce(() => refreshDrawerIf("layers"), 200));
  Ed.on("textchange", () => {
    // keep the Quick panel in sync when typing directly on the label
    const o = Ed.active();
    if (o && o.ll && o.ll.region) { /* typed on canvas: keep size the user sees */ }
    if (S.panel === "quick" && document.activeElement.tagName !== "TEXTAREA" && document.activeElement.tagName !== "INPUT") renderDrawer();
  });
  window.addEventListener("resize", debounce(() => Ed.resize(), 60));

  // keyboard
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || (Ed.active() && Ed.active().isEditing);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "p") { e.preventDefault(); doPrint({ skipPreview: e.shiftKey }); return; }
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
    if (mod && e.key.toLowerCase() === "o") { e.preventDefault(); openDialog(); return; }
    if (typing) return;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? Ed.redo() : Ed.undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); Ed.redo(); return; }
    if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); Ed.duplicate(); return; }
    if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); const all = Ed.canvas.getObjects().filter((o) => o.selectable !== false); if (all.length) { Ed.canvas.setActiveObject(new fabric.ActiveSelection(all, { canvas: Ed.canvas })); Ed.canvas.requestRenderAll(); } return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (Ed.active()) { e.preventDefault(); Ed.remove(); } return; }
    if (e.key === "Escape") { Ed.canvas.discardActiveObject(); Ed.canvas.requestRenderAll(); return; }
    const step = e.shiftKey ? 10 : 1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key] && Ed.nudge(...arrows[e.key])) e.preventDefault();
  });
  // paste & drop pictures
  document.addEventListener("paste", (e) => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) { e.preventDefault(); addImageFile(f); }
  });
  const stage = $("#stage");
  stage.addEventListener("dragover", (e) => { e.preventDefault(); stage.classList.add("dragging"); });
  stage.addEventListener("dragleave", (e) => { if (!stage.contains(e.relatedTarget)) stage.classList.remove("dragging"); });
  stage.addEventListener("drop", (e) => {
    e.preventDefault(); stage.classList.remove("dragging");
    const f = [...e.dataTransfer.files][0];
    if (!f) return;
    if (/\.json$/i.test(f.name)) { const dt = new DataTransfer(); dt.items.add(f); $("#fileDesign").files = dt.files; $("#fileDesign").onchange({ target: $("#fileDesign") }); }
    else addImageFile(f);
  });
  // click on empty stage → deselect
  stage.addEventListener("mousedown", (e) => { if (e.target === stage || e.target.id === "roll") { Ed.canvas.discardActiveObject(); Ed.canvas.requestRenderAll(); } });

  B.startLifecycle();

  // ---------- start ----------
  setMode(S.settings.mode || "simple");
  applyPaper();
  let restored = false;
  try {
    const saved = localStorage.getItem("labellab.autosave");
    if (saved) { const doc = JSON.parse(saved); if (doc.fabric && doc.fabric.objects && doc.fabric.objects.length) { await Ed.loadDoc(doc); restored = true; } }
  } catch (err) { console.warn("autosave restore failed", err); }
  if (!restored) await Templates.apply(Templates.list[0]);
  lastW = Ed.labelSize().w;
  afterDocLoad();
  document.body.classList.remove("booting");
  detectPrinter();
  // prerender template thumbnails in the background
  setTimeout(async () => { for (const t of Templates.list) await templateThumb(t); }, 800);
  window.__LL = { S, Ed, doPrint, buildJob };
})();
