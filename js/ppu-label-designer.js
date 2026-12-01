/* Patriot Peptides USA · Label maker designer (Dec 1 2026). Jeff's Patriot Label Maker, moved into the owner app as is.
   Designs, settings and uploaded images stay on this device (localStorage). Lots come from the site (js/ppu-label-lots.js). */
(function () {
"use strict";
const DW = 1774;                       // design width in template pixels
const SITE = "PatriotPeptides-USA.com";
const BASE_SRC = "img/label-template.jpg";
const FONTS = ["Barlow Semi Condensed", "Barlow", "Oswald", "Montserrat", "Roboto Slab", "Playfair Display"];
const WEIGHTS = [["400","Regular"],["500","Medium"],["600","Semibold"],["700","Bold"],["800","Extra bold"]];
const DOC_KEY = "pp-editor-doc-v1", SET_KEY = "pp-editor-settings-v1", DES_KEY = "pp-editor-designs-v1", IMG_PREFIX = "pp-editor-img-";
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const ser = d => JSON.stringify(d, (k, v) => k === "_b" || k === "_kt" ? undefined : v);
const clone = o => JSON.parse(ser(o));
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); return true; } catch (e) { return false; } };

function fmtSize(s){
  const m = String(s).trim().match(/^([\d.,]+)\s*([a-zA-Zµ]+)$/);
  if (!m) return String(s);
  const u = m[2].toLowerCase();
  return m[1] + " " + (u === "iu" ? "IU" : u);
}

// ---------- Default design (matches the approved label) ----------
function textLayer(o){
  return Object.assign({ id: uid(), type: "text", name: "Text", text: "TEXT", x: 887, y: 443, size: 60, maxW: 0,
    font: "Barlow Semi Condensed", weight: "700", color: "#0b1747", spacing: 0, align: "center", upper: false, fmt: false,
    rot: 0, op: 1, hidden: false, badge: null }, o);
}
function defaultBadge(){ return { fill: "#a50807", padX: 0.27, h: 1.21, r: 0.11, lines: true, lineColor: "#b10c0a", lineLen: 1.91, lineGap: 0.24 }; }
function defaultDoc(){
  return {
    w: 50, h: 25,
    bg: { mode: "template", img: null, color: "#ffffff" },
    layers: [
      textLayer({ role: "coa", name: "Website line", text: "at " + SITE, x: 1347, y: 365, size: 31, weight: "500", color: "#111111", align: "left" }),
      textLayer({ role: "foot", name: "Footer website", text: SITE.toUpperCase(), x: 887, y: 818, size: 30.5, weight: "600", color: "#ffffff", spacing: 0.16 }),
      textLayer({ role: "lot", name: "Lot number", text: "", x: 1416, y: 580, size: 30, maxW: 300, weight: "600", color: "#111111", align: "left" }),
      textLayer({ role: "exp", name: "Expiration date", text: "", x: 1416, y: 668, size: 30, maxW: 300, weight: "600", color: "#111111", align: "left" }),
      textLayer({ role: "name", name: "Product name", text: "MOTS-C", x: 896, y: 585.5, size: 132, maxW: 760, weight: "800", color: "#06123f", spacing: 0.01, upper: true }),
      textLayer({ role: "qty", name: "Quantity", text: "20mg", x: 896, y: 686, size: 66, weight: "700", color: "#ffffff", fmt: true, badge: defaultBadge() })
    ]
  };
}

// ---------- State ----------
let doc = lsGet(DOC_KEY);
let set = Object.assign({ copies: 1, gap: 3, cut: true, lock: true }, lsGet(SET_KEY) || {});
if (!doc || !Array.isArray(doc.layers)){
  doc = defaultDoc();
  const old = lsGet("pp-label-maker-v5");          // carry over the previous label maker
  if (old){
    const map = { name: old.pn, qty: old.qty, lot: old.lot, exp: old.exp };
    doc.layers.forEach(L => { if (L.role && map[L.role] != null) L.text = map[L.role]; });
    if (old.w) { doc.w = old.w; doc.h = +(old.w / 2).toFixed(2); }
    ["copies","gap","cut"].forEach(k => { if (old[k] != null) set[k] = old[k]; });
  }
}
let selId = null;
const IMGS = {};                       // id -> HTMLImageElement
const baseImg = new Image(); baseImg.src = BASE_SRC; baseImg.onload = () => draw();
const DH = () => Math.round(DW * doc.h / doc.w);

function loadImg(id){
  if (!id || IMGS[id]) return;
  let src = null; try { src = localStorage.getItem(IMG_PREFIX + id); } catch (e) {}
  if (!src) return;
  const im = new Image(); im.onload = () => draw(); im.src = src; IMGS[id] = im;
}
function allImgIds(d){ const ids = d.layers.filter(L => L.type === "image").map(L => L.img); if (d.bg.img) ids.push(d.bg.img); return ids; }
allImgIds(doc).forEach(loadImg);

