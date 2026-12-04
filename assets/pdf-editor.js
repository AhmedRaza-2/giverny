/* Giverny PDF editor. Runs entirely in the browser: PDF.js renders pages, pdf-lib writes the edited file.
 * Nothing is uploaded. Edits live in an overlay (S.items, in page points with a top-left origin) and are
 * baked into the PDF on download. Page-level operations (rotate, delete, reorder, merge) rebuild the file
 * first, so they flatten any edits made so far. */
import * as pdfjs from "/assets/vendor/pdfjs/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = "/assets/vendor/pdfjs/pdf.worker.min.mjs";
const { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle } = window.PDFLib;
const DOC_OPTS = { cMapUrl: "/assets/vendor/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/assets/vendor/pdfjs/standard_fonts/", wasmUrl: "/assets/vendor/pdfjs/wasm/", iccUrl: "/assets/vendor/pdfjs/iccs/" };
const OPS = pdfjs.OPS;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const track = (n, p) => { try { window.giverny && window.giverny.track(n, p); } catch {} };
const uid = () => Math.random().toString(36).slice(2, 9);
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const DPR = Math.min(window.devicePixelRatio || 1, 2);

let toastT;
function toast(msg, ms = 3200) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms); }
const killDoc = d => { try { if (d) (d.loadingTask || d).destroy(); } catch {} };
const hint = m => { $("#pe-hint").textContent = m; };

/* ---------------- fonts ---------------- */
const FAM = {
  helvetica: { label: "Sans (Helvetica)", css: 'Helvetica, Arial, "Liberation Sans", sans-serif', std: ["Helvetica", "HelveticaBold", "HelveticaOblique", "HelveticaBoldOblique"], asc: 0.905, desc: 0.212 },
  times: { label: "Serif (Times)", css: '"Times New Roman", Times, "Liberation Serif", serif', std: ["TimesRoman", "TimesRomanBold", "TimesRomanItalic", "TimesRomanBoldItalic"], asc: 0.891, desc: 0.216 },
  courier: { label: "Mono (Courier)", css: '"Courier New", Courier, "Liberation Mono", monospace', std: ["Courier", "CourierBold", "CourierOblique", "CourierBoldOblique"], asc: 0.832, desc: 0.3 },
  geist: { label: "Geist", css: 'GivernyGeist, sans-serif', file: ["/assets/vendor/Geist-400.woff2", "/assets/vendor/Geist-600.woff2"], asc: 0.92, desc: 0.24 }
};
const famOf = key => FAM[key] || FAM.helvetica;
const fileCache = new Map();
async function fileBytes(url) { if (!fileCache.has(url)) fileCache.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => new Uint8Array(b))); return fileCache.get(url); }
function guessFont(name = "") {
  const n = name.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/.test(n), italic = /italic|oblique/.test(n);
  const font = /courier|mono|consolas|menlo|typewriter/.test(n) ? "courier" : /times|serif|georgia|garamond|minion|palatino|cambria|bookman|roman/.test(n) && !/sans/.test(n) ? "times" : "helvetica";
  return { font, bold, italic };
}

/* ---------------- state ---------------- */
const S = {
  bytes: null, name: "document.pdf", doc: null, pages: [], items: [], zoom: 1.25, tool: "select", sel: null,
  hist: [], histIdx: -1, imgs: new Map(), customFonts: new Map(), pendingImage: null, busy: false, dirty: false, selbox: null,
  def: {
    text: { font: "helvetica", bold: false, italic: false, size: 14, color: "#111111", align: "left", lh: 1.2, opacity: 1 },
    rect: { fill: null, stroke: "#E5484D", sw: 2, opacity: 1 }, ellipse: { fill: null, stroke: "#E5484D", sw: 2, opacity: 1 },
    line: { fill: null, stroke: "#E5484D", sw: 2, opacity: 1 }, pen: { fill: null, stroke: "#1F3FFF", sw: 2.5, opacity: 1 },
    highlight: { fill: "#FFEB3B", stroke: null, sw: 1, opacity: 0.4 }, whiteout: { fill: "#FFFFFF", stroke: null, sw: 1, opacity: 1 }
  }
};
const DRAW_TOOLS = new Set(["rect", "ellipse", "line", "pen", "highlight", "whiteout", "image"]);
const shapeTool = t => ["rect", "ellipse", "line", "pen", "highlight", "whiteout"].includes(t);

/* ---------------- opening files ---------------- */
async function readFile(file) {
  if (!file) return;
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast("That doesn’t look like a PDF."); return; }
  if (file.size > 250 * 1024 * 1024) { toast("That file is very large (over 250 MB). Try a smaller one."); return; }
  if (S.dirty && S.bytes && !confirm("Open a different PDF? Your unsaved edits will be lost.")) return;
  await openBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

async function openBytes(bytes, name) {
  busy("Opening…");
  try {
    let working = bytes, note = "";
    try { await PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) {
      // pdf-lib can't edit this file (encrypted, or unusual structure): convert pages to images so it still opens.
      const pw = await tryOpenPdfjs(bytes);
      if (!pw.ok) { busy(null); return; }
      busy("Converting pages…");
      working = await rasterize(bytes, pw.password);
      note = "This PDF uses features the editor can’t change directly, so its pages were converted to images. You can still add text, images and shapes, and cover areas.";
    }
    S.bytes = working; S.name = name || "document.pdf"; S.items = []; S.sel = null; S.hist = []; S.histIdx = -1; S.dirty = false;
    $("#pe-start").hidden = true; $("#pe-app").hidden = false;   // visible first, so "fit to width" can measure the real space
    await reloadDoc(true);
    commit(true);
    $("#pe-name").textContent = S.name;
    hint(note || "Click any text or picture on the page to edit it.");
    if (note) toast(note, 7000);
    track("pdf_open", { pages: S.pages.length });
    $("#pe-app").scrollIntoView({ block: "start" });
  } catch (e) {
    console.error(e); toast("Couldn’t open that PDF. It may be damaged.");
    if (!S.pages.length) { $("#pe-app").hidden = true; $("#pe-start").hidden = false; }
  } finally { busy(null); }
}

async function tryOpenPdfjs(bytes) {
  let password;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const doc = await pdfjs.getDocument({ data: bytes.slice(), password, ...DOC_OPTS }).promise; killDoc(doc); return { ok: true, password };
    } catch (e) {
      if (e && e.name === "PasswordException") {
        password = prompt(e.code === 2 ? "Wrong password. Try again:" : "This PDF is password-protected. Enter the password:");
        if (password == null) return { ok: false };
      } else { toast("Couldn’t read that PDF. It may be damaged."); return { ok: false }; }
    }
  }
  return { ok: false };
}

/* ---------------- rendering ---------------- */
let io = null, ioRoot = null;
async function reloadDoc(fit) {
  killDoc(S.doc);
  S.doc = await pdfjs.getDocument({ data: S.bytes.slice(), ...DOC_OPTS }).promise;
  S.pages = [];
  for (let i = 1; i <= S.doc.numPages; i++) {
    const proxy = await S.doc.getPage(i);
    const vp = proxy.getViewport({ scale: 1 });
    S.pages.push({ proxy, w: vp.width, h: vp.height, rendered: false, boxes: null, imgBoxes: null });
  }
  if (fit) {
    const avail = ($("#pe-scroll").clientWidth || 800) - 36, maxW = Math.max(...S.pages.map(p => p.w));
    S.zoom = clampN(Math.round((avail / maxW) * 20) / 20, 0.4, 1.6);
  }
  buildDom(); buildThumbs();
}

