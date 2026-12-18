// Small shared helpers.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Hyperscript: h('div.card#x', {onclick}, children...) */
function h(tag, attrs, ...kids) {
  const m = tag.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement(m[1] || "div");
  (m[2].match(/[.#][\w-]+/g) || []).forEach((t) =>
    t[0] === "." ? el.classList.add(t.slice(1)) : (el.id = t.slice(1)));
  if (attrs && (attrs.constructor !== Object)) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) sk.startsWith("--") ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    else if (k === "html") el.innerHTML = v;
    else if (k in el && k !== "list" && k !== "form") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(9)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Tabler icon as an inline SVG string (UI chrome). */
function ti(name, { filled = false, size = 20, stroke = 2 } = {}) {
  const ic = window.TABLER_ICONS[name];
  if (!ic) return "";
  const useFill = filled && ic.f;
  const body = useFill ? ic.f : ic.o || ic.f;
  return useFill || !ic.o
    ? `<svg class="ti" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor">${body}</svg>`
    : `<svg class="ti" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
const icon = (name, opts) => h("span.ico", { html: ti(name, opts) });

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const todayStr = () => new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

const api = {
  async get(path) {
    const r = await fetch(path);
    return r.json();
  },
  async post(path, body, method = "POST") {
    const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (!r.ok && j.ok === undefined) j.ok = false;
    return j;
  },
  del: (path) => fetch(path, { method: "DELETE" }).then((r) => r.json()),
};

function toast(msg, kind = "info", ms = 3200) {
  const box = $("#toasts");
  const ic = { info: "info-circle", ok: "circle-check", err: "alert-triangle", warn: "alert-circle" }[kind];
  const t = h("div.toast." + kind, icon(ic), h("span", msg));
  box.append(t);
  requestAnimationFrame(() => t.classList.add("in"));
  setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }, ms);
}

/** Celebration! */
function confetti() {
  const c = h("canvas.confetti");
  document.body.append(c);
  const ctx = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const colors = ["#7c5cff", "#ff4fa3", "#ffb547", "#3ee0b5", "#4fb3ff", "#fff"];
  const bits = Array.from({ length: 160 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6, h: 3 + Math.random() * 5, c: colors[(Math.random() * colors.length) | 0],
  }));
  let frames = 0;
  (function tick() {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const b of bits) {
      b.vy += 0.35; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
    }
    if (++frames < 150) requestAnimationFrame(tick); else c.remove();
  })();
}

/** Promise-based modal. content: Node; returns close fn via resolve. */
function modal(title, content, { wide = false, actions = [] } = {}) {
  return new Promise((resolve) => {
    const close = (v) => { back.classList.remove("in"); setTimeout(() => back.remove(), 200); document.removeEventListener("keydown", esc); resolve(v); };
    const esc = (e) => { if (e.key === "Escape") close(null); };
    const foot = actions.length
      ? h("div.modal-foot", actions.map((a) => h("button.btn" + (a.primary ? ".primary" : "") + (a.cls ? "." + a.cls : ""), {
          onclick: () => (a.onClick ? a.onClick(close) : close(a.value)),
        }, a.icon ? icon(a.icon) : null, a.label)))
      : null;
    const back = h("div.modal-back", { onmousedown: (e) => { if (e.target === back) close(null); } },
      h("div.modal" + (wide ? ".wide" : ""),
        h("div.modal-head", h("h2", title), h("button.icon-btn", { onclick: () => close(null), title: "Close", html: ti("x") })),
        h("div.modal-body", content), foot));
    document.body.append(back);
    document.addEventListener("keydown", esc);
    requestAnimationFrame(() => back.classList.add("in"));
    back._close = close;
  });
}