// ---------- History ----------
const hist = [ser(doc)]; let hpos = 0;
function commit(){
  const s = ser(doc);
  if (s === hist[hpos]) return;
  hist.splice(hpos + 1); hist.push(s); if (hist.length > 80) hist.shift(); hpos = hist.length - 1;
  persist(); syncHistBtns();
}
function restore(s){ doc = JSON.parse(s); allImgIds(doc).forEach(loadImg); if (!doc.layers.find(L => L.id === selId)) selId = null; persist(); refreshAll(); }
function undo(){ if (hpos > 0){ hpos--; restore(hist[hpos]); syncHistBtns(); } }
function redo(){ if (hpos < hist.length - 1){ hpos++; restore(hist[hpos]); syncHistBtns(); } }
function syncHistBtns(){ $("undo").disabled = hpos <= 0; $("redo").disabled = hpos >= hist.length - 1; }
let persistT = null;
function persist(){
  clearTimeout(persistT);
  persistT = setTimeout(() => {
    lsSet(DOC_KEY, ser(doc)); lsSet(SET_KEY, set);
    // drop stored images nothing uses any more
    const keep = new Set(allImgIds(doc));
    (lsGet(DES_KEY) || []).forEach(d => allImgIds(d.doc).forEach(i => keep.add(i)));
    hist.forEach(h => { try { allImgIds(JSON.parse(h)).forEach(i => keep.add(i)); } catch (e) {} });
    try { Object.keys(localStorage).forEach(k => { if (k.startsWith(IMG_PREFIX) && !keep.has(k.slice(IMG_PREFIX.length))) localStorage.removeItem(k); }); } catch (e) {}
  }, 300);
}

// ---------- Rendering ----------
const fam = f => `"${f}", "Arial Narrow", Arial, sans-serif`;
function textOf(L){ let t = L.text || ""; if (L.upper) t = t.toUpperCase(); if (L.fmt) t = fmtSize(t.trim()); return t.trim(); }
function spacedWidth(c, t, sp){ let w = 0; const ch = [...t]; ch.forEach(x => w += c.measureText(x).width); return w + sp * Math.max(0, ch.length - 1); }
function drawSpaced(c, t, x0, y, sp){ let x = x0; [...t].forEach(ch => { c.fillText(ch, x, y); x += c.measureText(ch).width + sp; }); }
function rrect(c, x, y, w, h, r){
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function shapePath(c, kind, w, h, r){
  const x = -w / 2, y = -h / 2;
  if (kind === "rect") { c.beginPath(); c.rect(x, y, w, h); }
  else if (kind === "rounded") rrect(c, x, y, w, h, r * Math.min(w, h));
  else if (kind === "ellipse") { c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); }
  else if (kind === "triangle") { c.beginPath(); c.moveTo(0, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath(); }
  else if (kind === "star") {
    c.beginPath();
    for (let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.4 : 1; const px = Math.cos(a) * w / 2 * rr, py = Math.sin(a) * h / 2 * rr; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.closePath();
  }
}

function layout(c, L){
  // works out the size of each item so it can be drawn, selected and resized
  if (L.type === "text"){
    const t = textOf(L);
    let size = L.size; c.font = `${L.weight} ${size}px ${fam(L.font)}`;
    let tw = spacedWidth(c, t, size * L.spacing);
    if (L.maxW && tw > L.maxW){ size = size * L.maxW / tw; c.font = `${L.weight} ${size}px ${fam(L.font)}`; tw = spacedWidth(c, t, size * L.spacing); }
    let bw = tw, bh = size * 1.05;
    if (L.badge){ const b = L.badge; bw = tw + 2 * b.padX * size; bh = b.h * size; }
    let total = bw; if (L.badge && L.badge.lines) total = bw + 2 * (L.badge.lineLen + L.badge.lineGap) * size;
    const cx = L.align === "left" ? L.x + bw / 2 : L.align === "right" ? L.x - bw / 2 : L.x;
    L._b = { cx, cy: L.y, w: Math.max(total, 20), h: Math.max(bh, 20), t, size, tw, bw, bh };
  } else {
    L._b = { cx: L.x, cy: L.y, w: L.w, h: L.h };
  }
  return L._b;
}

function drawLayer(c, L){
  const b = layout(c, L);
  if (L.type === "text" && !b.t) return;
  c.save();
  c.globalAlpha = L.op == null ? 1 : L.op;
  c.translate(b.cx, b.cy); c.rotate((L.rot || 0) * Math.PI / 180);
  if (L.type === "text"){
    const s = b.size;
    if (L.badge){
      const g = L.badge;
      c.fillStyle = g.fill; rrect(c, -b.bw / 2, -b.bh / 2, b.bw, b.bh, g.r * s); c.fill();
      if (g.lines){
        c.fillStyle = g.lineColor; const lh = Math.max(2, s * 0.068);
        c.fillRect(-b.bw / 2 - (g.lineGap + g.lineLen) * s, -lh / 2, g.lineLen * s, lh);
        c.fillRect(b.bw / 2 + g.lineGap * s, -lh / 2, g.lineLen * s, lh);
      }
    }
    c.font = `${L.weight} ${s}px ${fam(L.font)}`; c.fillStyle = L.color; c.textBaseline = "middle"; c.textAlign = "left";
    drawSpaced(c, b.t, -b.tw / 2, L.badge ? s * 0.015 : 0, s * L.spacing);
  } else if (L.type === "image"){
    const im = IMGS[L.img];
    c.save();
    shapePath(c, L.shape === "circle" ? "ellipse" : L.shape === "rounded" ? "rounded" : "rect", L.w, L.h, L.radius || 0.15);
    c.clip();
    if (im && im.complete && im.naturalWidth) c.drawImage(im, -L.w / 2, -L.h / 2, L.w, L.h);
    else { c.fillStyle = "#dfe2ee"; c.fillRect(-L.w / 2, -L.h / 2, L.w, L.h); }
    c.restore();
    if (L.bw > 0){ shapePath(c, L.shape === "circle" ? "ellipse" : L.shape === "rounded" ? "rounded" : "rect", L.w, L.h, L.radius || 0.15); c.lineWidth = L.bw; c.strokeStyle = L.bc; c.stroke(); }
  } else if (L.type === "shape"){
    shapePath(c, L.kind, L.w, L.h, L.radius || 0.2);
    if (!L.noFill){ c.fillStyle = L.fill; c.fill(); }
    if (L.sw > 0){ c.lineWidth = L.sw; c.strokeStyle = L.stroke; c.lineJoin = "round"; c.stroke(); }
  }
  c.restore();
}

function paint(c, scale, opts){
  const H = DH();
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, DW, H);
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, DW, H);
  const bg = doc.bg;
  if (bg.mode === "color"){ c.fillStyle = bg.color; c.fillRect(0, 0, DW, H); }
  else {
    const im = bg.mode === "image" ? IMGS[bg.img] : baseImg;
    if (im && im.complete && im.naturalWidth){ c.imageSmoothingQuality = "high"; c.drawImage(im, 0, 0, DW, H); }
  }
  doc.layers.forEach(L => { if (!L.hidden) drawLayer(c, L); else layout(c, L); });
  if (opts && opts.ui){
    if (guide.x != null){ c.save(); c.strokeStyle = "#e91e63"; c.lineWidth = 2 / scale * (window.devicePixelRatio || 1); c.setLineDash([10, 8]); c.beginPath(); c.moveTo(guide.x, 0); c.lineTo(guide.x, H); c.stroke(); c.restore(); }
    if (guide.y != null){ c.save(); c.strokeStyle = "#e91e63"; c.lineWidth = 2 / scale * (window.devicePixelRatio || 1); c.setLineDash([10, 8]); c.beginPath(); c.moveTo(0, guide.y); c.lineTo(DW, guide.y); c.stroke(); c.restore(); }
    const L = sel();
    if (L && L._b){
      const b = L._b, px = (window.devicePixelRatio || 1) / scale;
      c.save(); c.translate(b.cx, b.cy); c.rotate((L.rot || 0) * Math.PI / 180);
      c.strokeStyle = "#3b48d6"; c.lineWidth = 2 * px; c.setLineDash([6 * px, 4 * px]);
      c.strokeRect(-b.w / 2 - 6 * px, -b.h / 2 - 6 * px, b.w + 12 * px, b.h + 12 * px);
      c.setLineDash([]);
      c.fillStyle = "#e3262b"; c.strokeStyle = "#fff"; c.lineWidth = 2 * px;
      c.beginPath(); c.arc(b.w / 2 + 6 * px, b.h / 2 + 6 * px, HANDLE * px, 0, Math.PI * 2); c.fill(); c.stroke();
      c.restore();
    }
  }
}