function buildDom() {
  const doc = $("#pe-doc"); doc.innerHTML = "";
  S.selbox = null;
  if (io) io.disconnect();
  ioRoot = $("#pe-scroll");
  io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) ensureRendered(+e.target.dataset.p); }, { root: ioRoot, rootMargin: "700px 0px" });
  S.pages.forEach((P, i) => {
    const pg = document.createElement("div"); pg.className = "pg"; pg.dataset.p = i;
    pg.innerHTML = `<canvas></canvas><div class="stage"><div class="lyr hit"></div><div class="lyr cov"></div><div class="lyr its"></div></div><span class="pg-no">${i + 1}</span>`;
    doc.appendChild(pg); P.el = pg; P.canvas = $("canvas", pg); P.stage = $(".stage", pg);
    P.hit = $(".hit", pg); P.cov = $(".cov", pg); P.its = $(".its", pg);
    P.stage.dataset.p = i;
    bindStage(P, i);
    io.observe(pg);
  });
  sizePages();
  mountAll();
}

function sizePages() {
  S.pages.forEach(P => {
    P.el.style.width = P.w * S.zoom + "px"; P.el.style.height = P.h * S.zoom + "px";
    P.stage.style.width = P.w + "px"; P.stage.style.height = P.h + "px"; P.stage.style.transform = `scale(${S.zoom})`;
  });
  $("#pe-zoom").textContent = Math.round(S.zoom * 100) + "%";
}

const renderLock = new Map();
async function ensureRendered(i) {
  const P = S.pages[i]; if (!P) return;
  if (P.rendered && P.renderedZoom === S.zoom) return;
  if (renderLock.get(i) === S.zoom) return;
  renderLock.set(i, S.zoom);
  try {
    if (P.task) { try { P.task.cancel(); } catch {} }
    const vp = P.proxy.getViewport({ scale: S.zoom * DPR });
    const cv = document.createElement("canvas"); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    P.task = P.proxy.render({ canvasContext: cv.getContext("2d", { willReadFrequently: true }), viewport: vp, canvas: cv });
    await P.task.promise;
    P.canvas.width = cv.width; P.canvas.height = cv.height; P.canvas.getContext("2d").drawImage(cv, 0, 0);
    P.offscreen = cv; P.rendered = true; P.renderedZoom = S.zoom;
    if (!P.boxes) await loadHits(i);
  } catch (e) { if (!(e && e.name === "RenderingCancelledException")) console.warn("render", e); }
  finally { if (renderLock.get(i) === S.zoom) renderLock.delete(i); }
}

function setZoom(z) {
  z = clampN(Math.round(z * 100) / 100, 0.3, 3.5); if (z === S.zoom) return;
  S.zoom = z; sizePages(); S.pages.forEach((P, i) => { P.rendered = false; io.unobserve(P.el); io.observe(P.el); }); positionSelbox();
}

/* ---------------- existing text and images ---------------- */
async function loadHits(i) {
  const P = S.pages[i];
  P.boxes = []; P.imgBoxes = [];
  try {
    const vp = P.proxy.getViewport({ scale: 1 });
    const tc = await P.proxy.getTextContent();
    const runs = []; let cur = null;
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = pdfjs.Util.transform(vp.transform, it.transform);
      const size = Math.hypot(t[2], t[3]);
      if (size < 2 || Math.abs(t[1]) > 0.2 * size || Math.abs(t[2]) > 0.2 * size) continue; // rotated or sheared text
      const x = t[4], y = t[5], w = it.width * (vp.scale || 1);
      if (cur && cur.fontName === it.fontName && Math.abs(cur.y - y) < 0.35 * size && Math.abs(cur.size - size) < 0.6) {
        const gap = x - cur.end;
        if (gap > -0.35 * size && gap < 0.6 * size) {
          if (gap > 0.12 * size && !cur.str.endsWith(" ") && !it.str.startsWith(" ")) cur.str += " ";
          cur.str += it.str; cur.end = x + w; continue;
        }
      }
      cur = { x, y, size, fontName: it.fontName, str: it.str, end: x + w }; runs.push(cur);
    }
    P.boxes = runs.map((r, k) => {
      let name = "", bold = false, italic = false, fb = (tc.styles[r.fontName] || {}).fontFamily || "";
      try { const f = P.proxy.commonObjs.get(r.fontName); if (f) { name = [f.name, f.loadedName].filter(Boolean).join(" "); bold = !!(f.bold || f.black); italic = !!f.italic; fb = f.fallbackName || fb; } } catch {}
      return { key: `${i}:${k}:${r.str.slice(0, 12)}`, x: r.x, y: r.y, w: r.end - r.x, size: r.size, str: r.str, fontName: name, bold, italic, fb };
    });
    try {
      const ol = await P.proxy.getOperatorList(); const stack = []; let ctm = [1, 0, 0, 1, 0, 0];
      const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
      for (let k = 0; k < ol.fnArray.length; k++) {
        const fn = ol.fnArray[k], a = ol.argsArray[k];
        if (fn === OPS.save) stack.push(ctm);
        else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (fn === OPS.transform) ctm = mul(ctm, a);
        else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (a && a[0]) ctm = mul(ctm, a[0]); }
        else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
        else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintJpegXObject) {
          const m = pdfjs.Util.transform(vp.transform, ctm); const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
          const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
          if (b.w > 8 && b.h > 8 && b.w < P.w * 1.5) P.imgBoxes.push(b);
        }
      }
    } catch (e) { /* images stay non-clickable */ }
  } catch (e) { console.warn("hits", e); }
  buildHits(i);
}

function buildHits(i) {
  const P = S.pages[i]; P.hit.innerHTML = "";
  (P.imgBoxes || []).forEach((b, k) => {
    const d = document.createElement("div"); d.className = "imgbox"; d.title = "Picture: click to replace or remove";
    Object.assign(d.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
    d.addEventListener("click", e => { e.stopPropagation(); imagePopup(i, b, d); });
    P.hit.appendChild(d);
  });
  (P.boxes || []).forEach(b => {
    const d = document.createElement("div"); d.className = "orig"; d.dataset.key = b.key; d.title = "Click to edit this text";
    Object.assign(d.style, { left: b.x - 1 + "px", top: b.y - b.size * 0.92 + "px", width: b.w + 2 + "px", height: b.size * 1.2 + "px" });
    d.addEventListener("click", e => { e.stopPropagation(); editOriginal(i, b); });
    P.hit.appendChild(d);
  });
  refreshHits();
}
function refreshHits() {
  const done = new Set(S.items.filter(i => i.origKey).map(i => i.origKey));
  $$(".orig").forEach(d => { d.style.display = done.has(d.dataset.key) ? "none" : ""; });
}

/* Sample the rendered page for the background and text colour under a box (view points). */
async function sample(i, b, pad = 2) {
  await ensureRendered(i);
  const P = S.pages[i], cv = P.offscreen; if (!cv) return { bg: "#FFFFFF", fg: "#111111" };
  const k = cv.width / P.w, ctx = cv.getContext("2d", { willReadFrequently: true });
  const cl = (v, m) => Math.max(0, Math.min(m - 1, Math.round(v)));
  const x0 = cl((b.x - pad) * k, cv.width), y0 = cl((b.y - pad) * k, cv.height), x1 = cl((b.x + b.w + pad) * k, cv.width), y1 = cl((b.y + b.h + pad) * k, cv.height);
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  let data; try { data = ctx.getImageData(x0, y0, w, h).data; } catch { return { bg: "#FFFFFF", fg: "#111111" }; }
  const q = (r, g, bl) => ((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3);
  const counts = new Map(); const ring = Math.max(1, Math.round(pad * k));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= ring && x < w - ring && y >= ring && y < h - ring) continue;
    const o = (y * w + x) * 4; const key = q(data[o], data[o + 1], data[o + 2]);
    const c = counts.get(key) || { n: 0, r: 0, g: 0, b: 0 }; c.n++; c.r += data[o]; c.g += data[o + 1]; c.b += data[o + 2]; counts.set(key, c);
  }
  let best = null; for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  const bg = best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : [255, 255, 255];
  let far = [];
  for (let y = ring; y < h - ring; y++) for (let x = ring; x < w - ring; x++) {
    const o = (y * w + x) * 4; const d = Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]);
    far.push([d, data[o], data[o + 1], data[o + 2]]);
  }
  far.sort((a, b2) => b2[0] - a[0]); const top = far.slice(0, Math.max(3, Math.floor(far.length * 0.04)));
  let fg = [17, 17, 17];
  if (top.length && top[0][0] > 60) fg = [0, 1, 2].map(c => Math.round(top.reduce((s, t) => s + t[c + 1], 0) / top.length));
  const hex = a => "#" + a.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  return { bg: hex(bg), fg: hex(fg) };
}

