// Where printing and saving happen. The editor is the same everywhere; only this layer differs:
//
//   desktop : the Python helper (labellab/app.py) serves the page on 127.0.0.1 and does the
//             work behind /api/*.
//   browser : the page is hosted on the web (GitHub Pages) with no helper. It talks to the
//             printer with the Web Serial API (Chrome / Edge) and keeps designs in IndexedDB.
//
// Both objects must offer the same methods (see METHODS); tests/test_web_parity.py checks it.
// They return the same shapes the desktop API returns, so ui.js never needs to know which one
// it has, apart from Backend.kind for wording and the "Choose printer" button.

// Web Serial only works on secure pages: hop from http:// to https:// on the web.
const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
if (location.protocol === "http:" && !LOOPBACK) location.replace("https:" + location.href.slice(5));

window.Backends = (() => {
  const METHODS = ["getSettings", "saveSettings", "ports", "choosePort", "info", "print", "testPrint",
    "listDesigns", "getDesign", "saveDesign", "deleteDesign", "startLifecycle"];

  // ------------------------------------------------------------------ desktop
  const desktop = {
    kind: "desktop",
    canChoosePort: false,
    supported: true,
    getSettings: () => api.get("/api/settings"),
    saveSettings: (s) => api.post("/api/settings", s),
    ports: () => api.get("/api/ports"),
    choosePort: async () => null,
    info: (port) => api.get("/api/info?port=" + encodeURIComponent(port)),
    print: (port, packed, density) => api.post("/api/print", {
      port, widthBytes: packed.widthBytes, height: packed.height, data: Render.b64(packed.data), density: density || null,
    }),
    testPrint: (port, dots) => api.post("/api/test", { port, dots }),
    listDesigns: () => api.get("/api/designs"),
    getDesign: (name) => api.get("/api/design?name=" + encodeURIComponent(name)),
    saveDesign: (doc) => api.post("/api/design", doc),
    deleteDesign: (name) => api.del("/api/design?name=" + encodeURIComponent(name)),
    startLifecycle() {
      // heartbeat so the helper quits when the window is closed
      const ping = () => fetch("/api/ping", { method: "POST" }).catch(() => {});
      ping();
      setInterval(ping, 5000);
      window.addEventListener("pagehide", () => navigator.sendBeacon("/api/bye", "{}"));
    },
  };

  // ------------------------------------------------------------------ browser
  const SPP_UUID = "00001101-0000-1000-8000-00805f9b34fb"; // Bluetooth Serial Port Profile
  const SETTINGS_KEY = "labellab.settings";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Same rule as labellab/paths.py safe_name, so names match between versions. */
  function safeName(name) {
    name = (name || "").trim().replace(/[^\p{L}\p{N}_\- .()&'!]+/gu, "_").slice(0, 80).replace(/^[ .]+|[ .]+$/g, "");
    return name || "Untitled";
  }

  // --- designs in IndexedDB (localStorage is too small for pictures) ---
  let dbp = null;
  function db() {
    dbp ??= new Promise((resolve, reject) => {
      const rq = indexedDB.open("labellab", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("designs", { keyPath: "name" });
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
    return dbp;
  }
  async function store(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction("designs", mode);
      const rq = fn(tx.objectStore("designs"));
      tx.oncomplete = () => resolve(rq && rq.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Web Serial ---
  // The browser remembers which ports the user allowed, but not their COM names, so a port's
  // id here is its position in navigator.serial.getPorts().
  const hasSerial = typeof navigator !== "undefined" && "serial" in navigator;
  let lock = Promise.resolve();
  function exclusive(fn) {
    // one job at a time; the time limit is a backstop so a stuck job can't block the rest
    const guarded = () => within(fn(), 180000, "The printer took too long. Switch it off and on, then try again.");
    const run = lock.then(guarded, guarded);
    lock = run.catch(() => {});
    return run;
  }
  async function grantedPorts() {
    if (!hasSerial) return [];
    return navigator.serial.getPorts();
  }
  function describe(p, i) {
    const info = p.getInfo ? p.getInfo() : {};
    const bt = !!info.bluetoothServiceClassId;
    // Windows COM ports carry no name or number here, only their order.
    const name = bt ? "Bluetooth printer" : info.usbVendorId ? "USB serial port" : "Serial port";
    return { device: "port" + i, name, label: `${name} #${i + 1}`, bt };
  }
  async function findPort(id) {
    const all = await grantedPorts();
    const i = parseInt(String(id || "").replace(/^port/, ""), 10);
    return all[i] || null;
  }

  /** Rejects if `p` hasn't settled after `ms`. Bluetooth ports can hang instead of failing. */
  function within(p, ms, msg) {
    let t;
    return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })])
      .finally(() => clearTimeout(t));
  }
  const links = new Map(); // port → its open link, so a stuck one can be torn down

  /**
   * Open a port and collect everything it sends into a buffer until close().
   * Windows makes two COM ports per paired printer and only one of them prints: on the other,
   * open or write can simply never finish. Every step therefore has a time limit, and close()
   * always lets go of the port, so one bad port can't block the next attempt.
   */
  async function openLink(port) {
    if (links.has(port)) await links.get(port).close();
    const open = () => within(port.open({ baudRate: 115200, bufferSize: 8192 }), 12000,
      "The printer didn't answer on this port. Is it switched on? If it is, try the other port.");
    try {
      await open();
    } catch (e) {
      if (e.name !== "InvalidStateError") throw new Error(e.name === "Error" ? e.message
        : `Couldn't open the printer port. Is the printer switched on and paired? (${e.message})`);
      // left open by an attempt that timed out: close it and start again
      await within(port.close(), 3000, "The port is stuck. Reload the page and try again.");
      await open();
    }
    const link = { rx: [], last: 0 };
    const reader = port.readable.getReader();
    const writer = port.writable.getWriter();
    const pump = (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length) { for (const b of value) link.rx.push(b); link.last = performance.now(); }
        }
      } catch { /* port went away */ }
    })();
    link.write = (bytes) => within(writer.write(bytes), 15000,
      "The printer stopped taking data. Is it switched on? If it is, try the other port.");
    link.clear = () => { link.rx = []; link.last = 0; };
    let closing = null;
    link.close = () => (closing ??= (async () => {
      const quick = (p) => within(Promise.resolve(p), 2000, "timeout").catch(() => {});
      await quick(reader.cancel());
      await quick(pump);
      try { reader.releaseLock(); } catch { /* ignore */ }
      await quick(writer.abort()); // drop anything still queued for a port that isn't listening
      try { writer.releaseLock(); } catch { /* ignore */ }
      await quick(port.close());
      links.delete(port);
    })());
    links.set(port, link);
    return link;
  }

  /**
   * Stream a job and keep the link open until the printer is done: the same approach as
   * printer.send() in Python. Bluetooth COM drivers report writes as finished long before the
   * bytes reach the printer, so we wait for its answers to the status queries in the footer,
   * which it sends only after it has printed everything before them.
   */
  async function sendJob(portId, packets, rows) {
    const port = await findPort(portId);
    if (!port) return { ok: false, error: "No printer chosen. Click the printer button at the top and choose your M02." };
    return exclusive(async () => {
      const data = M02.concat(packets);
      const started = performance.now();
      const deadline = started + 8000 + rows * 15;
      let link;
      try {
        link = await openLink(port);
      } catch (e) {
        return { ok: false, error: e.message };
      }
      try {
        await sleep(400); // let the RFCOMM link come up
        link.clear();
        for (let off = 0; off < data.length; off += 512) await link.write(data.subarray(off, off + 512));
        while (performance.now() < deadline) {
          if (link.rx.length && performance.now() - link.last > 800) break;
          await sleep(50);
        }
        await sleep(200);
        return { ok: true, port: portId, bytes: data.length, acked: link.rx.length > 0, seconds: Math.round((performance.now() - started) / 100) / 10 };
      } catch (e) {
        return { ok: false, error: `Lost connection to the printer while printing (${e.message})` };
      } finally {
        await link.close();
      }
    });
  }

  const browser = {
    kind: "browser",
    canChoosePort: true,
    supported: hasSerial,
    async getSettings() {
      try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; }
    },
    async saveSettings(s) {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
      return { ok: true };
    },
    async ports() {
      const ports = (await grantedPorts()).map(describe);
      const best = (ports.find((p) => p.bt) || ports[0] || {}).device || null;
      return { ports, best };
    },
    /** Shows the browser's port picker. Must be called from a click. */
    async choosePort() {
      if (!hasSerial) return null;
      const chosen = await navigator.serial.requestPort({ allowedBluetoothServiceClassIds: [SPP_UUID] });
      const all = await grantedPorts();
      const i = all.indexOf(chosen);
      return i < 0 ? null : "port" + i;
    },
    async info(portId) {
      const port = await findPort(portId);
      if (!port) return { ok: false, error: "no port" };
      return exclusive(async () => {
        const info = {};
        let link;
        try {
          link = await openLink(port);
          const ask = async (cmd, n) => {
            link.clear();
            await link.write(Uint8Array.from(cmd));
            const until = performance.now() + 2500;
            while (link.rx.length < n && performance.now() < until) await sleep(30);
            return link.rx.slice(0, n);
          };
          let r = await ask(M02.QUERY.firmware, 5);
          if (r.length === 5) info.firmware = `${r[4]}.${r[3]}.${r[2]}`;
          else return { ok: false, error: "The printer didn't answer on this port." };
          r = await ask(M02.QUERY.battery, 3);
          if (r.length === 3) info.battery = r[2];
          r = await ask(M02.QUERY.paper, 3);
          if (r.length === 3) info.paper = r[2];
          info.ok = true;
        } catch (e) {
          info.ok = false;
          info.error = e.message;
        } finally {
          if (link) await link.close();
        }
        return info;
      });
    },
    async print(portId, packed, density) {
      return sendJob(portId, M02.buildJob(packed, density), packed.height);
    },
    async testPrint(portId, dots) {
      const bmp = M02.testPattern(dots);
      return sendJob(portId, M02.buildJob(bmp), bmp.height);
    },
    async listDesigns() {
      const all = (await store("readonly", (s) => s.getAll())) || [];
      all.sort((a, b) => b.modified - a.modified);
      return { designs: all.map((d) => ({ name: d.name, modified: d.modified, thumb: d.doc.thumb || "" })), folder: null };
    },
    async getDesign(name) {
      const rec = await store("readonly", (s) => s.get(safeName(name)));
      if (!rec) throw new Error("not found");
      return rec.doc;
    },
    async saveDesign(doc) {
      const name = safeName(doc.name);
      try {
        await store("readwrite", (s) => s.put({ name, modified: Date.now() / 1000, doc: { ...doc, name } }));
      } catch (e) {
        return { ok: false, error: "Couldn't save in this browser: " + e.message };
      }
      return { ok: true, name };
    },
    async deleteDesign(name) {
      await store("readwrite", (s) => s.delete(safeName(name)));
      return { ok: true };
    },
    startLifecycle() { /* nothing to keep alive */ },
  };

  return { METHODS, desktop, browser, safeName };
})();

/** Picks the backend: the desktop helper if this page was served by it, otherwise the browser. */
window.Backend = null;
window.backendReady = (async () => {
  let kind = "browser";
  if (LOOPBACK) {
    try {
      const r = await fetch("/api/hello", { cache: "no-store" });
      if (r.ok && (await r.json()).app === "labellab") kind = "desktop";
    } catch { /* no helper: plain static server */ }
  }
  window.Backend = Backends[kind];
  document.documentElement.dataset.backend = kind;
  return window.Backend;
})();