// ---------- Preview canvas ----------
const cv = $("cv"), cx = cv.getContext("2d");
const HANDLE = 9;                       // handle radius in screen px
let cssW = 0, raf = 0;
const guide = { x: null, y: null };
function sizeCanvas(){
  const w = $("cvwrap").clientWidth; if (!w) return;
  const dpr = window.devicePixelRatio || 1;
  cssW = w; const cssH = w * DH() / DW;
  cv.style.height = cssH + "px";
  cv.width = Math.round(w * dpr); cv.height = Math.round(cssH * dpr);
  draw();
}
function draw(){ cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (cv.width) paint(cx, cv.width / DW, { ui: true }); }); }
new ResizeObserver(sizeCanvas).observe($("cvwrap"));
if (document.fonts){ document.fonts.addEventListener && document.fonts.addEventListener("loadingdone", draw); document.fonts.ready.then(draw); }
function ensureFonts(){
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const want = new Set(doc.layers.filter(L => L.type === "text").map(L => `${L.weight} 40px "${L.font}"`));
  return Promise.all([...want].map(f => document.fonts.load(f).catch(() => {}))).then(() => {});
}

// ---------- Selecting, moving, resizing ----------
const sel = () => doc.layers.find(L => L.id === selId) || null;
function toDesign(e){ const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * DW, y: (e.clientY - r.top) / r.height * DH() }; }
function local(L, p){ const b = L._b, a = -(L.rot || 0) * Math.PI / 180, dx = p.x - b.cx, dy = p.y - b.cy; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }; }
function hit(p){
  const pad = 10 * DW / Math.max(cssW, 1);
  for (let i = doc.layers.length - 1; i >= 0; i--){
    const L = doc.layers[i]; if (L.hidden || !L._b) continue;
    if (L.type === "text" && !L._b.t) continue;
    const q = local(L, p); if (Math.abs(q.x) <= L._b.w / 2 + pad && Math.abs(q.y) <= L._b.h / 2 + pad) return L;
  }
  return null;
}
function onHandle(L, p){
  if (!L || !L._b) return false;
  const sc = DW / Math.max(cssW, 1), q = local(L, p), hx = L._b.w / 2 + 6 * sc, hy = L._b.h / 2 + 6 * sc;
  return Math.hypot(q.x - hx, q.y - hy) <= (HANDLE + 12) * sc;
}
let drag = null;
cv.addEventListener("pointerdown", e => {
  const p = toDesign(e); const cur = sel();
  if (cur && onHandle(cur, p)){
    const q = local(cur, p);
    drag = { mode: "resize", L: cur, q0: q, d0: Math.hypot(q.x, q.y) || 1, o: clone(cur) };
  } else {
    const L = hit(p);
    if (L){ select(L.id); drag = { mode: "move", L, p0: p, o: { x: L.x, y: L.y, cx: L._b.cx, cy: L._b.cy } }; }
    else { select(null); drag = null; }
  }
  if (drag) cv.setPointerCapture(e.pointerId);
  e.preventDefault();
});
cv.addEventListener("pointermove", e => {
  const p = toDesign(e);
  if (!drag){ const cur = sel(); cv.style.cursor = cur && onHandle(cur, p) ? "nwse-resize" : hit(p) ? "move" : "default"; return; }
  const L = drag.L, o = drag.o;
  if (drag.mode === "move"){
    let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    const snap = 8 * DW / Math.max(cssW, 1) * 1.2;
    guide.x = guide.y = null;
    const ncx = o.cx + dx, ncy = o.cy + dy;
    for (const gx of [DW / 2, 896]) if (Math.abs(ncx - gx) < snap){ dx += gx - ncx; guide.x = gx; break; }
    if (Math.abs(ncy - DH() / 2) < snap){ dy += DH() / 2 - ncy; guide.y = DH() / 2; }
    L.x = Math.round((o.x + dx) * 10) / 10; L.y = Math.round((o.y + dy) * 10) / 10;
  } else {
    const q = local(L, p);
    if (L.type === "shape"){
      L.w = Math.round(Math.max(6, Math.abs(o.w * q.x / (drag.q0.x || 1))));
      L.h = Math.round(Math.max(6, Math.abs(o.h * q.y / (drag.q0.y || 1))));
    } else {
      const r = Math.max(0.05, Math.min(20, Math.hypot(q.x, q.y) / drag.d0));
      if (L.type === "text"){ L.size = Math.max(4, +(o.size * r).toFixed(1)); if (o.maxW) L.maxW = Math.round(o.maxW * r); }
      else { L.w = Math.round(Math.max(8, o.w * r)); L.h = Math.round(Math.max(8, o.h * r)); }
    }
  }
  draw(); liveProps();
});
function endDrag(){ if (drag){ drag = null; guide.x = guide.y = null; commit(); draw(); buildProps(); } }
cv.addEventListener("pointerup", endDrag);
cv.addEventListener("pointercancel", endDrag);
cv.addEventListener("dblclick", () => { const t = $("p_text"); if (t){ t.focus(); t.select(); } });
document.addEventListener("keydown", e => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z"){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  const L = sel(); if (!L) return;
  if (e.key === "Delete" || e.key === "Backspace"){ e.preventDefault(); removeLayer(L.id); return; }
  const step = e.shiftKey ? 10 : 1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (mv){ e.preventDefault(); L.x += mv[0]; L.y += mv[1]; draw(); liveProps(); clearTimeout(L._kt); L._kt = setTimeout(commit, 400); }
});