async function editOriginal(i, b) {
  const existing = S.items.find(it => it.origKey === b.key); if (existing) { select(existing); startEdit(existing); return; }
  const col = await sample(i, { x: b.x, y: b.y - b.size * 0.92, w: b.w, h: b.size * 1.2 });
  const g = guessFont(b.fontName); g.bold = g.bold || b.bold; g.italic = g.italic || b.italic;
  if (g.font === "helvetica" && !/sans|helvet|arial/i.test(b.fontName)) g.font = b.fb === "monospace" ? "courier" : b.fb === "serif" ? "times" : g.font;
  const fam = famOf(g.font), lh = 1.2, L = b.size * lh;
  const top = b.y - ((L - (fam.asc + fam.desc) * b.size) / 2 + fam.asc * b.size);
  const item = { id: uid(), page: i, type: "text", text: b.str, ...g, size: Math.round(b.size * 10) / 10, color: col.fg, align: "left", lh, opacity: 1, wrap: false, x: b.x, y: top, origKey: b.key,
    cover: { x: b.x - 1.5, y: b.y - b.size * 0.95, w: b.w + 3, h: b.size * 1.25, color: col.bg } };
  addItem(item); select(item); startEdit(item); track("pdf_edit_text", {});
}

function imagePopup(i, b, anchor) {
  closePop();
  const P = S.pages[i]; const pop = document.createElement("div"); pop.className = "pop";
  Object.assign(pop.style, { left: b.x + "px", top: Math.max(0, b.y - 40) + "px" });
  pop.innerHTML = `<button data-a="replace">Replace image…</button><button data-a="remove">Remove</button><button data-a="x" aria-label="Close">✕</button>`;
  pop.addEventListener("click", async e => {
    e.stopPropagation(); const a = e.target.dataset.a; if (!a) return; closePop();
    const col = await sample(i, b, 3);
    if (a === "remove") { addItem({ id: uid(), page: i, type: "rect", x: b.x, y: b.y, w: b.w, h: b.h, fill: col.bg, stroke: null, sw: 1, opacity: 1 }); commit(); }
    if (a === "replace") pickImage(async id => { const im = S.imgs.get(id); const r = Math.min(b.w / im.w, b.h / im.h), w = im.w * r, h = im.h * r;
      addItem({ id: uid(), page: i, type: "image", img: id, x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h, opacity: 1, cover: { x: b.x, y: b.y, w: b.w, h: b.h, color: col.bg } }); commit(); });
  });
  P.its.appendChild(pop); S.pop = pop;
}
function closePop() { if (S.pop) { S.pop.remove(); S.pop = null; } }

/* ---------------- images ---------------- */
async function loadImage(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50, isJpg = bytes[0] === 0xFF && bytes[1] === 0xD8;
  let type = isPng ? "png" : isJpg ? "jpg" : null, data = bytes;
  const url = URL.createObjectURL(new Blob([bytes], { type: isPng ? "image/png" : "image/jpeg" }));
  if (!type) {  // WebP, GIF, etc.: convert through a canvas
    const bmp = await createImageBitmap(file); const cv = document.createElement("canvas"); cv.width = bmp.width; cv.height = bmp.height; cv.getContext("2d").drawImage(bmp, 0, 0);
    data = new Uint8Array(await (await new Promise(r => cv.toBlob(r, "image/png"))).arrayBuffer()); type = "png";
  }
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const id = uid(); S.imgs.set(id, { bytes: data, type, url, w: im.naturalWidth, h: im.naturalHeight }); return id;
}
function pickImage(cb) {
  const inp = $("#pe-imgfile"); inp.value = "";
  inp.onchange = async () => { if (!inp.files[0]) return; try { cb(await loadImage(inp.files[0])); } catch { toast("Couldn’t read that image. Use a PNG or JPG."); } };
  inp.click();
}

/* ---------------- items ---------------- */
function addItem(item) { S.items.push(item); mountItem(item); refreshHits(); S.dirty = true; return item; }
const itemOf = id => S.items.find(i => i.id === id);
const sel = () => S.sel ? itemOf(S.sel) : null;

function mountAll() {
  S.items.forEach(mountItem); refreshHits();
}

function mountItem(item) {
  const P = S.pages[item.page]; if (!P) return;
  item.el && item.el.remove(); item.coverEl && item.coverEl.remove();
  const el = document.createElement("div"); el.className = "it " + item.type + (item.type === "text" ? " txt" : ""); el.dataset.id = item.id;
  item.el = el; P.its.appendChild(el);
  if (item.cover) { const c = document.createElement("div"); c.className = "it cover"; item.coverEl = c; P.cov.appendChild(c); }
  if (item.type === "text") { el.textContent = item.text; }
  if (item.type === "image") { const im = document.createElement("img"); im.src = S.imgs.get(item.img).url; im.draggable = false; Object.assign(im.style, { width: "100%", height: "100%", display: "block", pointerEvents: "none" }); el.appendChild(im); }
  el.addEventListener("pointerdown", e => itemDown(e, item));
  el.addEventListener("dblclick", () => { if (item.type === "text") startEdit(item); });
  refreshItem(item);
}