function select(id){ selId = id; buildProps(); buildLayers(); draw(); }

// ---------- Adding things ----------
function addLayer(L){ doc.layers.push(L); commit(); select(L.id); buildLayers(); }
$("addText").onclick = () => { addLayer(textLayer({ name: "Text", text: "NEW TEXT", x: DW / 2, y: DH() / 2, size: 70, weight: "800" })); const t = $("p_text"); if (t){ t.focus(); t.select(); } };
$("addShape").onclick = () => addLayer({ id: uid(), type: "shape", name: "Shape", kind: "rounded", x: DW / 2, y: DH() / 2, w: 300, h: 160, fill: "#b10c0a", noFill: false, stroke: "#0b1747", sw: 0, radius: 0.2, rot: 0, op: 1, hidden: false });
$("addImg").onclick = () => $("imgFile").click();
$("imgFile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const { id, im } = await storeUpload(f, 1600);
    const max = 420, r = Math.min(max / im.naturalWidth, max / im.naturalHeight, 1.5);
    addLayer({ id: uid(), type: "image", name: f.name.replace(/\.[^.]+$/, "").slice(0, 30) || "Image", img: id, x: DW / 2, y: DH() / 2,
      w: Math.round(im.naturalWidth * r), h: Math.round(im.naturalHeight * r), ratio: im.naturalWidth / im.naturalHeight,
      shape: "rect", radius: 0.15, bw: 0, bc: "#0b1747", rot: 0, op: 1, hidden: false });
  } catch (err) { alert(err.message); }
};
function storeUpload(file, maxSide){
  return new Promise((res, rej) => {
    const rd = new FileReader();
    rd.onerror = () => rej(new Error("That file couldn’t be read."));
    rd.onload = () => {
      const im0 = new Image();
      im0.onerror = () => rej(new Error("That file isn’t an image this browser can open."));
      im0.onload = () => {
        const r = Math.min(1, maxSide / Math.max(im0.naturalWidth, im0.naturalHeight));
        const c = document.createElement("canvas"); c.width = Math.round(im0.naturalWidth * r); c.height = Math.round(im0.naturalHeight * r);
        const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im0, 0, 0, c.width, c.height);
        const png = /png|gif|webp|svg/i.test(file.type);
        let data = png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.92);
        if (data.length > 2.5e6) data = c.toDataURL("image/jpeg", 0.85);
        const id = uid();
        if (!lsSet(IMG_PREFIX + id, data)) return rej(new Error("There isn’t room to save more images. Delete an image you no longer use and try again."));
        const im = new Image(); im.onload = () => { IMGS[id] = im; res({ id, im }); }; im.src = data;
      };
      im0.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
function removeLayer(id){ doc.layers = doc.layers.filter(L => L.id !== id); if (selId === id) selId = null; commit(); refreshAll(); }

// ---------- Properties panel ----------
function getP(L, k){ return k.split(".").reduce((o, p) => o == null ? o : o[p], L); }
function setP(L, k, v){ const ps = k.split("."); let o = L; for (let i = 0; i < ps.length - 1; i++) o = o[ps[i]]; o[ps[ps.length - 1]] = v; }
const ctl = {
  slider: (k, label, min, max, step) => `<label class="f" for="p_${k}">${label}</label><div class="slider"><input type="range" id="p_${k}" data-k="${k}" data-t="num" min="${min}" max="${max}" step="${step}"><input type="number" data-k="${k}" data-t="num" step="${step}" aria-label="${label}"></div>`,
  color: (k, label) => `<div><label class="f">${label}</label><input type="color" data-k="${k}" data-t="color" aria-label="${label}"></div>`,
  select: (k, label, opts) => `<div><label class="f">${label}</label><select data-k="${k}" data-t="str" aria-label="${label}">${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select></div>`,
  check: (k, label) => `<label class="check"><input type="checkbox" data-k="${k}" data-t="bool"> <span>${label}</span></label>`,
  num: (k, label, step) => `<div><label class="f">${label}</label><input type="number" data-k="${k}" data-t="num" step="${step || 1}" aria-label="${label}"></div>`
};
function buildProps(){
  const L = sel(), box = $("props");
  if (!L){ $("propsTitle").textContent = "Selected item"; box.innerHTML = '<p class="empty-sel">Tap something on the label to edit it, or add text, an image or a shape.</p>'; return; }
  $("propsTitle").textContent = L.name || "Selected item";
  let h = "";
  if (L.type === "text"){
    h += `<label class="f" for="p_text">Text</label><textarea id="p_text" data-k="text" data-t="str" rows="2" spellcheck="false"></textarea>`;
    h += `<div class="row">${ctl.select("font", "Font", FONTS.map(f => [f, f]))}${ctl.select("weight", "Weight", WEIGHTS)}</div>`;
    h += ctl.slider("size", "Text size", 6, 300, 0.5);
    h += `<div class="row">${ctl.color("color", "Text color")}${ctl.select("align", "Line up from", [["left","Left edge"],["center","Center"],["right","Right edge"]])}</div>`;
    h += ctl.slider("spacing", "Letter spacing", -0.05, 0.6, 0.01);
    h += ctl.check("upper", "ALL CAPS");
    h += `<label class="check"><input type="checkbox" id="p_fit" ${L.maxW ? "checked" : ""}> <span>Shrink long text to fit a width</span></label>`;
    if (L.maxW) h += ctl.slider("maxW", "Fit width", 40, DW, 1);
    h += `<label class="check"><input type="checkbox" id="p_badge" ${L.badge ? "checked" : ""}> <span>Background box</span></label>`;
    if (L.badge){
      h += `<div class="row">${ctl.color("badge.fill", "Box color")}${ctl.color("badge.lineColor", "Side line color")}</div>`;
      h += ctl.slider("badge.padX", "Box padding", 0, 1.5, 0.01) + ctl.slider("badge.h", "Box height", 0.8, 3, 0.01) + ctl.slider("badge.r", "Corner rounding", 0, 0.6, 0.01);
      h += ctl.check("badge.lines", "Lines on each side");
    }
  } else if (L.type === "image"){
    h += ctl.slider("w", "Width", 10, DW * 1.5, 1);
    h += ctl.check("free", "Stretch freely (unlock proportions)");
    if (L.free) h += ctl.slider("h", "Height", 10, DW, 1);
    h += `<div class="row">${ctl.select("shape", "Shape", [["rect","Rectangle"],["rounded","Rounded corners"],["circle","Circle / oval"]])}${ctl.color("bc", "Border color")}</div>`;
    if (L.shape === "rounded") h += ctl.slider("radius", "Corner rounding", 0, 0.5, 0.01);
    h += ctl.slider("bw", "Border thickness", 0, 40, 0.5);
    h += `<div class="btns"><button type="button" id="p_replace">Replace image</button><button type="button" id="p_fitw">Fit to label</button></div>`;
  } else if (L.type === "shape"){
    h += ctl.select("kind", "Shape", [["rect","Rectangle"],["rounded","Rounded rectangle"],["ellipse","Circle / oval"],["triangle","Triangle"],["star","Star"]]);
    h += `<div class="row">${ctl.num("w", "Width", 1)}${ctl.num("h", "Height", 1)}</div>`;
    if (L.kind === "rounded") h += ctl.slider("radius", "Corner rounding", 0, 0.5, 0.01);
    h += `<div class="row">${ctl.color("fill", "Fill color")}${ctl.color("stroke", "Outline color")}</div>`;
    h += ctl.check("noFill", "No fill (outline only)");
    h += ctl.slider("sw", "Outline thickness", 0, 40, 0.5);
  }
  h += ctl.slider("rot", "Rotate", -180, 180, 1);
  h += ctl.slider("op", "Opacity", 0.05, 1, 0.01);
  h += `<div class="row3">${ctl.num("x", "Left/right", 1)}${ctl.num("y", "Up/down", 1)}<div><label class="f">&nbsp;</label><button type="button" id="p_center" style="width:100%">Center</button></div></div>`;
  h += `<div class="btns"><button type="button" id="p_dup">Duplicate</button><button type="button" id="p_up">Bring forward</button><button type="button" id="p_down">Send back</button><button type="button" class="danger" id="p_del">Delete</button></div>`;
  if (L.role) h += `<p class="hint">This item is linked to “${esc(L.name)}” in Label info.</p>`;
  box.innerHTML = h;
  liveProps();
  box.querySelectorAll("[data-k]").forEach(el => {
    const k = el.dataset.k, t = el.dataset.t;
    const read = () => t === "num" ? parseFloat(el.value) : t === "bool" ? el.checked : el.value;
    el.addEventListener("input", () => {
      const v = read(); if (t === "num" && isNaN(v)) return;
      setP(L, k, v);
      if (L.type === "image" && k === "w" && !L.free) L.h = Math.round(v / (L.ratio || 1));
      if (L.role && k === "text") syncQuick();
      draw(); liveProps(el); buildLayers();
    });
    el.addEventListener("change", () => {
      commit();
      if (["shape","kind","free"].includes(k)) buildProps();
      if (["font","weight"].includes(k)) ensureFonts().then(draw);
    });
  });
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  const fit = $("p_fit"); if (fit) fit.onchange = () => { L.maxW = fit.checked ? Math.round(Math.max(200, (L._b && L._b.bw) || 400)) : 0; commit(); buildProps(); draw(); };
  const bd = $("p_badge"); if (bd) bd.onchange = () => { L.badge = bd.checked ? defaultBadge() : null; commit(); buildProps(); draw(); };
  on("p_center", () => { const b = L._b; L.x += DW / 2 - b.cx; commit(); draw(); liveProps(); });
  on("p_dup", () => { const n = clone(L); n.id = uid(); delete n.role; n.name = (L.name || "Item") + " copy"; n.x += 30; n.y += 30; addLayer(n); });
  on("p_up", () => moveLayer(L.id, 1));
  on("p_down", () => moveLayer(L.id, -1));
  on("p_del", () => removeLayer(L.id));
  on("p_fitw", () => { const r = Math.min(DW / L.w, DH() / L.h); L.w = Math.round(L.w * r); L.h = Math.round(L.h * r); L.x = DW / 2; L.y = DH() / 2; commit(); draw(); liveProps(); });
  on("p_replace", () => {
    const fi = $("imgFile"); const prev = fi.onchange;
    fi.onchange = async e => {
      fi.onchange = prev; const f = e.target.files[0]; e.target.value = ""; if (!f) return;
      try { const { id, im } = await storeUpload(f, 1600); L.img = id; L.ratio = im.naturalWidth / im.naturalHeight; if (!L.free) L.h = Math.round(L.w / L.ratio); commit(); draw(); }
      catch (err) { alert(err.message); }
    };
    fi.click();
  });
}
function liveProps(except){
  const L = sel(); if (!L) return;
  $("props").querySelectorAll("[data-k]").forEach(el => {
    if (el === except || el === document.activeElement && el.tagName !== "INPUT") return;
    if (el === document.activeElement && el.type !== "range") return;
    const v = getP(L, el.dataset.k);
    if (el.dataset.t === "bool") el.checked = !!v;
    else if (el.dataset.t === "num") el.value = v == null ? "" : Math.round(v * 100) / 100;
    else el.value = v == null ? "" : v;
  });
}
function moveLayer(id, dir){
  const i = doc.layers.findIndex(L => L.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= doc.layers.length) return;
  [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; commit(); buildLayers(); draw();
}

// ---------- Layers list ----------
function layerLabel(L){
  if (L.role) return L.name;
  if (L.type === "text") return "Text: " + (textOf(L) || "(empty)");
  return L.name || (L.type === "image" ? "Image" : "Shape");
}
function buildLayers(){
  const ul = $("layers");
  ul.innerHTML = doc.layers.map((L, i) => `<li class="${L.id === selId ? "on" : ""} ${L.hidden ? "hid" : ""}" data-id="${L.id}">
    <button type="button" class="nm" data-a="sel">${esc(layerLabel(L))}</button>
    <button type="button" class="ic" data-a="vis" aria-label="${L.hidden ? "Show" : "Hide"}">${L.hidden ? "Show" : "Hide"}</button>
    <button type="button" class="ic" data-a="down" aria-label="Move down" ${i === 0 ? "disabled" : ""}>↓</button>
    <button type="button" class="ic" data-a="up" aria-label="Move up" ${i === doc.layers.length - 1 ? "disabled" : ""}>↑</button>
  </li>`).join("") || '<li><span class="hint">No items yet.</span></li>';
  ul.querySelectorAll("li[data-id] button").forEach(b => b.onclick = () => {
    const id = b.closest("li").dataset.id, L = doc.layers.find(x => x.id === id), a = b.dataset.a;
    if (a === "sel") select(id);
    else if (a === "vis"){ L.hidden = !L.hidden; commit(); buildLayers(); draw(); }
    else moveLayer(id, a === "up" ? 1 : -1);
  });
}

// ---------- Label info (quick fields) ----------
function syncQuick(){
  document.querySelectorAll("input[data-role]").forEach(el => {
    const L = doc.layers.find(x => x.role === el.dataset.role);
    if (el.dataset.ph == null) el.dataset.ph = el.placeholder || "";
    el.disabled = !L; if (el !== document.activeElement) el.value = L ? L.text : "";
    el.placeholder = L ? el.dataset.ph : "Deleted from the design";
  });
}
document.querySelectorAll("input[data-role]").forEach(el => {
  el.addEventListener("input", () => {
    const L = doc.layers.find(x => x.role === el.dataset.role); if (!L) return;
    L.text = el.value; draw(); if (L.id === selId) liveProps(); buildLayers(); updateSpec();
  });
  el.addEventListener("change", commit);
});

// ---------- Background ----------
function buildBg(){
  const m = doc.bg.mode;
  $("bgSeg").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.bg === m));
  let h = "";
  if (m === "template") h = '<p class="hint">Your Patriot Peptides label artwork. Your text and images sit on top of it.</p>';
  if (m === "image") h = `<p class="hint">${doc.bg.img ? "Your image fills the whole label." : "Upload an image to fill the whole label, such as a different label design."}</p><div class="btns"><button type="button" id="bgUp">${doc.bg.img ? "Replace image" : "Upload image"}</button></div>`;
  if (m === "color") h = `<label class="f" for="bgColor">Color</label><input type="color" id="bgColor" value="${doc.bg.color}">`;
  $("bgOpts").innerHTML = h;
  if ($("bgUp")) $("bgUp").onclick = () => $("bgFile").click();
  if ($("bgColor")){ $("bgColor").oninput = e => { doc.bg.color = e.target.value; draw(); }; $("bgColor").onchange = commit; }
}
$("bgSeg").querySelectorAll("button").forEach(b => b.onclick = () => {
  doc.bg.mode = b.dataset.bg; commit(); buildBg(); draw();
  if (doc.bg.mode === "image" && !doc.bg.img) $("bgFile").click();
});
$("bgFile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { const { id } = await storeUpload(f, 2400); doc.bg.img = id; doc.bg.mode = "image"; commit(); buildBg(); draw(); }
  catch (err) { alert(err.message); }
};

// ---------- Saved designs ----------
function buildDesigns(){
  const list = lsGet(DES_KEY) || [];
  $("designs").innerHTML = list.map((d, i) => `<li><span>${esc(d.name)}</span><button type="button" data-i="${i}" data-a="load">Open</button><button type="button" class="danger" data-i="${i}" data-a="del" aria-label="Delete ${esc(d.name)}">Delete</button></li>`).join("") || '<li class="hint">No saved designs yet.</li>';
  $("designs").querySelectorAll("button").forEach(b => b.onclick = () => {
    const list = lsGet(DES_KEY) || [], d = list[+b.dataset.i]; if (!d) return;
    if (b.dataset.a === "load"){ doc = clone(d.doc); allImgIds(doc).forEach(loadImg); selId = null; commit(); refreshAll(); $("dname").value = d.name; }
    else if (confirm(`Delete the saved design “${d.name}”?`)){ list.splice(+b.dataset.i, 1); lsSet(DES_KEY, list); buildDesigns(); persist(); }
  });
}
$("dsave").onclick = () => {
  const name = $("dname").value.trim() || (textOf(doc.layers.find(L => L.role === "name") || {}) || "My design");
  const list = lsGet(DES_KEY) || [];
  const d = { name, doc: clone(doc) };
  const i = list.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
  if (i >= 0){ if (!confirm(`Replace the saved design “${list[i].name}”?`)) return; list[i] = d; } else list.push(d);
  if (!lsSet(DES_KEY, list)) { alert("There isn’t room to save another design. Delete one you no longer use."); return; }
  $("dname").value = name; buildDesigns();
};
$("resetDesign").onclick = () => {
  if (!confirm("Go back to the original Patriot Peptides design? Your product name, quantity, lot and expiration stay.")) return;
  const keep = {}; doc.layers.forEach(L => { if (L.role) keep[L.role] = L.text; });
  const w = doc.w, h = doc.h;
  doc = defaultDoc(); doc.w = w; doc.h = h; doc.layers.forEach(L => { if (L.role && keep[L.role] != null) L.text = keep[L.role]; });
  selId = null; commit(); refreshAll();
};

// ---------- Size and printing ----------
function updateSpec(){
  $("sizeNote").textContent = `${doc.w} × ${doc.h} mm`;
  $("spec").textContent = `PDF · ${doc.w} × ${doc.h} mm · 1200 dpi · quantity ${set.copies}`;
}
function bindSize(){
  $("w").value = doc.w; $("h").value = doc.h; $("lock").checked = !!set.lock;
  $("copies").value = set.copies; $("gap").value = set.gap; $("cut").checked = !!set.cut;
  const onSize = which => {
    const wv = parseFloat($("w").value), hv = parseFloat($("h").value);
    if (which === "w" && wv >= 5){ if (set.lock) { doc.h = +(wv * doc.h / doc.w).toFixed(2); $("h").value = doc.h; } doc.w = wv; }
    if (which === "h" && hv >= 5){ if (set.lock) { doc.w = +(hv * doc.w / doc.h).toFixed(2); $("w").value = doc.w; } doc.h = hv; }
    sizeCanvas(); updateSpec();
  };
  $("w").oninput = () => onSize("w"); $("h").oninput = () => onSize("h");
  $("w").onchange = $("h").onchange = commit;
  $("lock").onchange = e => { set.lock = e.target.checked; persist(); };
  $("copies").oninput = e => { const v = parseInt(e.target.value, 10); if (v >= 1){ set.copies = Math.min(5000, v); updateSpec(); persist(); } };
  $("gap").oninput = e => { const v = parseFloat(e.target.value); if (v >= 0){ set.gap = v; persist(); } };
  $("cut").onchange = e => { set.cut = e.target.checked; persist(); };
}
async function renderHi(dpi){
  await ensureFonts();
  const W = Math.round(doc.w / 25.4 * dpi), H = Math.round(W * DH() / DW);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  paint(c.getContext("2d"), W / DW, { ui: false });
  return c;
}
async function fillPrint(){
  const c = await renderHi(600), po = $("printOut");
  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  if (fillPrint.url) URL.revokeObjectURL(fillPrint.url);
  const src = fillPrint.url = URL.createObjectURL(blob);
  po.style.setProperty("--gap", set.gap + "mm"); po.classList.toggle("cut", !!set.cut);
  const one = `<img src="${src}" alt="" style="width:${doc.w}mm;height:${doc.h}mm">`;
  po.innerHTML = one.repeat(Math.max(1, set.copies | 0));
  await Promise.all([...po.querySelectorAll("img")].slice(0, 1).map(im => im.decode ? im.decode().catch(() => {}) : 0));
}
$("print").onclick = async () => { $("print").disabled = true; try { await fillPrint(); window.print(); } finally { $("print").disabled = false; } };

// ---------- Printer file (PDF) ----------
function setStatus(msg, err){ const el = $("status"); el.textContent = msg; el.classList.toggle("err", !!err); }
const inClaude = () => !!(window.claude && window.claude.use);
async function buildPDF(){
  const role = r => textOf(doc.layers.find(L => L.role === r) || { text: "" });
  const name = role("name"), qty = role("qty"), lot = role("lot");
  const c = await renderHi(1200);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: doc.w >= doc.h ? "landscape" : "portrait", unit: "mm", format: [doc.w, doc.h], compress: true });
  pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, doc.w, doc.h, undefined, "NONE");
  pdf.setProperties({ title: `${name} ${qty} label`.trim(), subject: `Label size ${doc.w} x ${doc.h} mm, 1200 dpi, quantity ${set.copies}${lot ? ", lot " + lot : ""}`, author: "Patriot Peptides", keywords: `${doc.w}x${doc.h}mm, qty ${set.copies}`, creator: "Patriot Peptides label maker" });
  const safe = s => s.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");
  const filename = `${safe(name) || "label"}${qty ? "_" + safe(qty.replace(/\s+/g, "")) : ""}${lot ? "_LOT-" + safe(lot) : ""}_${doc.w}x${doc.h}mm_qty${set.copies}.pdf`;
  return { filename, blob: pdf.output("blob") };
}
async function shareOrDownload(filename, blob){
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] })){
    try { await navigator.share({ files: [file], title: filename }); return "shared"; }
    catch (err) {
      if (err && err.name === "AbortError") return "cancelled";
      if (err && err.name === "NotAllowedError"){
        const sb = $("shareNow"); sb.hidden = false;
        sb.onclick = () => { sb.hidden = true; navigator.share({ files: [file], title: filename }).then(() => setStatus(`Ready: ${filename}`)).catch(() => {}); };
        return "needs-tap";
      }
      throw err;
    }
  }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "downloaded";
}
$("export").onclick = async () => {
  if (!window.jspdf){ setStatus("The PDF tool didn’t load. Check your connection and reload the page.", true); return; }
  const btn = $("export"); btn.disabled = true; setStatus("Building the printer file…");
  try {
    const { filename, blob } = await buildPDF();
    if (inClaude()){
      const dl = await Promise.resolve(window.claude.use("downloads")).catch(() => null);
      if (dl){ await dl.save({ filename, data: blob }); setStatus(`Saved ${filename}`); return; }
    }
    const r = await shareOrDownload(filename, blob);
    setStatus(r === "cancelled" ? "Share cancelled." : r === "needs-tap" ? "File ready. Tap Share PDF to send it." : `Ready: ${filename}`);
  } catch (e) {
    const code = e && e.code;
    if (code === "declined") setStatus("Save cancelled.");
    else if (code === "rate_limited") setStatus("A save is already open. Finish it, then try again.", true);
    else setStatus("Couldn’t create the file: " + ((e && e.message) || "unknown error"), true);
  } finally { btn.disabled = false; }
};

// ---------- Start ----------
$("undo").onclick = undo; $("redo").onclick = redo;
function refreshAll(){ syncQuick(); buildProps(); buildLayers(); buildBg(); bindSize(); updateSpec(); sizeCanvas(); }
refreshAll(); buildDesigns(); syncHistBtns();
ensureFonts().then(draw);
})();