function refreshItem(item) {
  const el = item.el; if (!el) return;
  el.style.opacity = item.opacity ?? 1;
  if (item.cover && item.coverEl) Object.assign(item.coverEl.style, { left: item.cover.x + "px", top: item.cover.y + "px", width: item.cover.w + "px", height: item.cover.h + "px", background: item.cover.color });
  if (item.type === "text") {
    const f = famOf(item.font), custom = S.customFonts.get(item.font);
    Object.assign(el.style, { left: item.x + "px", top: item.y + "px", fontSize: item.size + "px", lineHeight: item.size * item.lh + "px", color: item.color, textAlign: item.align,
      fontFamily: custom ? `"${custom.family}"` : f.css, fontWeight: item.bold ? 700 : 400, fontStyle: item.italic ? "italic" : "normal", width: item.wrap ? item.w + "px" : "auto" });
    el.classList.toggle("wrap", !!item.wrap);
    if (!el.classList.contains("editing") && el.textContent !== item.text) el.textContent = item.text;
    item.w = item.wrap ? item.w : el.offsetWidth; item.h = el.offsetHeight;
  } else if (item.type === "path") {
    const pts = item.pts, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = (item.sw || 1) + 2;
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
    Object.assign(el.style, { left: x0 + "px", top: y0 + "px", width: w + "px", height: h + "px" });
    el.innerHTML = `<svg width="${w}" height="${h}"><polyline points="${pts.map(p => (p[0] - x0).toFixed(1) + "," + (p[1] - y0).toFixed(1)).join(" ")}" fill="none" stroke="${item.stroke}" stroke-width="${item.sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    item.bbox = { x: x0, y: y0, w, h };
  } else {
    Object.assign(el.style, { left: item.x + "px", top: item.y + "px", width: item.w + "px", height: item.h + "px" });
    if (item.type !== "image") {
      el.style.background = item.fill || "transparent";
      el.style.border = item.stroke ? `${item.sw}px solid ${item.stroke}` : "none"; el.style.boxSizing = "border-box";
      el.style.borderRadius = item.type === "ellipse" ? "50%" : "0";
    }
  }
  if (S.sel === item.id) positionSelbox();
}

function bounds(item) {
  if (item.type === "path") return item.bbox;
  if (item.type === "text") return { x: item.x, y: item.y, w: item.el ? item.el.offsetWidth : item.w, h: item.el ? item.el.offsetHeight : item.h };
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

/* selection box with resize handles */
function select(item) {
  if (S.sel && S.sel !== (item && item.id)) { const o = itemOf(S.sel); if (o && o.el) { o.el.classList.remove("sel"); if (o.el.classList.contains("editing")) stopEdit(o); } }
  closePop();
  S.sel = item ? item.id : null;
  if (S.selbox) { S.selbox.remove(); S.selbox = null; }
  if (item && item.el) {
    item.el.classList.add("sel");
    const box = document.createElement("div"); box.style.cssText = "position:absolute;pointer-events:none;z-index:4";
    const hs = item.type === "path" ? [] : item.type === "text" ? ["e", "se"] : ["nw", "n", "ne", "w", "e", "sw", "s", "se"];
    hs.forEach(h => { const d = document.createElement("div"); d.className = "hdl"; d.dataset.h = h; d.style.pointerEvents = "auto"; d.addEventListener("pointerdown", e => handleDown(e, item, h)); box.appendChild(d); });
    S.pages[item.page].its.appendChild(box); S.selbox = box; positionSelbox();
  }
  updatePanel();
}
function positionSelbox() {
  const it = sel(); if (!it || !S.selbox) return; const b = bounds(it);
  Object.assign(S.selbox.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
  const sc = 1 / S.zoom; $$(".hdl", S.selbox).forEach(h => { h.style.transform = `scale(${sc})`; });
}

/* ---- dragging and resizing ---- */
function ptOf(e, i) { const r = S.pages[i].stage.getBoundingClientRect(); return [(e.clientX - r.left) / S.zoom, (e.clientY - r.top) / S.zoom]; }
function itemDown(e, item) {
  if (S.tool !== "select" && S.tool !== "text") return;
  if (item.el.classList.contains("editing")) return;
  e.stopPropagation(); if (e.button) return;
  select(item);
  const start = ptOf(e, item.page), orig = JSON.parse(JSON.stringify({ x: item.x, y: item.y, pts: item.pts, cover: null })); let moved = false;
  const mv = ev => {
    const [x, y] = ptOf(ev, item.page), dx = x - start[0], dy = y - start[1];
    if (!moved && Math.hypot(dx, dy) * S.zoom < 3) return; moved = true;
    if (item.type === "path") item.pts = orig.pts.map(p => [p[0] + dx, p[1] + dy]); else { item.x = orig.x + dx; item.y = orig.y + dy; }
    refreshItem(item);
  };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); if (moved) commit(); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}
function handleDown(e, item, h) {
  e.stopPropagation(); e.preventDefault();
  const start = ptOf(e, item.page), o = { x: item.x, y: item.y, w: item.w, h: item.h, size: item.size }, ratio = o.w / o.h;
  const mv = ev => {
    const [x, y] = ptOf(ev, item.page), dx = x - start[0], dy = y - start[1];
    if (item.type === "text") {
      if (h === "e") { item.wrap = true; item.w = Math.max(20, o.w + dx); }
      else { const f = clampN((o.h + dy) / o.h, 0.2, 8); item.size = Math.max(4, Math.round(o.size * f * 10) / 10); }
    } else {
      let nx = o.x, ny = o.y, nw = o.w, nh = o.h;
      if (h.includes("e")) nw = o.w + dx; if (h.includes("s")) nh = o.h + dy; if (h.includes("w")) { nw = o.w - dx; nx = o.x + dx; } if (h.includes("n")) { nh = o.h - dy; ny = o.y + dy; }
      if (item.type === "image") { if (h.length === 2 || h === "e" || h === "w") nh = nw / ratio; else nw = nh * ratio; if (h.includes("n")) ny = o.y + o.h - nh; if (h.includes("w")) nx = o.x + o.w - nw; }
      if (nw < 6 || nh < 6) return; Object.assign(item, { x: nx, y: ny, w: nw, h: nh });
    }
    refreshItem(item); updatePanel();
  };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); commit(); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}

/* ---- text editing ---- */
function startEdit(item) {
  const el = item.el; if (!el || el.classList.contains("editing")) return;
  try { el.contentEditable = "plaintext-only"; } catch { el.contentEditable = "true"; }
  el.classList.add("editing"); el.spellcheck = false; el.focus();
  const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  el.onblur = () => stopEdit(item); el.oninput = () => { item.w = item.wrap ? item.w : el.offsetWidth; item.h = el.offsetHeight; positionSelbox(); };
  el.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); el.blur(); } e.stopPropagation(); };
  el.onpaste = e => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain")); };
}
function stopEdit(item) {
  const el = item.el; if (!el || !el.classList.contains("editing")) return;
  el.classList.remove("editing"); el.contentEditable = "false"; el.onblur = el.oninput = el.onkeydown = el.onpaste = null;
  const text = (el.innerText || "").replace(/\n$/, "");
  if (!text.trim() && !item.cover) { removeItem(item, true); return; }
  if (text !== item.text) { item.text = text; refreshItem(item); commit(); }
}

function removeItem(item, silent) {
  item.el && item.el.remove(); item.coverEl && item.coverEl.remove();
  S.items = S.items.filter(i => i !== item); if (S.sel === item.id) { S.sel = null; if (S.selbox) { S.selbox.remove(); S.selbox = null; } }
  refreshHits(); updatePanel(); if (!silent) commit();
}

/* ---------------- drawing tools ---------------- */
function bindStage(P, i) {
  const stage = P.stage;
  stage.addEventListener("pointerdown", e => {
    if (e.target !== stage && !e.target.classList.contains("lyr")) return;
    closePop();
    const t = S.tool;
    if (t === "select") { select(null); return; }
    if (t === "text") { const [x, y] = ptOf(e, i); const d = S.def.text; const item = addItem({ id: uid(), page: i, type: "text", text: "", ...d, wrap: false, x, y: y - d.size * d.lh / 2 }); select(item); setTool("select"); setTimeout(() => startEdit(item), 0); return; }
    if (t === "image") { if (S.pendingImage) { const [x, y] = ptOf(e, i); placeImage(i, x, y); } else pickImageForTool(); return; }
    if (!shapeTool(t)) return;
    e.preventDefault(); const p0 = ptOf(e, i), d = S.def[t];
    const pv = document.createElement("div"); pv.style.cssText = "position:absolute;pointer-events:none"; P.its.appendChild(pv);
    let pts = [p0], p1 = p0;
    const draw = () => {
      if (t === "pen") { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4;
        pv.style.cssText = `position:absolute;pointer-events:none;left:${x0}px;top:${y0}px`; pv.innerHTML = `<svg style="overflow:visible"><polyline points="${pts.map(p => (p[0] - x0) + "," + (p[1] - y0)).join(" ")}" fill="none" stroke="${d.stroke}" stroke-width="${d.sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`; }
      else if (t === "line") { pv.style.cssText = "position:absolute;pointer-events:none;left:0;top:0"; pv.innerHTML = `<svg style="overflow:visible"><line x1="${p0[0]}" y1="${p0[1]}" x2="${p1[0]}" y2="${p1[1]}" stroke="${d.stroke}" stroke-width="${d.sw}" stroke-linecap="round"/></svg>`; }
      else { const x = Math.min(p0[0], p1[0]), y = Math.min(p0[1], p1[1]); Object.assign(pv.style, { left: x + "px", top: y + "px", width: Math.abs(p1[0] - p0[0]) + "px", height: Math.abs(p1[1] - p0[1]) + "px", background: d.fill || "transparent", border: d.stroke ? `${d.sw}px solid ${d.stroke}` : "1px dashed #4C8DFF", boxSizing: "border-box", borderRadius: t === "ellipse" ? "50%" : "0", opacity: d.opacity }); }
    };
    const mv = ev => { p1 = ptOf(ev, i); if (ev.shiftKey && t === "line") { const dx = p1[0] - p0[0], dy = p1[1] - p0[1], a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), r = Math.hypot(dx, dy); p1 = [p0[0] + Math.cos(a) * r, p0[1] + Math.sin(a) * r]; } if (t === "pen") pts.push(p1); draw(); };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); pv.remove();
      let item;
      if (t === "pen") { if (pts.length < 2) return; item = { type: "path", pts, stroke: d.stroke, sw: d.sw, opacity: d.opacity, fill: null }; }
      else if (t === "line") { if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 4) return; item = { type: "path", pts: [p0, p1], stroke: d.stroke, sw: d.sw, opacity: d.opacity, fill: null, line: true }; }
      else { const w = Math.abs(p1[0] - p0[0]), h = Math.abs(p1[1] - p0[1]); if (w < 4 || h < 4) return;
        item = { type: t === "ellipse" ? "ellipse" : "rect", x: Math.min(p0[0], p1[0]), y: Math.min(p0[1], p1[1]), w, h, fill: d.fill, stroke: d.stroke, sw: d.sw, opacity: d.opacity }; }
      item.id = uid(); item.page = i; addItem(item); commit(); if (t !== "pen") { setTool("select"); select(item); }
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
}
function pickImageForTool() { pickImage(id => { S.pendingImage = id; hint("Now click on the page where the image should go."); }); }
function placeImage(i, x, y) {
  const id = S.pendingImage; S.pendingImage = null; const im = S.imgs.get(id), P = S.pages[i];
  const w = Math.min(im.w, P.w * 0.45), h = w * im.h / im.w;
  const item = addItem({ id: uid(), page: i, type: "image", img: id, x: clampN(x - w / 2, 0, P.w - w), y: clampN(y - h / 2, 0, P.h - h), w, h, opacity: 1 });
  commit(); setTool("select"); select(item);
}

function setTool(t) {
  S.tool = t; $$("#pe-tools .tb").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tool === t)));
  S.pages.forEach(P => P.stage.classList.toggle("drawing", DRAW_TOOLS.has(t)));
  S.pages.forEach(P => { P.stage.style.cursor = t === "text" ? "text" : DRAW_TOOLS.has(t) ? "crosshair" : ""; });
  if (t !== "select") select(null);
  if (t === "image" && !S.pendingImage) pickImageForTool();
  hint({ select: "Click any text or picture on the page to edit it. Drag to move, use the handles to resize.", text: "Click on the page to add text, or click existing text to edit it.", image: "Choose an image, then click where it should go.",
    rect: "Drag on the page to draw a box.", ellipse: "Drag on the page to draw an ellipse.", line: "Drag to draw a line. Hold Shift for straight angles.", pen: "Draw freehand: great for signatures.", highlight: "Drag over text to highlight it.", whiteout: "Drag over anything to cover it." }[t] || "");
  updatePanel();
}

/* ---------------- properties panel ---------------- */
const kindOf = it => it ? (it.type === "text" ? "text" : it.type === "image" ? "image" : "shape") : (S.tool === "text" ? "text" : shapeTool(S.tool) ? "shape" : null);
function target() { return sel() || (S.tool === "text" ? S.def.text : shapeTool(S.tool) ? S.def[S.tool] : null); }
function updatePanel() {
  const it = sel(), kind = kindOf(it), tg = target();
  $("#pp-title").textContent = it ? { text: "Text", image: "Image", rect: "Box", ellipse: "Ellipse", path: it.line ? "Line" : "Drawing" }[it.type] : kind ? "New " + S.tool : "Properties";
  $$(".pp").forEach(p => { const f = p.dataset.for; p.hidden = f === "text" ? kind !== "text" : f === "shape" ? kind !== "shape" : f === "all" ? !(tg || kind === "image") : f === "item" ? !it : false; });
  $("#pp-replace").hidden = !(it && it.type === "image");
  $("#pp-note").textContent = !it && !kind ? "Select an item on the page to change its font, color, size and more." : "";
  const fillRow = $("#pp-fill").closest(".row"); if (it && it.type === "path") fillRow.hidden = true; else fillRow.hidden = false;
  if (!tg) return;
  if (kind === "text") {
    fillFontSelect(); $("#pp-font").value = tg.font; $("#pp-bold").setAttribute("aria-pressed", String(!!tg.bold)); $("#pp-italic").setAttribute("aria-pressed", String(!!tg.italic));
    $("#pp-size").value = Math.round(tg.size * 10) / 10; $("#pp-color").value = tg.color; $("#pp-lh").value = tg.lh; $$("[data-align]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.align === tg.align)));
    $("#pp-bold").disabled = $("#pp-italic").disabled = S.customFonts.has(tg.font);
    $("#pp-italic").disabled = $("#pp-italic").disabled || tg.font === "geist";
  }
  if (kind === "shape") {
    $("#pp-fill").value = tg.fill || "#FFFFFF"; $("#pp-nofill").checked = !tg.fill; $("#pp-stroke").value = tg.stroke || "#000000"; $("#pp-nostroke").checked = !tg.stroke; $("#pp-sw").value = tg.sw;
  }
  $("#pp-opacity").value = Math.round((tg.opacity ?? 1) * 100);
}
function fillFontSelect() {
  const s = $("#pp-font"); const want = [...Object.entries(FAM).map(([k, v]) => [k, v.label]), ...[...S.customFonts].map(([k, v]) => [k, v.label])];
  if (s.options.length === want.length) return; s.innerHTML = want.map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
}
let ct; const commitSoon = () => { clearTimeout(ct); ct = setTimeout(commit, 350); };
function applyProp(k, v) { const tg = target(); if (!tg) return; tg[k] = v; const it = sel(); if (it) { refreshItem(it); commitSoon(); } updatePanel(); }
function wirePanel() {
  $("#pp-font").onchange = e => applyProp("font", e.target.value);
  $("#pp-bold").onclick = () => applyProp("bold", !target().bold); $("#pp-italic").onclick = () => applyProp("italic", !target().italic);
  $("#pp-size").oninput = e => { const v = parseFloat(e.target.value); if (v >= 4) applyProp("size", v); };
  $("#pp-color").oninput = e => applyProp("color", e.target.value); $("#pp-lh").oninput = e => { const v = parseFloat(e.target.value); if (v >= 0.8) applyProp("lh", v); };
  $$("[data-align]").forEach(b => b.onclick = () => applyProp("align", b.dataset.align));
  $("#pp-fill").oninput = e => { applyProp("fill", e.target.value); }; $("#pp-nofill").onchange = e => applyProp("fill", e.target.checked ? null : $("#pp-fill").value);
  $("#pp-stroke").oninput = e => applyProp("stroke", e.target.value); $("#pp-nostroke").onchange = e => applyProp("stroke", e.target.checked ? null : $("#pp-stroke").value);
  $("#pp-sw").oninput = e => { const v = parseFloat(e.target.value); if (v > 0) applyProp("sw", v); };
  $("#pp-opacity").oninput = e => applyProp("opacity", e.target.value / 100);
  $("#pp-dup").onclick = dupSel; $("#pp-del").onclick = () => { const it = sel(); if (it) removeItem(it); };
  $("#pp-front").onclick = () => reorder(true); $("#pp-back").onclick = () => reorder(false);
  $("#pp-replace").onclick = () => { const it = sel(); if (it) pickImage(id => { const im = S.imgs.get(id); it.img = id; const r = Math.min(it.w / im.w, it.h / im.h); it.w = im.w * r; it.h = im.h * r; mountItem(it); select(it); commit(); }); };
  $("#pp-fontfile").onclick = () => { const inp = $("#pe-fontfile"); inp.value = ""; inp.onchange = () => inp.files[0] && addFont(inp.files[0]); inp.click(); };
}
function dupSel() { const it = sel(); if (!it) return; const c = JSON.parse(JSON.stringify(it, (k, v) => k === "el" || k === "coverEl" ? undefined : v)); c.id = uid(); delete c.origKey; if (c.type === "path") c.pts = c.pts.map(p => [p[0] + 12, p[1] + 12]); else { c.x += 12; c.y += 12; } if (c.cover) { c.cover.x += 12; c.cover.y += 12; c.cover = null; } addItem(c); select(c); commit(); }
function reorder(front) { const it = sel(); if (!it) return; S.items = S.items.filter(i => i !== it); front ? S.items.push(it) : S.items.unshift(it); const P = S.pages[it.page]; front ? P.its.appendChild(it.el) : P.its.prepend(it.el); if (S.selbox) P.its.appendChild(S.selbox); commit(); }
async function addFont(file) {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer()); const f = window.fontkit.create(bytes); const fam = (f.familyName || file.name.replace(/\.\w+$/, "")).replace(/["\\]/g, "");
    const id = "cf" + uid(); const face = new FontFace("cf-" + id, bytes); await face.load(); document.fonts.add(face);
    S.customFonts.set(id, { label: fam + " (yours)", family: "cf-" + id, bytes });
    const tg = target(); if (tg) { tg.font = id; const it = sel(); if (it) { refreshItem(it); commit(); } }
    $("#pp-font").innerHTML = ""; updatePanel(); toast("Font added: " + fam);
  } catch (e) { toast("Couldn’t read that font. Try a .ttf or .otf file."); }
}

/* ---------------- history ---------------- */
const ser = () => JSON.stringify(S.items, (k, v) => k === "el" || k === "coverEl" || k === "bbox" ? undefined : v);
function commit(initial) {
  S.hist = S.hist.slice(0, S.histIdx + 1); S.hist.push({ bytes: S.bytes, items: ser() }); if (S.hist.length > 100) S.hist.shift(); S.histIdx = S.hist.length - 1;
  if (!initial) S.dirty = true; syncHistBtns();
}
function syncHistBtns() { $("#pe-undo").disabled = S.histIdx <= 0; $("#pe-redo").disabled = S.histIdx >= S.hist.length - 1; }
async function gotoHist(idx) {
  if (idx < 0 || idx >= S.hist.length || S.busy) return; const h = S.hist[idx]; S.histIdx = idx; select(null); closePop();
  if (h.bytes !== S.bytes) { busy("Working…"); S.bytes = h.bytes; S.items = JSON.parse(h.items); await reloadDoc(false); busy(null); }
  else { S.items.forEach(i => { i.el && i.el.remove(); i.coverEl && i.coverEl.remove(); }); S.items = JSON.parse(h.items); mountAll(); }
  S.pages.forEach((P, i) => { if (P.boxes) buildHits(i); }); syncHistBtns(); updatePanel();
}

/* ---------------- export ---------------- */
const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
let dropped = 0;
function wrapLines(text, font, size, width) {
  const out = [];
  for (const para of text.split("\n")) {
    let line = ""; for (const word of para.split(/(\s+)/)) {
      const t = line + word; if (line && font.widthOfTextAtSize(t.trimEnd(), size) > width) { out.push(line.trimEnd()); line = word.trimStart(); } else line = t;
    }
    out.push(line);
  }
  return out;
}
async function buildPdf() {
  const pdf = await PDFDocument.load(S.bytes, { updateMetadata: false }); pdf.registerFontkit(window.fontkit);
  const fonts = new Map(), imgs = new Map(); dropped = 0;
  const getFont = async it => {
    const key = `${it.font}|${it.bold ? 1 : 0}${it.italic ? 1 : 0}`; if (fonts.has(key)) return fonts.get(key);
    let f; const custom = S.customFonts.get(it.font), fam = FAM[it.font];
    if (custom) f = await pdf.embedFont(custom.bytes, { subset: true });
    else if (fam && fam.file) f = await pdf.embedFont(await fileBytes(fam.file[it.bold ? 1 : 0]), { subset: true });
    else { const s = (fam || FAM.helvetica).std; f = await pdf.embedFont(StandardFonts[s[(it.bold ? 1 : 0) + (it.italic ? 2 : 0)]]); }
    fonts.set(key, f); return f;
  };
  const pages = pdf.getPages();
  for (let pi = 0; pi < pages.length; pi++) {
    const its = S.items.filter(i => i.page === pi); if (!its.length) continue;
    const page = pages[pi], box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360, W = box.width, H = box.height, ox = box.x, oy = box.y;
    const map = (x, y) => rot === 90 ? [y, x] : rot === 180 ? [W - x, y] : rot === 270 ? [W - y, H - x] : [x, H - y];
    const sv = (x, y) => { const [X, Y] = map(x, y); return [X, H - Y]; };
    const f2 = n => n.toFixed(3);
    const poly = pts => "M" + pts.map(p => { const [a, b] = sv(p[0], p[1]); return f2(a) + " " + f2(b); }).join(" L") + " Z";
    const svgDraw = (path, o) => { const opts = { x: ox, y: oy + H, opacity: o.opacity ?? 1, borderOpacity: o.opacity ?? 1 }; if (o.fill) opts.color = hexRgb(o.fill); if (o.stroke) { opts.borderColor = hexRgb(o.stroke); opts.borderWidth = o.sw || 1; opts.borderLineCap = LineCapStyle.Round; } if (!o.fill && !o.stroke) return; page.drawSvgPath(path, opts); };
    const rectPts = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    for (const it of its) if (it.cover) svgDraw(poly(rectPts(it.cover.x, it.cover.y, it.cover.w, it.cover.h)), { fill: it.cover.color, opacity: 1 });
    for (const it of its) {
      if (it.type === "rect") svgDraw(poly(rectPts(it.x, it.y, it.w, it.h)), it);
      else if (it.type === "ellipse") {
        const cx = it.x + it.w / 2, cy = it.y + it.h / 2, rx = it.w / 2, ry = it.h / 2, k = 0.5523; const P = (x, y) => sv(x, y).map(f2).join(" ");
        const d = `M${P(cx + rx, cy)} C${P(cx + rx, cy + k * ry)} ${P(cx + k * rx, cy + ry)} ${P(cx, cy + ry)} C${P(cx - k * rx, cy + ry)} ${P(cx - rx, cy + k * ry)} ${P(cx - rx, cy)} C${P(cx - rx, cy - k * ry)} ${P(cx - k * rx, cy - ry)} ${P(cx, cy - ry)} C${P(cx + k * rx, cy - ry)} ${P(cx + rx, cy - k * ry)} ${P(cx + rx, cy)} Z`;
        svgDraw(d, it);
      } else if (it.type === "path") {
        const d = "M" + it.pts.map(p => sv(p[0], p[1]).map(f2).join(" ")).join(" L"); svgDraw(d, { stroke: it.stroke, sw: it.sw, opacity: it.opacity });
      } else if (it.type === "image") {
        const im = S.imgs.get(it.img); let pimg = imgs.get(it.img); if (!pimg) { pimg = im.type === "png" ? await pdf.embedPng(im.bytes) : await pdf.embedJpg(im.bytes); imgs.set(it.img, pimg); }
        const [X, Y] = map(it.x, it.y + it.h); page.drawImage(pimg, { x: ox + X, y: oy + Y, width: it.w, height: it.h, rotate: degrees(rot), opacity: it.opacity ?? 1 });
      } else if (it.type === "text" && it.text) {
        const font = await getFont(it), fam = famOf(it.font), s = it.size, L = s * it.lh, set = new Set(font.getCharacterSet());
        const clean = t => { let o = ""; for (const ch of t.replace(/\t/g, "    ")) { if (set.has(ch.codePointAt(0))) o += ch; else { o += "?"; dropped++; } } return o; };
        const lines = (it.wrap ? wrapLines(clean(it.text), font, s, it.w) : clean(it.text).split("\n"));
        const widths = lines.map(l => font.widthOfTextAtSize(l, s)), boxW = it.wrap ? it.w : Math.max(...widths, 1);
        lines.forEach((line, k) => {
          if (!line) return; const base = it.y + k * L + (L - (fam.asc + fam.desc) * s) / 2 + fam.asc * s;
          const x = it.align === "center" ? it.x + (boxW - widths[k]) / 2 : it.align === "right" ? it.x + boxW - widths[k] : it.x; const [X, Y] = map(x, base);
          page.drawText(line, { x: ox + X, y: oy + Y, size: s, font, color: hexRgb(it.color), opacity: it.opacity ?? 1, rotate: degrees(rot) });
        });
      }
    }
  }
  return await pdf.save();
}

/* Render every page to an image and rebuild the PDF from them: removes hidden text and handles PDFs pdf-lib can't edit. */
async function rasterize(bytes, password) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), password, ...DOC_OPTS }).promise; const out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), s = Math.min(2.5, 4096 / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: s });
    const cv = document.createElement("canvas"); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); await pg.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
    const jpg = await out.embedJpg(new Uint8Array(await (await new Promise(r => cv.toBlob(r, "image/jpeg", 0.92))).arrayBuffer()));
    const page = out.addPage([v1.width, v1.height]); page.drawImage(jpg, { x: 0, y: 0, width: v1.width, height: v1.height }); cv.width = cv.height = 0;
    busy(`Converting pages… ${i}/${doc.numPages}`);
  }
  killDoc(doc); return await out.save();
}

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function openDownloadDialog() {
  const dlg = $("#pe-dlg"); $("#pe-dlg-title").textContent = "Download your PDF";
  $("#pe-dlg-body").innerHTML = `<p class="gate-lede">Saved to your device. Nothing is uploaded.</p>
    <label class="pp-chk" style="display:flex;gap:8px;align-items:flex-start;margin:0 0 6px;font-size:14px"><input type="checkbox" id="pe-flat" style="margin-top:4px"><span><b>Flatten pages to images</b><br><small style="color:var(--ink-3)">Permanently removes text you replaced or covered. The result can’t be selected or searched.</small></span></label>
    <div style="display:flex;gap:8px;margin-top:16px"><button class="btn btn-primary" id="pe-dl-go" style="flex:1">Download</button><button class="btn" id="pe-dl-x">Cancel</button></div>`;
  dlg.showModal(); $("#pe-dl-x").onclick = () => dlg.close();
  $("#pe-dl-go").onclick = async () => { const flat = $("#pe-flat").checked; dlg.close(); await doDownload(flat); };
}
async function doDownload(flat) {
  if (S.busy) return; busy("Building your PDF…");
  try {
    if (S.items.some(i => i.type === "text" && i.el && i.el.classList.contains("editing"))) document.activeElement.blur();
    let out = await buildPdf();
    if (flat) { busy("Flattening pages…"); out = await rasterize(out); }
    download(out, S.name.replace(/\.pdf$/i, "") + "-edited.pdf"); S.dirty = false; track("pdf_download", { edits: S.items.length, flat });
    toast(dropped ? `Downloaded. ${dropped} character${dropped > 1 ? "s" : ""} aren’t in the chosen font and became “?”. Upload a Unicode font to fix this.` : "Downloaded to your device.", dropped ? 7000 : 3200);
  } catch (e) { console.error(e); toast("Couldn’t build the PDF: " + (e.message || "unknown error")); }
  finally { busy(null); }
}

/* ---------------- page operations ---------------- */
async function pageOp(fn, label = "Applying…") {
  if (S.busy) return; busy(label);
  try {
    if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    const base = S.items.length ? await buildPdf() : S.bytes; const pdf = await PDFDocument.load(base, { updateMetadata: false }); pdf.registerFontkit(window.fontkit);
    const result = await fn(pdf); const out = result instanceof PDFDocument ? await result.save() : await pdf.save();
    S.items = []; S.sel = null; S.bytes = out; await reloadDoc(false); commit(); S.dirty = true;
  } catch (e) { console.error(e); toast("That didn’t work: " + (e.message || "error")); }
  finally { busy(null); }
}
const curPage = () => { let best = 0, bd = Infinity; const c = $("#pe-scroll"), mid = c.scrollTop + c.clientHeight / 2; S.pages.forEach((P, i) => { const d = Math.abs(P.el.offsetTop + P.el.offsetHeight / 2 - mid - $("#pe-doc").offsetTop); if (d < bd) { bd = d; best = i; } }); return best; };
const opRotate = (i, d) => pageOp(async pdf => { const p = pdf.getPage(i); p.setRotation(degrees(((p.getRotation().angle + d) % 360 + 360) % 360)); });
const opDelete = i => { if (S.pages.length < 2) return toast("A PDF needs at least one page."); return pageOp(async pdf => pdf.removePage(i)); };
const opDup = i => pageOp(async pdf => { const [c] = await pdf.copyPages(pdf, [i]); pdf.insertPage(i + 1, c); });
const opMove = (i, d) => { const j = i + d; if (j < 0 || j >= S.pages.length) return; return pageOp(async pdf => { const order = pdf.getPageIndices(); order.splice(j, 0, order.splice(i, 1)[0]); const out = await PDFDocument.create(); (await out.copyPages(pdf, order)).forEach(p => out.addPage(p)); return out; }); };
const opBlank = i => pageOp(async pdf => { const b = pdf.getPage(i).getCropBox(), r = ((pdf.getPage(i).getRotation().angle % 360) + 360) % 360; const pg = pdf.insertPage(i + 1, r % 180 ? [b.height, b.width] : [b.width, b.height]); });
async function opMerge(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  await pageOp(async pdf => { let other; try { other = await PDFDocument.load(bytes, { updateMetadata: false }); } catch { throw new Error("couldn’t read that PDF (is it password-protected?)"); } (await pdf.copyPages(other, other.getPageIndices())).forEach(p => pdf.addPage(p)); }, "Merging…");
}

/* thumbnails */
let tio = null;
function buildThumbs() {
  const ol = $("#pe-pages"); ol.innerHTML = ""; if (tio) tio.disconnect();
  tio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { tio.unobserve(e.target); drawThumb(+e.target.dataset.p); } }), { root: $("#pe-pages-wrap"), rootMargin: "300px" });
  S.pages.forEach((P, i) => {
    const li = document.createElement("li"); li.className = "th"; li.dataset.p = i;
    li.innerHTML = `<canvas width="10" height="14"></canvas><small>${i + 1}</small><div class="th-act"><button data-a="l" title="Rotate left" aria-label="Rotate page ${i + 1} left">↺</button><button data-a="r" title="Rotate right" aria-label="Rotate page ${i + 1} right">↻</button><button data-a="u" title="Move up" aria-label="Move page ${i + 1} up">↑</button><button data-a="d" title="Move down" aria-label="Move page ${i + 1} down">↓</button><button data-a="c" title="Duplicate" aria-label="Duplicate page ${i + 1}">⧉</button><button data-a="x" title="Delete page" aria-label="Delete page ${i + 1}">✕</button></div>`;
    li.addEventListener("click", e => { const a = e.target.dataset.a; if (!a) { S.pages[i].el.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
      ({ l: () => opRotate(i, -90), r: () => opRotate(i, 90), u: () => opMove(i, -1), d: () => opMove(i, 1), c: () => opDup(i), x: () => opDelete(i) })[a](); });
    ol.appendChild(li); tio.observe(li);
  });
}
async function drawThumb(i) {
  const P = S.pages[i], cv = $(`.th[data-p="${i}"] canvas`); if (!P || !cv) return;
  const s = (110 * DPR) / P.w, vp = P.proxy.getViewport({ scale: s }); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
  try { await P.proxy.render({ canvasContext: cv.getContext("2d"), viewport: vp, canvas: cv }).promise; } catch {}
}
let scrollRaf = 0;
function markCurrent() { cancelAnimationFrame(scrollRaf); scrollRaf = requestAnimationFrame(() => { if (!S.pages.length) return; const c = curPage(); $$(".th").forEach(t => t.classList.toggle("cur", +t.dataset.p === c)); }); }

/* ---------------- busy overlay ---------------- */
function busy(msg) { S.busy = !!msg; const t = $("#toast"); if (msg) { t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); } else if (/…$|\d\/\d$/.test(t.textContent)) t.classList.remove("show"); document.body.style.cursor = msg ? "progress" : ""; }

/* ---------------- sample document ---------------- */
async function makeSample() {
  const pdf = await PDFDocument.create(); const H = await pdf.embedFont(StandardFonts.Helvetica), HB = await pdf.embedFont(StandardFonts.HelveticaBold), T = await pdf.embedFont(StandardFonts.TimesRoman);
  const p = pdf.addPage([595, 842]); p.drawRectangle({ x: 0, y: 742, width: 595, height: 100, color: rgb(0.1, 0.13, 0.3) });
  p.drawText("Quarterly Report", { x: 48, y: 780, size: 30, font: HB, color: rgb(1, 1, 1) }); p.drawText("Q3 2026 · Giverny Studio", { x: 48, y: 755, size: 13, font: H, color: rgb(0.7, 0.75, 0.95) });
  p.drawText("Summary", { x: 48, y: 700, size: 18, font: HB, color: rgb(0.1, 0.1, 0.12) });
  ["Revenue grew 18% over the previous quarter, driven by new customers.", "Click any line of this text to edit it: change the words, the font, the size or the color.", "You can also add text, shapes, highlights and images, or sign the page with the Draw tool."].forEach((l, i) => p.drawText(l, { x: 48, y: 672 - i * 22, size: 12, font: T, color: rgb(0.15, 0.15, 0.18) }));
  p.drawRectangle({ x: 48, y: 470, width: 220, height: 130, color: rgb(1, 0.36, 0.54) }); p.drawText("Replace this", { x: 82, y: 530, size: 18, font: HB, color: rgb(1, 1, 1) });
  p.drawRectangle({ x: 300, y: 470, width: 247, height: 130, color: rgb(0.24, 0.84, 0.96) });
  p.drawText("Total: $12,480", { x: 48, y: 420, size: 22, font: HB, color: rgb(0.06, 0.6, 0.45) });
  const p2 = pdf.addPage([595, 842]); p2.drawText("Page two", { x: 48, y: 780, size: 26, font: HB }); p2.drawText("Reorder, rotate, delete or merge pages from the panel on the left.", { x: 48, y: 750, size: 12, font: H });
  return await pdf.save();
}

/* ---------------- wiring ---------------- */
function init() {
  const drop = $("#pe-drop"), file = $("#pe-file");
  drop.addEventListener("click", () => file.click()); drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", () => { readFile(file.files[0]); file.value = ""; });
  ["dragenter", "dragover"].forEach(ev => document.addEventListener(ev, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); drop.classList.add("over"); } }));
  ["dragleave", "drop"].forEach(ev => document.addEventListener(ev, e => { if (ev === "drop") { e.preventDefault(); readFile(e.dataTransfer.files[0]); } if (ev === "dragleave" && e.relatedTarget) return; drop.classList.remove("over"); }));
  document.addEventListener("paste", e => { const f = [...(e.clipboardData?.files || [])].find(x => /pdf/i.test(x.type)); if (f) { e.preventDefault(); readFile(f); } });
  $("#pe-sample").addEventListener("click", async () => openBytes(await makeSample(), "sample.pdf"));
  $("#pe-open").addEventListener("click", () => file.click());
  $$("#pe-tools .tb").forEach(b => b.addEventListener("click", () => setTool(b.dataset.tool)));
  $("#pe-undo").onclick = () => gotoHist(S.histIdx - 1); $("#pe-redo").onclick = () => gotoHist(S.histIdx + 1);
  $("#pe-zin").onclick = () => setZoom(S.zoom + 0.15); $("#pe-zout").onclick = () => setZoom(S.zoom - 0.15);
  $("#pe-download").onclick = openDownloadDialog;
  $("#pe-addblank").onclick = () => opBlank(curPage());
  $("#pe-merge").onclick = () => { const m = $("#pe-mergefile"); m.value = ""; m.onchange = () => m.files[0] && opMerge(m.files[0]); m.click(); };
  $("#pe-scroll").addEventListener("scroll", markCurrent, { passive: true });
  $("#pe-scroll").addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.zoom * (e.deltaY < 0 ? 1.08 : 0.92)); } }, { passive: false });
  document.addEventListener("pointerdown", e => { if (S.pop && !S.pop.contains(e.target)) closePop(); });
  wirePanel();
  document.addEventListener("keydown", e => {
    if ($("#pe-app").hidden) return; const typing = e.target.isContentEditable || /input|textarea|select/i.test(e.target.tagName), mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); gotoHist(S.histIdx + (e.shiftKey ? 1 : -1)); }
    else if (mod && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); gotoHist(S.histIdx + 1); }
    else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); openDownloadDialog(); }
    else if (typing) return;
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); dupSel(); }
    else if (e.key === "Delete" || e.key === "Backspace") { const it = sel(); if (it) { e.preventDefault(); removeItem(it); } }
    else if (e.key === "Escape") { select(null); setTool("select"); }
    else if (e.key === "Enter") { const it = sel(); if (it && it.type === "text") { e.preventDefault(); startEdit(it); } }
    else if (e.key.startsWith("Arrow")) { const it = sel(); if (it) { e.preventDefault(); const d = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0, dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0; if (it.type === "path") it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy]); else { it.x += dx; it.y += dy; } refreshItem(it); commitSoon(); } }
    else if (!mod) { const t = { v: "select", t: "text", i: "image", r: "rect", o: "ellipse", l: "line", p: "pen", h: "highlight", w: "whiteout" }[e.key.toLowerCase()]; if (t) setTool(t); }
  });
  addEventListener("beforeunload", e => { if (S.dirty && S.bytes) { e.preventDefault(); e.returnValue = ""; } });
  window.__pe = { S, openBytes, makeSample, buildPdf }; // handy for tests and debugging
}
init();
