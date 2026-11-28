import { MOTIFS, MOTIF_SETS } from './motifs.js';
// Everything 2D: colour maths, fonts, patterns, borders, logos, label layouts, templates.
// The label is painted on a canvas from a "brand" object (the design plan), then wrapped onto 3D.

// ---------- colour ----------
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export function toRgb(h) { const n = parseInt(String(h).replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = (h) => { const [r, g, b] = toRgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
export const contrast = (a, b) => { const A = luminance(a), B = luminance(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
export const isDark = (h) => luminance(h) < 0.2;
export function mix(a, b, t) { const A = toRgb(a), B = toRgb(b); return hex(...A.map((v, i) => v + (B[i] - v) * t)); }
export const autoInk = (bg) => (contrast(bg, '#1c1a17') >= contrast(bg, '#fbf7ef') ? '#1c1a17' : '#fbf7ef');
// Nudge a colour lighter/darker until it reads on a background.
export function readable(col, bg, min = 3) {
  let c = col;
  const towards = isDark(bg) ? '#ffffff' : '#000000';
  for (let i = 0; i < 12 && contrast(c, bg) < min; i++) c = mix(c, towards, 0.15);
  return c;
}

// k-means (k=5) on a 64×64 copy of the image → main colours, most common first.
export function extractPalette(img) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 160) px.push([d[i], d[i + 1], d[i + 2]]);
  if (px.length < 20) return ['#2b2520', '#d9a35b'];
  let cs = Array.from({ length: 5 }, (_, i) => px[Math.floor((i / 5) * px.length)]);
  for (let it = 0; it < 10; it++) {
    const sums = cs.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let bi = 0, bd = 1e9;
      cs.forEach((c2, i) => { const dd = (p[0] - c2[0]) ** 2 + (p[1] - c2[1]) ** 2 + (p[2] - c2[2]) ** 2; if (dd < bd) { bd = dd; bi = i; } });
      const s = sums[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    cs = sums.map((s, i) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3]] : [...cs[i], 0]));
  }
  cs.sort((a, b) => b[3] - a[3]);
  const cols = cs.filter((c2) => c2[3] > 0).map((c2) => hex(c2[0], c2[1], c2[2]));
  const main = cols[0];
  const accent = cols.slice(1).sort((a, b) => contrast(b, main) - contrast(a, main))[0] || autoInk(main);
  return [main, accent, ...cols.slice(1)];
}
// Share of the logo's square that is solid (a badge-style logo carries its own background).
// are the 4 corners (nearly) the same colour? → a plain background we can remove
function cornerData(img) {
  const S = 96, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data;
  const px = (x, y) => { const i = (y * S + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  return [px(2, 2), px(S - 3, 2), px(2, S - 3), px(S - 3, S - 3)];
}
export function plainCorners(img) {
  const cs = cornerData(img), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return cs.every((c) => dist(c, cs[0]) < 28);
}
// flood-fill the background away from the edges (soft edge so it doesn't look cut out)
export function removeBackground(img) {
  const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, W, H), d = im.data, bg = cornerData(img)[0], seen = new Uint8Array(W * H), q = [];
  const near = (i, tol) => Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]) < tol;
  for (let x = 0; x < W; x++) q.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) q.push(y * W, y * W + W - 1);
  while (q.length) { const i = q.pop(); if (seen[i] || !near(i, 60)) continue; seen[i] = 1; const x = i % W, y = (i / W) | 0;
    if (x > 0) q.push(i - 1); if (x < W - 1) q.push(i + 1); if (y > 0) q.push(i - W); if (y < H - 1) q.push(i + W); }
  for (let i = 0; i < W * H; i++) if (seen[i]) { const dd = Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]); d[i * 4 + 3] = Math.min(255, Math.max(0, (dd - 25) * 7)); }
  g.putImageData(im, 0, 0);
  return c;
}
export function logoCoverage(img) {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'); const k = 48 / Math.max(img.width, img.height);
  g.drawImage(img, (48 - img.width * k) / 2, (48 - img.height * k) / 2, img.width * k, img.height * k);
  const d = g.getImageData(0, 0, 48, 48).data; let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++;
  return n / (48 * 48);
}
// Average colour of the visible pixels of an image (used by the design audit).
export function averageColor(img) {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 160) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  return n ? hex(r / n, gg / n, b / n) : '#888888';
}

// ---------- fonts ----------
export const FONTS = {
  'Instrument Serif': { w: 400, label: 'Elegant serif' },
  'DM Serif Display': { w: 400, label: 'Bold serif' },
  'Bebas Neue': { w: 400, label: 'Condensed' },
  'Space Grotesk': { w: null, label: 'Modern' },
  Inter: { w: null, label: 'Clean sans' },
  Caveat: { w: 600, label: 'Handwritten' },
  'Tiro Devanagari Hindi': { w: 400, label: 'Hindi serif' },
  Mukta: { w: null, label: 'Hindi sans' },
  Fraunces: { w: null, label: 'Soft serif' },
  'Cormorant Garamond': { w: null, label: 'Luxury serif' },
  Marcellus: { w: 400, label: 'Classic caps' },
  'Abril Fatface': { w: 400, label: 'Fat serif' },
  'Rozha One': { w: 400, label: 'Indian display' },
  'Young Serif': { w: 400, label: 'Warm serif' },
  Shrikhand: { w: 400, label: 'Retro bold' },
  'Baloo 2': { w: null, label: 'Rounded' },
  Unbounded: { w: null, label: 'Wide modern' },
  'Bricolage Grotesque': { w: null, label: 'Quirky sans' },
  Syne: { w: null, label: 'Art-school' },
};
export const fontWeight = (f, w) => FONTS[f]?.w ?? (w >= 700 ? 700 : w >= 600 ? 600 : w >= 500 ? 500 : 400);
export const fontCss = (f, w, size, italic = false) => `${italic && f === 'Instrument Serif' ? 'italic ' : ''}${fontWeight(f, w)} ${size}px "${f}", "Mukta", "Tiro Devanagari Hindi", sans-serif`;
export async function loadFonts(...families) {
  await Promise.all(families.filter(Boolean).flatMap((f) => [400, 600, 700].map((w) => document.fonts.load(fontCss(f, w, 40)).catch(() => {}))));
}

// ---------- images ----------
export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

// ---------- text helpers ----------
function text(g, str, x, y, size, color, { font = 'Inter', weight = 600, align = 'center', spacing = 0, italic = false, maxW = Infinity } = {}) {
  if (!str) return;
  g = g.__raw || g;
  let id = null, e = null;
  if (CUR) {
    id = nextId(`text-${CUR.style}`); e = edit(id);
    if (e?.hide) { rec({ id, kind: 'text', label: String(e.text ?? str), hidden: true }); return; }
    if (e?.text != null) str = e.text; if (e?.color) color = e.color; if (e?.scale) { size *= e.scale; maxW *= e.scale; }
    if (!str) return;
  }
  g.save(); shifted(g, e);
  g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
  let s = size;
  const set = () => { g.font = fontCss(font, weight, s, italic); if ('letterSpacing' in g) g.letterSpacing = `${spacing * (s / size)}px`; };
  set();
  while (g.measureText(str).width > maxW && s > size * 0.45) { s *= 0.93; set(); } // shrink to fit
  g.fillText(str, x, y);
  if (id) { const wd = g.measureText(str).width, hh = s * 1.25, p = new Path2D(); p.rect(x - (g.textAlign === 'center' ? wd / 2 : g.textAlign === 'right' ? wd : 0), y - hh / 2, wd, hh); rec({ id, kind: 'text', label: str, text: str, path: p, m: g.getTransform(), op: 'fill' }); }
  g.restore();
}

// ---------- every piece of the design is its own editable element ----------
// While a panel paints, each line, shape, text and the logo gets a stable id (side:part:n).
// b.els[id] can hide it, move it (dx, dy as fractions of the panel), recolour or resize it.
let CUR = null, RECORD = null;
export function withRecording(fn) { RECORD = []; let out; try { out = fn(); } finally { var r = RECORD; RECORD = null; } return [out, r]; }
function nextId(part) { const n = (CUR.n[part] = (CUR.n[part] ?? -1) + 1); return `${CUR.role}:${part}:${n}`; }
function edit(id) { return CUR?.b.els?.[id]; }
function rec(o) { if (RECORD && CUR) RECORD.push(o); }
function shifted(t, e) { if (!e || (!e.dx && !e.dy)) return; const m = t.getTransform(); t.setTransform(new DOMMatrix().translateSelf((e.dx || 0) * CUR.w, (e.dy || 0) * CUR.h).multiplySelf(m)); }
const PATH_OPS = new Set(['moveTo', 'lineTo', 'arc', 'arcTo', 'rect', 'roundRect', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'closePath']);
const PART_LABEL = { border: 'Border line', centre: 'Centre shape', deco: 'Shape' };
function track(g, part, group = false) {
  const t = g.__raw || g; if (!CUR) return t;
  let path = new Path2D(), gid = null;
  const label = PART_LABEL[part.split('-')[0]] || 'Shape';
  const id = () => (group ? (gid ??= nextId(part)) : nextId(part));
  const draw = (op, p, args) => {
    const i = id(), e = edit(i);
    if (e?.hide) { if (!RECORD?.some((r) => r.id === i)) rec({ id: i, kind: op, label, hidden: true }); return; }
    const touched = e && (e.dx || e.dy || e.color || e.width);
    if (touched) { t.save(); shifted(t, e); if (e.color) { t.fillStyle = e.color; t.strokeStyle = e.color; } if (e.width) t.lineWidth *= e.width; }
    t[op](p, ...args);
    rec({ id: i, kind: op, label, path: p, m: t.getTransform(), op, lw: t.lineWidth });
    if (touched) t.restore();
  };
  return new Proxy(t, {
    get(o, k) {
      if (k === '__raw') return t;
      if (k === 'beginPath') return () => { path = new Path2D(); t.beginPath(); };
      if (PATH_OPS.has(k)) return (...a) => { path[k](...a); t[k](...a); };
      if (k === 'stroke' || k === 'fill') return (...a) => { const p = a[0] instanceof Path2D ? a.shift() : path; draw(k, p, a); };
      if (k === 'strokeRect' || k === 'fillRect') return (x, y, w, h) => { const p = new Path2D(); p.rect(x, y, w, h); draw(k === 'strokeRect' ? 'stroke' : 'fill', p, []); };
      if (k === 'fillText') return (str, x, y) => {
        const i = id(), e = edit(i); if (e?.hide) { rec({ id: i, kind: 'text', label: 'Big type', hidden: true }); return; }
        t.save(); shifted(t, e); if (e?.color) t.fillStyle = e.color; t.fillText(str, x, y);
        const wd = t.measureText(str).width, p = new Path2D(); p.rect(x - wd / 2, y - wd * 0.2, wd, wd * 0.4);
        rec({ id: i, kind: 'fill', label: 'Big type', path: p, m: t.getTransform(), op: 'fill' }); t.restore();
      };
      const v = o[k]; return typeof v === 'function' ? v.bind(o) : v;
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
// ---------- patterns (procedural tiles) ----------
export const PATTERNS = {
  none: 'None', rangoli: 'Rangoli / kolam', warli: 'Warli', madhubani: 'Madhubani', kalamkari: 'Kalamkari paisley',
  blockprint: 'Block-print booti', botanical: 'Botanical', dots: 'Polka dots', stripes: 'Stripes', chevron: 'Chevron', folk: 'Folk motifs (dense)',
};
const tileCache = new Map();
function tile(type, color, image) {
  const key = type + color + (image ? image.src || 'img' : '');
  if (tileCache.has(key)) return tileCache.get(key);
  const T = 160, c = document.createElement('canvas'); c.width = c.height = T;
  const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = color; g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round';
  const circle = (x, y, r, fill = false) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); fill ? g.fill() : g.stroke(); };
  if (type === 'image' && image) { g.drawImage(image, 0, 0, T, T); }
  if (type === 'dots') { circle(40, 40, 9, true); circle(120, 120, 9, true); }
  if (type === 'stripes') { g.lineWidth = 12; for (let i = -T; i < T * 2; i += 40) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + T, T); g.stroke(); } }
  if (type === 'chevron') { g.lineWidth = 6; for (const y of [30, 110]) { g.beginPath(); for (let x = 0; x <= T; x += 40) g.lineTo(x, y + (x / 40) % 2 * 24); g.stroke(); } }
  if (type === 'rangoli') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) circle(20 + i * 40, 20 + j * 40, 3.5, true);
    for (const [x, y] of [[40, 40], [120, 120], [120, 40], [40, 120]]) { g.beginPath(); g.moveTo(x, y - 30); g.quadraticCurveTo(x + 30, y - 30, x + 30, y); g.quadraticCurveTo(x + 30, y + 30, x, y + 30); g.quadraticCurveTo(x - 30, y + 30, x - 30, y); g.quadraticCurveTo(x - 30, y - 30, x, y - 30); g.stroke(); }
  }
  if (type === 'warli') {
    const fig = (x, y, s = 1) => {
      circle(x, y - 26 * s, 6 * s, true);
      g.beginPath(); g.moveTo(x - 10 * s, y - 18 * s); g.lineTo(x + 10 * s, y - 18 * s); g.lineTo(x, y - 4 * s); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x, y - 4 * s); g.lineTo(x - 10 * s, y + 10 * s); g.lineTo(x + 10 * s, y + 10 * s); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x - 10 * s, y - 17 * s); g.lineTo(x - 20 * s, y - 6 * s); g.moveTo(x + 10 * s, y - 17 * s); g.lineTo(x + 20 * s, y - 6 * s);
      g.moveTo(x - 4 * s, y + 10 * s); g.lineTo(x - 9 * s, y + 22 * s); g.moveTo(x + 4 * s, y + 10 * s); g.lineTo(x + 9 * s, y + 22 * s); g.stroke();
    };
    fig(40, 60); fig(80, 60); fig(120, 60);
    g.beginPath(); g.moveTo(0, 90); g.lineTo(T, 90); g.stroke();
    for (let x = 10; x < T; x += 20) { g.beginPath(); g.moveTo(x, 120); g.lineTo(x + 10, 135); g.lineTo(x + 20, 120); g.stroke(); }
  }
  if (type === 'madhubani') {
    const fish = (x, y, dir) => {
      g.save(); g.translate(x, y); g.scale(dir, 1);
      for (const k of [1, 0.75]) { g.beginPath(); g.ellipse(0, 0, 34 * k, 15 * k, 0, 0, Math.PI * 2); g.stroke(); }
      g.beginPath(); g.moveTo(32, 0); g.lineTo(50, -14); g.lineTo(50, 14); g.closePath(); g.stroke();
      circle(-20, -3, 3, true);
      for (let i = -10; i < 22; i += 7) { g.beginPath(); g.moveTo(i, -8); g.lineTo(i + 4, 0); g.lineTo(i, 8); g.stroke(); }
      g.restore();
    };
    fish(50, 45, 1); fish(110, 120, -1);
  }
  if (type === 'kalamkari') {
    const paisley = (x, y, s, r) => {
      g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s);
      const p = 'M0 30C-22 30-30 10-24-6-18-22 2-30 14-22 26-14 22 4 10 4 2 4-2-4 4-10';
      g.stroke(new Path2D(p)); g.save(); g.scale(0.62, 0.62); g.translate(-4, 10); g.stroke(new Path2D(p)); g.restore();
      for (let a = 0; a < 6; a++) circle(Math.cos(a) * 36 - 4, Math.sin(a) * 36 + 4, 2, true);
      g.restore();
    };
    paisley(45, 45, 1, 0.3); paisley(118, 118, 1, -2.6);
  }
  if (type === 'blockprint') {
    const booti = (x, y) => { for (let a = 0; a < 6; a++) { g.save(); g.translate(x, y); g.rotate((a * Math.PI) / 3); g.beginPath(); g.ellipse(0, -11, 5, 10, 0, 0, Math.PI * 2); g.fill(); g.restore(); } g.save(); g.fillStyle = 'rgba(0,0,0,0)'; g.restore(); };
    booti(40, 40); booti(120, 120);
    circle(120, 40, 4, true); circle(40, 120, 4, true);
  }
  if (type === 'botanical') {
    const sprig = (x, y, r) => {
      g.save(); g.translate(x, y); g.rotate(r);
      g.beginPath(); g.moveTo(0, 30); g.quadraticCurveTo(4, 0, 0, -30); g.stroke();
      for (const [ly, side] of [[-18, 1], [-4, -1], [10, 1]]) { g.save(); g.translate(1, ly); g.rotate(side * 0.8); g.beginPath(); g.ellipse(side * 9, 0, 9, 4.5, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
      g.restore();
    };
    sprig(42, 48, 0.4); sprig(118, 118, -0.5);
  }
  tileCache.set(key, c);
  return c;
}
// Dense, hand-printed folk pattern: motifs packed edge to edge in 2–3 colours, unique per brand name.
const folkCache = new Map();
function folkTile(b) {
  const A = b.pattern?.color || b.accent, B = mix(A, '#000000', 0.3), C = isDark(paper(b)) ? mix(paper(b), '#ffffff', 0.75) : '#fbf3e0';
  const set = b.motifs?.length ? b.motifs : MOTIF_SETS.folk, seedStr = `${b.name}|${set.join()}`;
  const key = [A, C, seedStr].join('|'); if (folkCache.has(key)) return folkCache.get(key);
  const T = 640, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d');
  let seed = 0; for (const ch of seedStr) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const R = rng(seed), placed = [];
  const fits = (x, y, r) => placed.every((q) => { let dx = Math.abs(q.x - x), dy = Math.abs(q.y - y); dx = Math.min(dx, T - dx); dy = Math.min(dy, T - dy); return Math.hypot(dx, dy) > q.r + r + 5; });
  for (let i = 0; i < 2600 && placed.length < 140; i++) {
    const big = placed.length < 30, r = big ? 32 + R() * 24 : 10 + R() * 20, x = R() * T, y = R() * T;
    if (fits(x, y, r)) placed.push({ x, y, r, m: set[Math.floor(R() * set.length)], rot: (R() - 0.5) * 1.4, col: R() < 0.7 ? A : R() < 0.6 ? B : C });
  }
  for (let i = 0; i < 1800; i++) { const r = 3 + R() * 4, x = R() * T, y = R() * T; if (fits(x, y, r)) placed.push({ x, y, r, m: 'dot', rot: 0, col: R() < 0.5 ? A : C }); }
  for (const q of placed) {
    const p = new Path2D(MOTIFS[q.m] || MOTIFS.dot), k = (q.r * 2) / 24;
    for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
      if (q.x + ox + q.r < 0 || q.x + ox - q.r > T || q.y + oy + q.r < 0 || q.y + oy - q.r > T) continue;
      g.save(); g.translate(q.x + ox, q.y + oy); g.rotate(q.rot); g.scale(k, k); g.translate(-12, -12); g.fillStyle = q.col; g.fill(p, 'evenodd'); g.restore();
    }
  }
  folkCache.set(key, c); return c;
}
function paintPattern(g, x, y, w, h, b, s) {
  const p = b.pattern; if (!p || p.type === 'none') return;
  if (p.type === 'folk') {
    const pat = g.createPattern(folkTile(b), 'repeat'), k = (s / 660) * (p.scale || 1);
    pat.setTransform(new DOMMatrix().translate(x, y).scale(k, k));
    g.save(); g.globalAlpha = p.opacity ?? 1; g.fillStyle = pat; g.fillRect(x, y, w, h); g.restore(); return;
  }
  const col = p.color || (isDark(paper(b)) ? mix(paper(b), '#ffffff', 0.5) : mix(paper(b), b.accent, 0.8));
  const t = tile(p.type, col, p.image);
  const pat = g.createPattern(t, 'repeat');
  const k = (s / 700) * (p.scale || 1);
  pat.setTransform(new DOMMatrix().translate(x, y).scale(k, k));
  g.save(); g.globalAlpha = p.opacity ?? 0.18; g.fillStyle = pat;
  if (b.style === 'heritage') { g.fillRect(x, y, w, h * 0.2); g.fillRect(x, y + h * 0.8, w, h * 0.2); }
  else g.fillRect(x, y, w, h);
  g.restore();
}

// ---------- borders ----------
export const BORDERS = { none: 'None', double: 'Double rule', arch: 'Arch window', ticket: 'Ticket', stamp: 'Postage stamp', crop: 'Crop marks', nameband: 'Name band', checker: 'Checker', wavy: 'Wavy line', stitched: 'Hand-stitched', torn: 'Torn paper', jali: 'Jali lattice', deco: 'Art deco', botanical: 'Botanical', bauhaus: 'Bauhaus', cutcorner: 'Cut corner', sticker: 'Sticker', image: 'Your border' };
export const BORDER_ALIAS = { scallop: 'wavy', temple: 'jali', dots: 'stitched' }; // old saves still load
export const CORNER_OK = ['double', 'stitched', 'cutcorner'];
export const borderType = (t) => BORDER_ALIAS[t] || (BORDERS[t] ? t : 'none');
// 9-slice: corners keep their shape, edges stretch — so one border image fits any panel.
function nineSlice(g, img, x, y, w, h, t) {
  const sw = img.width / 3, sh = img.height / 3;
  const cols = [[0, x, t], [sw, x + t, w - 2 * t], [sw * 2, x + w - t, t]];
  const rows = [[0, y, t], [sh, y + t, h - 2 * t], [sh * 2, y + h - t, t]];
  for (const [sy, dy, dh] of rows) for (const [sx, dx, dw] of cols) {
    if (sx === sw && sy === sh) continue; // centre stays empty
    g.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
}
function rng(seed) { let v = seed >>> 0 || 7; return () => ((v = (v * 1664525 + 1013904223) >>> 0) / 4294967296); }
function borderColor(b) {
  const br = b.border || {}, pap = paper(b);
  if (br.color === 'ink') return ink(b);
  if (br.color === 'gold') return isDark(pap) ? '#dcb872' : '#a9843c';
  return readable(b.accent, pap, 2.2);
}
// every corner in its own local frame: +x and +y point into the panel
function eachCorner(g, X, Y, W, H, draw) {
  for (const [cx, cy, sx, sy] of [[X, Y, 1, 1], [X + W, Y, -1, 1], [X, Y + H, 1, -1], [X + W, Y + H, -1, -1]]) {
    g.save(); g.translate(cx, cy); g.scale(sx, sy); draw(); g.restore();
  }
}
function paintBorder(g, x, y, w, h, b, s) {
  const br = b.border || {}; const type = br.type === 'image' ? 'image' : borderType(br.type); if (type === 'none') return;
  const col = borderColor(b), pap = paper(b);
  const k = (br.size ?? 0.06) / 0.06; // thickness multiplier
  const ins = s * (br.inset ?? 0.045);
  const X = x + ins, Y = y + ins, W = w - ins * 2, H = h - ins * 2;
  const lw = (f) => Math.max(1, s * f * k);
  const R = rng(Math.round(w * 7 + h * 13));
  g.save(); g.strokeStyle = g.fillStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  if (br.corners && CORNER_OK.includes(type)) {
    const c = Math.min(W, H) * 0.24, p = ins;
    g.beginPath(); g.rect(X - p, Y - p, c + p, c + p); g.rect(X + W - c, Y - p, c + p, c + p); g.rect(X - p, Y + H - c, c + p, c + p); g.rect(X + W - c, Y + H - c, c + p, c + p); g.clip();
  }
  if (type === 'double') {
    g.lineWidth = lw(0.008); g.strokeRect(X, Y, W, H);
    const d = s * 0.02 * Math.sqrt(k); g.lineWidth = lw(0.0028); g.strokeRect(X + d, Y + d, W - 2 * d, H - 2 * d);
  } else if (type === 'arch') {
    const cx = x + w / 2, r = Math.min(W / 2, H * 0.42);
    const arch = (o) => { g.beginPath(); g.moveTo(cx - r + o, Y + H - o); g.lineTo(cx - r + o, Y + r); g.arc(cx, Y + r, r - o, Math.PI, 0); g.lineTo(cx + r - o, Y + H - o); g.closePath(); g.stroke(); };
    g.lineWidth = lw(0.007); arch(0); g.lineWidth = lw(0.0025); arch(s * 0.018 * Math.sqrt(k));
  } else if (type === 'ticket') {
    const rc = s * 0.05 * Math.sqrt(k), rn = s * 0.035 * Math.sqrt(k), P = Math.PI;
    g.lineWidth = lw(0.005); g.beginPath();
    g.moveTo(X + rc, Y); g.lineTo(X + W - rc, Y); g.arc(X + W, Y, rc, P, P / 2, true);
    g.lineTo(X + W, Y + H / 2 - rn); g.arc(X + W, Y + H / 2, rn, -P / 2, P / 2, true);
    g.lineTo(X + W, Y + H - rc); g.arc(X + W, Y + H, rc, -P / 2, P, true);
    g.lineTo(X + rc, Y + H); g.arc(X, Y + H, rc, 0, -P / 2, true);
    g.lineTo(X, Y + H / 2 + rn); g.arc(X, Y + H / 2, rn, P / 2, -P / 2, true);
    g.lineTo(X, Y + rc); g.arc(X, Y, rc, P / 2, 0, true); g.closePath(); g.stroke();
    const d = s * 0.022; g.lineWidth = lw(0.003); g.setLineDash([s * 0.012, s * 0.012]);
    g.beginPath(); g.moveTo(X + rc + d, Y + d); g.lineTo(X + W - rc - d, Y + d); g.moveTo(X + rc + d, Y + H - d); g.lineTo(X + W - rc - d, Y + H - d); g.stroke();
  } else if (type === 'stamp') {
    const t = s * 0.03 * k, rp = s * 0.011;
    g.beginPath(); g.rect(X, Y, W, H); g.rect(X + t, Y + t, W - 2 * t, H - 2 * t); g.fill('evenodd');
    g.fillStyle = pap;
    const edge = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.round(len / (rp * 2.8))); for (let i = 0; i <= n; i++) { g.beginPath(); g.arc(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, rp, 0, Math.PI * 2); g.fill(); } };
    edge(X, Y, X + W, Y); edge(X + W, Y, X + W, Y + H); edge(X, Y + H, X + W, Y + H); edge(X, Y, X, Y + H);
    g.strokeStyle = col; g.lineWidth = lw(0.0025); const d = t + s * 0.014; g.strokeRect(X + d, Y + d, W - 2 * d, H - 2 * d);
  } else if (type === 'crop') {
    const gp = s * 0.014, L = s * 0.08 * Math.sqrt(k); g.lineWidth = lw(0.0055);
    eachCorner(g, X, Y, W, H, () => { g.beginPath(); g.moveTo(gp, 0); g.lineTo(gp + L, 0); g.moveTo(0, gp); g.lineTo(0, gp + L); g.stroke(); });
    const r = s * 0.012; g.lineWidth = lw(0.0025); g.beginPath(); g.arc(x + w / 2, Y, r, 0, Math.PI * 2); g.moveTo(x + w / 2 - r * 1.8, Y); g.lineTo(x + w / 2 + r * 1.8, Y); g.moveTo(x + w / 2, Y - r * 1.8); g.lineTo(x + w / 2, Y + r * 1.8); g.stroke();
  } else if (type === 'nameband') {
    const bh = s * 0.06 * Math.sqrt(k), word = `${(b.name || 'Brand').toUpperCase()}   •   `;
    for (const [yy, off] of [[y + ins * 0.5, 0], [y + h - ins * 0.5 - bh, 0.5]]) {
      g.fillStyle = col; g.fillRect(x, yy, w, bh);
      g.fillStyle = autoInk(col) === '#1c1a17' ? mix(col, '#000', 0.75) : pap; g.font = fontCss(b.fonts?.body || 'Inter', 700, bh * 0.5); g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = `${bh * 0.1}px`;
      const ww = g.measureText(word).width; for (let xx = x - ww * off; xx < x + w; xx += ww) g.fillText(word, xx, yy + bh / 2);
    }
  } else if (type === 'checker') {
    const bh = s * 0.05 * Math.sqrt(k), q = bh / 2;
    for (const yy of [y + ins * 0.5, y + h - ins * 0.5 - bh]) for (let r = 0; r < 2; r++) for (let i = 0; x + i * q < x + w; i++) if ((i + r) % 2 === 0) g.fillRect(x + i * q, yy + r * q, q + 0.5, q + 0.5);
  } else if (type === 'wavy') {
    const a = s * 0.009 * Math.sqrt(k), wl = s * 0.07; g.lineWidth = lw(0.005); g.beginPath();
    const edge = (x0, y0, x1, y1, first) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / wl)), nx = -(y1 - y0) / len, ny = (x1 - x0) / len, steps = n * 16;
      for (let i = 0; i <= steps; i++) { const t = i / steps, o = a * Math.sin(Math.PI * 2 * n * t); const px = x0 + (x1 - x0) * t + nx * o, py = y0 + (y1 - y0) * t + ny * o; first && i === 0 ? g.moveTo(px, py) : g.lineTo(px, py); } };
    edge(X, Y, X + W, Y, true); edge(X + W, Y, X + W, Y + H); edge(X + W, Y + H, X, Y + H); edge(X, Y + H, X, Y); g.closePath(); g.stroke();
  } else if (type === 'stitched') {
    g.lineWidth = lw(0.0055);
    const edge = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0); let d = 0; g.beginPath();
      while (d < len) { const dl = s * 0.017 * (0.8 + R() * 0.4), gap = s * 0.011 * (0.8 + R() * 0.4); const a0 = d / len, a1 = Math.min(len, d + dl) / len; g.moveTo(x0 + (x1 - x0) * a0, y0 + (y1 - y0) * a0 + (R() - 0.5) * s * 0.002); g.lineTo(x0 + (x1 - x0) * a1, y0 + (y1 - y0) * a1 + (R() - 0.5) * s * 0.002); d += dl + gap; }
      g.stroke(); };
    edge(X, Y, X + W, Y); edge(X + W, Y, X + W, Y + H); edge(X + W, Y + H, X, Y + H); edge(X, Y + H, X, Y);
  } else if (type === 'torn') {
    const th = s * 0.05 * Math.sqrt(k), st = s * 0.012;
    for (const top of [true, false]) {
      g.beginPath(); const e = top ? y : y + h; g.moveTo(x, e);
      for (let xx = x; xx <= x + w + st; xx += st) { const d = th * (0.65 + R() * 0.55); g.lineTo(xx, top ? e + d : e - d); }
      g.lineTo(x + w, e); g.closePath(); g.fill();
    }
  } else if (type === 'jali') {
    const bh = s * 0.06 * Math.sqrt(k), r = bh * 0.34;
    for (const yy of [y + ins * 0.5, y + h - ins * 0.5 - bh]) {
      g.lineWidth = lw(0.004); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.moveTo(x, yy + bh); g.lineTo(x + w, yy + bh); g.stroke();
      g.lineWidth = lw(0.0025); const my = yy + bh / 2, step = r * 1.45, n = Math.ceil(w / step) + 1, x0 = x + w / 2 - (Math.floor(n / 2)) * step;
      g.beginPath(); for (let i = 0; i < n; i++) { g.moveTo(x0 + i * step + r, my); g.arc(x0 + i * step, my, r, 0, Math.PI * 2); } g.stroke();
      g.beginPath(); for (let i = 0; i < n; i++) { const cx = x0 + (i + 0.5) * step, d = r * 0.22; g.moveTo(cx, my - d); g.lineTo(cx + d, my); g.lineTo(cx, my + d); g.lineTo(cx - d, my); g.closePath(); } g.fill();
    }
  } else if (type === 'deco') {
    g.lineWidth = lw(0.0025); const d0 = s * 0.03; g.strokeRect(X + d0, Y + d0, W - 2 * d0, H - 2 * d0);
    eachCorner(g, X, Y, W, H, () => {
      g.lineWidth = lw(0.005);
      for (let j = 0; j < 3; j++) { const d = j * s * 0.013, L = s * 0.13 - j * s * 0.03; g.beginPath(); g.moveTo(d, L); g.lineTo(d, d); g.lineTo(L, d); g.stroke(); }
      g.lineWidth = lw(0.0025); for (let j = 1; j <= 3; j++) { g.beginPath(); g.arc(0, 0, s * (0.045 + j * 0.016), Math.PI * 0.12, Math.PI * 0.38); g.stroke(); }
      const q = s * 0.052, dd = s * 0.011; g.beginPath(); g.moveTo(q, q - dd); g.lineTo(q + dd, q); g.lineTo(q, q + dd); g.lineTo(q - dd, q); g.closePath(); g.fill();
    });
  } else if (type === 'botanical') {
    const L = s * 0.2 * Math.sqrt(k); g.lineWidth = lw(0.0055);
    eachCorner(g, X, Y, W, H, () => {
      const p0 = [s * 0.004, L], c = [s * 0.012, s * 0.012], p1 = [L, s * 0.004];
      g.beginPath(); g.moveTo(...p0); g.quadraticCurveTo(...c, ...p1); g.stroke();
      const at = (t) => [(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]];
      const tan = (t) => Math.atan2(2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]), 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]));
      [0.18, 0.36, 0.64, 0.82].forEach((t, i) => {
        const [px, py] = at(t), ang = tan(t) + (i % 2 ? 0.75 : -0.75) * (t < 0.5 ? -1 : 1), len = s * 0.045;
        g.save(); g.translate(px, py); g.rotate(ang + (t < 0.5 ? Math.PI : 0));
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len / 2, len * 0.38, len, 0); g.quadraticCurveTo(len / 2, -len * 0.38, 0, 0); g.stroke();
        g.lineWidth = lw(0.002); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.8, 0); g.stroke(); g.restore();
      });
      g.beginPath(); g.arc(s * 0.05, s * 0.05, s * 0.007, 0, Math.PI * 2); g.fill();
    });
  } else if (type === 'bauhaus') {
    const bh = s * 0.085 * Math.sqrt(k), yy = y + h - ins * 0.5 - bh, cols = [col, ink(b), mix(col, pap, 0.45)];
    g.lineWidth = lw(0.004); g.beginPath(); g.moveTo(x, y + ins * 0.5 + bh * 0.3); g.lineTo(x + w, y + ins * 0.5 + bh * 0.3); g.stroke();
    for (let i = 0, xx = x; xx < x + w; i++, xx += bh) {
      g.fillStyle = cols[i % 3]; g.beginPath();
      const m = i % 4;
      if (m === 0) { g.moveTo(xx, yy + bh); g.arc(xx, yy + bh, bh, -Math.PI / 2, 0); g.closePath(); }
      else if (m === 1) { g.arc(xx + bh / 2, yy + bh, bh / 2, Math.PI, 0); g.closePath(); }
      else if (m === 2) { g.rect(xx + bh * 0.12, yy + bh * 0.12, bh * 0.76, bh * 0.88); }
      else { g.arc(xx + bh / 2, yy + bh / 2, bh * 0.4, 0, Math.PI * 2); }
      g.fill();
    }
  } else if (type === 'cutcorner') {
    const cham = (o, c) => { g.beginPath(); g.moveTo(X + o + c, Y + o); g.lineTo(X + W - o - c, Y + o); g.lineTo(X + W - o, Y + o + c); g.lineTo(X + W - o, Y + H - o - c); g.lineTo(X + W - o - c, Y + H - o); g.lineTo(X + o + c, Y + H - o); g.lineTo(X + o, Y + H - o - c); g.lineTo(X + o, Y + o + c); g.closePath(); g.stroke(); };
    const c = s * 0.06, d = s * 0.016 * Math.sqrt(k);
    g.lineWidth = lw(0.007); cham(0, c); g.lineWidth = lw(0.0025); cham(d, c - d * 0.4);
  } else if (type === 'sticker') {
    const lwv = lw(0.022); g.lineWidth = lwv; g.beginPath(); g.roundRect(X + lwv / 2, Y + lwv / 2, W - lwv, H - lwv, s * 0.09); g.stroke();
  } else if (type === 'image' && br.image) {
    nineSlice(g, br.image, x + ins * 0.5, y + ins * 0.5, w - ins, h - ins, s * (br.size || 0.06));
  }
  g.restore();
}
// small live preview of a border in the current colours (sidebar tiles)
export function borderTile(b, type, W = 64, H = 84) {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d');
  g.fillStyle = paper(b); g.fillRect(0, 0, W * 2, H * 2);
  paintBorder(g, 0, 0, W * 2, H * 2, { ...b, border: { ...b.border, type, image: b.border?.image } }, W * 2);
  return c;
}

// ---------- centre designs: a shape behind the logo that changes the whole feel ----------
export const CENTRES = { none: 'None', spotlight: 'Spotlight', frame: 'Label panel', arch: 'Arch', seal: 'Seal', sunburst: 'Sunburst', band: 'Band', sash: 'Diagonal', block: 'Colour block', split: 'Split', bigtype: 'Big type', halftone: 'Halftone' };
const LOGO_Y = { folk: 0.42, matchbox: 0.5, classic: 0.44, bold: 0.36, poster: 0.36, label: 0.42, monogram: 0.39, editorial: 0.3, minimal: 0.5, heritage: 0.46 };
function paintCentre(g, x, y, w, h, b, s) {
  const t = b.centre || 'none'; if (t === 'none') return;
  const pap = paper(b), dark = isDark(pap);
  const tint = dark ? mix(pap, '#ffffff', 0.12) : mix(pap, b.accent, 0.17);
  const lineC = readable(b.accent, pap, 2.2), wk = b._wrapK || 1;
  const cx = x + w / 2, cy = y + h * (LOGO_Y[b.style] ?? 0.44) + (b.logoY ?? 0) * h;
  g.save(); g.fillStyle = tint; g.strokeStyle = lineC; g.lineWidth = Math.max(1, s * 0.004);
  if (t === 'spotlight') { g.beginPath(); g.arc(cx, cy, s * 0.37, 0, Math.PI * 2); g.fill(); }
  else if (t === 'frame') {
    const fw = Math.min(w * 0.74 * wk, s * 0.9), fh = h * 0.56;
    g.fillStyle = dark ? mix(pap, '#ffffff', 0.1) : mix(pap, '#ffffff', 0.6);
    g.beginPath(); g.roundRect(cx - fw / 2, cy - fh * 0.42, fw, fh, s * 0.05); g.fill(); g.stroke();
  } else if (t === 'arch') {
    const aw = Math.min(w * 0.66 * wk, s * 0.72), r = aw / 2, top = y + h * 0.1, bot = y + h * 0.92;
    const path = (o) => { g.beginPath(); g.moveTo(cx - r + o, bot - o); g.lineTo(cx - r + o, top + r); g.arc(cx, top + r, r - o, Math.PI, 0); g.lineTo(cx + r - o, bot - o); g.closePath(); };
    path(0); g.fill(); path(s * 0.018); g.stroke();
  } else if (t === 'seal') {
    const R = s * 0.37, n = 30; g.beginPath();
    for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? R * 0.95 : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.fill(); g.setLineDash([s * 0.012, s * 0.01]); g.beginPath(); g.arc(cx, cy, R * 0.86, 0, Math.PI * 2); g.stroke();
  } else if (t === 'sunburst') {
    const n = 32, R = Math.hypot(w, h);
    for (let i = 0; i < n; i += 2) { const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a1); g.closePath(); g.fill(); }
  } else if (t === 'band') {
    const bh = s * 0.26; g.fillRect(x, cy - bh / 2, w, bh);
    g.fillStyle = lineC; g.fillRect(x, cy - bh / 2 - s * 0.012, w, s * 0.004); g.fillRect(x, cy + bh / 2 + s * 0.008, w, s * 0.004);
  } else if (t === 'sash') { g.translate(cx, cy); g.rotate(-0.35); g.fillRect(-w * 1.5, -s * 0.16, w * 3, s * 0.32); }
  else if (t === 'block') { const top = y + h * 0.66; g.fillRect(x, top, w, h - (top - y)); g.fillStyle = lineC; g.fillRect(x, top, w, s * 0.006); }
  else if (t === 'split') { g.fillRect(x, y, w / 2, h); }
  else if (t === 'bigtype') {
    const word = (b.name || 'Brand').split(/\s+/)[0].toUpperCase();
    g.font = fontCss(b.fonts?.display || 'Inter', 700, h * 0.42); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, cx, cy);
  } else if (t === 'halftone') {
    const st = s * 0.034, R = s * 0.62; g.fillStyle = dark ? mix(pap, '#ffffff', 0.2) : mix(pap, b.accent, 0.3);
    for (let yy = y; yy < y + h; yy += st) for (let xx = x; xx < x + w; xx += st) { const d = Math.hypot(xx - cx, yy - cy), k = 1 - d / R; if (k > 0) { g.beginPath(); g.arc(xx, yy, st * 0.42 * k, 0, Math.PI * 2); g.fill(); } }
  }
  g.restore();
}
export function centreTile(b, type, W = 64, H = 84) {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d');
  const bb = { ...b, centre: type, logoY: 0 }; const S = Math.min(W, H) * 2;
  g.fillStyle = paper(bb); g.fillRect(0, 0, W * 2, H * 2);
  paintCentre(g, 0, 0, W * 2, H * 2, bb, S);
  g.fillStyle = ink(bb); g.beginPath(); g.arc(W, H * 2 * (LOGO_Y[bb.style] ?? 0.44), S * 0.12, 0, Math.PI * 2); g.fill();
  return c;
}

// ---------- label layout ----------
function grain(g, w, h, amt = 6) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}
export const paper = (b) => (b.style === 'minimal' ? mix(b.pack, '#ffffff', 0.9) : b.pack);
export const ink = (b) => (b.style === 'minimal' ? readable(b.pack, paper(b), 4.5) : b.ink || autoInk(paper(b)));
const accentOn = (b) => readable(b.accent, paper(b), 2.2);

function drawLogo(g, b, cx, cy, size, bg) {
  const logo = (bg && b.logoOn?.(bg)) || b.logo; if (!logo) return;
  g = g.__raw || g;
  let id = null, e = null;
  if (CUR) { id = nextId('logo'); e = edit(id); if (e?.hide) { rec({ id, kind: 'logo', label: 'Logo', hidden: true }); return; } if (e?.scale) size *= e.scale; }
  if (e?.dx || e?.dy) { g.save(); shifted(g, e); drawLogoAt(g, b, logo, cx, cy, size, id); g.restore(); } else drawLogoAt(g, b, logo, cx, cy, size, id);
}
function drawLogoAt(g, b, logo, cx, cy, size, id) {
  size *= b.logoScale ?? 1;
  if (b.logoPlate) {
    const plate = isDark(paper(b)) ? '#fbf6ee' : '#1c1a17';
    g.save(); g.fillStyle = plate; g.beginPath(); g.arc(cx, cy, size * 0.54, 0, Math.PI * 2); g.fill();
    g.strokeStyle = b.accent; g.lineWidth = size * 0.012; g.beginPath(); g.arc(cx, cy, size * 0.5, 0, Math.PI * 2); g.stroke(); g.restore();
    size *= 0.86;
  }
  const k = size / Math.max(logo.width, logo.height);
  g.drawImage(logo, cx - (logo.width * k) / 2, cy - (logo.height * k) / 2, logo.width * k, logo.height * k);
  if (id) { const p = new Path2D(); p.rect(cx - (logo.width * k) / 2, cy - (logo.height * k) / 2, logo.width * k, logo.height * k); rec({ id, kind: 'logo', label: 'Logo', path: p, m: g.getTransform(), op: 'fill' }); }
}

// ---------- folk & matchbox helpers ----------
function scallopPath(cx, cy, rx, ry, n = 26) {
  const p = new Path2D();
  for (let i = 0; i <= 240; i++) { const t = (i / 240) * Math.PI * 2, r = 0.955 + 0.045 * Math.abs(Math.sin((n * t) / 2)); const X = cx + Math.cos(t) * rx * r, Y = cy + Math.sin(t) * ry * r; i ? p.lineTo(X, Y) : p.moveTo(X, Y); }
  p.closePath(); return p;
}
const onCol = (c) => (autoInk(c) === '#1c1a17' ? '#1c1a17' : '#fbf7ef');
// characters set along an arc (centre of the circle at cx, cy + R; text sits on radius R)
function arcText(g, str, cx, cy, R, size, color, font, weight = 700, spacing = 0.08, maxAng = 2.4) {
  g.save(); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  let sz = size; const set = () => { g.font = fontCss(font, weight, sz); };
  set(); const widths = () => [...str].map((ch) => g.measureText(ch).width + sz * spacing);
  let ws = widths(), tot = ws.reduce((a, c) => a + c, 0);
  while (tot / R > maxAng && sz > size * 0.4) { sz *= 0.92; set(); ws = widths(); tot = ws.reduce((a, c) => a + c, 0); }
  let acc = -tot / 2;
  [...str].forEach((ch, i) => { const th = (acc + ws[i] / 2) / R; acc += ws[i]; g.save(); g.translate(cx + R * Math.sin(th), cy + R - R * Math.cos(th)); g.rotate(th); g.fillText(ch, 0, 0); g.restore(); });
  g.restore();
}
// a curved ribbon banner with folded tails, carrying a line of text (editable like any text)
function ribbon(g, cx, cy, width, bh, bend, fill, str, font) {
  const r = g.__raw || g;
  let id = null, e = null;
  if (CUR) { id = nextId(`text-${CUR.style}`); e = edit(id); if (e?.hide) { rec({ id, kind: 'text', label: str, hidden: true }); return; } if (e?.text != null) str = e.text; }
  const col = e?.color || fill, txt = onCol(col), dark = mix(col, '#000000', 0.32);
  const R = (width / 2) ** 2 / (2 * bend) + bend / 2, a = Math.asin(Math.min(0.99, width / 2 / R)), oy = cy + R;
  const P = (th, rr) => [cx + rr * Math.sin(th), oy - rr * Math.cos(th)];
  r.save(); shifted(r, e);
  for (const sd of [-1, 1]) { // tails
    const [ex, ey] = P(sd * a, R); r.save(); r.translate(ex, ey + bh * 0.38); r.rotate(sd * a); r.scale(sd, 1);
    r.fillStyle = dark; r.beginPath(); r.moveTo(-bh * 0.35, -bh / 2); r.lineTo(bh * 1.15, -bh / 2); r.lineTo(bh * 0.8, 0); r.lineTo(bh * 1.15, bh / 2); r.lineTo(-bh * 0.35, bh / 2); r.closePath(); r.fill();
    r.restore();
  }
  const band = new Path2D(); band.arc(cx, oy, R + bh / 2, -Math.PI / 2 - a, -Math.PI / 2 + a); band.arc(cx, oy, R - bh / 2, -Math.PI / 2 + a, -Math.PI / 2 - a, true); band.closePath();
  r.fillStyle = col; r.fill(band);
  r.strokeStyle = mix(col, '#000000', 0.2); r.lineWidth = Math.max(1, bh * 0.04);
  const inner = new Path2D(); inner.arc(cx, oy, R + bh * 0.36, -Math.PI / 2 - a * 0.97, -Math.PI / 2 + a * 0.97); inner.moveTo(...P(-a * 0.97, R - bh * 0.36)); inner.arc(cx, oy, R - bh * 0.36, -Math.PI / 2 - a * 0.97, -Math.PI / 2 + a * 0.97); r.stroke(inner);
  if (str) arcText(r, str, cx, cy, R, bh * 0.5 * (e?.scale || 1), e?.textColor || txt, font, 700, 0.1, a * 1.8);
  if (id) rec({ id, kind: 'text', label: str, text: str, path: band, m: r.getTransform(), op: 'fill' });
  r.restore();
}
function paintPanel(g0, x, y, w, h, role, b) {
  const prevCur = CUR; CUR = { role, b, n: {}, w, h, style: b.style };
  const s = Math.min(w, h), ts = b.textScale ?? 1;
  const disp = b.fonts?.display || 'Instrument Serif', body = b.fonts?.body || 'Inter';
  g0.save(); g0.beginPath(); g0.rect(x, y, w, h); g0.clip();
  g0.fillStyle = paper(b); g0.fillRect(x, y, w, h);
  { const pid = `${role}:pattern:0`, hid = b.els?.[pid]?.hide; if (b.pattern?.type && b.pattern.type !== 'none') rec({ id: pid, kind: 'pattern', label: 'Background pattern', hidden: !!hid, noHit: true }); if (!hid) paintPattern(g0, x, y, w, h, b, s); }
  if (role === 'front') paintCentre(track(g0, `centre-${b.centre || 'none'}`, ['sunburst', 'halftone'].includes(b.centre)), x, y, w, h, b, s);
  const g = track(g0, `deco-${b.style}`);
  const wk = b._wrapK || 1; // on round packs only ~2/3 of the front is visible, so text stays inside that
  const cx = x + w / 2, cy = y + h / 2, fg = ink(b), ac = accentOn(b);
  const ly = (b.logoY ?? 0) * h;
  const side = (str, size, col, opts) => { g.save(); g.translate(cx, cy); g.rotate(-Math.PI / 2); text(g, str, 0, 0, size, col, { maxW: h * 0.85, ...opts }); g.restore(); };

  const st = b.style === 'bold' ? 'poster' : b.style; // the old diagonal "bold" layout is retired
  const backRole = () => { // shared, calm back panel for the newer layouts
    drawLogo(g, b, cx, y + h * 0.28, s * 0.34);
    text(g, b.tagline, cx, y + h * 0.5, s * 0.055 * ts, ac, { font: disp, weight: 400, maxW: w * 0.8 * wk });
    text(g, b.detail, cx, y + h * 0.62, s * 0.036 * ts, fg, { font: body, weight: 500, maxW: w * 0.8 * wk });
  };
  if (role === 'band') { // long thin edges (drawer box sides): the name, big and chunky
    const nm = String(b.name || '').toUpperCase();
    text(g, nm, cx, cy + h * 0.04, Math.min(h * 0.62, (w * 1.45) / Math.max(4, nm.length)), ac, { font: disp, weight: 800, spacing: s * 0.02, maxW: w * 0.9 });
  } else if (st === 'poster') {
    // clean split: logo on the pack colour, a solid colour block below with the words
    const top = y + h * 0.64, blk = b.accent, on = autoInk(blk) === '#1c1a17' ? '#1c1a17' : '#fbf7ef';
    g.fillStyle = blk; g.fillRect(x, top, w, y + h - top);
    g.fillStyle = mix(blk, '#000', 0.18); g.fillRect(x, top, w, s * 0.012);
    if (role === 'front') {
      drawLogo(g, b, cx, y + h * 0.36 + ly, s * 0.64);
      text(g, b.tagline.toUpperCase(), cx, top + (y + h - top) * 0.4, s * 0.05 * ts, on, { font: body, weight: 700, spacing: s * 0.006, maxW: w * 0.84 * wk });
      text(g, b.detail, cx, top + (y + h - top) * 0.7, s * 0.036 * ts, on, { font: body, weight: 500, maxW: w * 0.84 * wk });
    } else if (role === 'back') { drawLogo(g, b, cx, y + h * 0.3, s * 0.34); text(g, b.tagline, cx, y + h * 0.5, s * 0.05 * ts, fg, { font: disp, maxW: w * 0.8 * wk }); text(g, b.detail, cx, top + (y + h - top) * 0.5, s * 0.038 * ts, on, { font: body, weight: 500, maxW: w * 0.84 * wk }); }
    else if (role === 'side') side(b.name.toUpperCase(), Math.min(w * 0.36, h * 0.09) * ts, ac, { font: disp, weight: 700, spacing: 4 });
    else drawLogo(g, b, cx, cy, s * 0.62);
  } else if (st === 'folk') {
    // maximalist folk poster: dense motif pattern, a scalloped cartouche, a curved ribbon banner
    const lab = '#fbf3e0', labInk = readable(b.accent, lab, 3);
    if (role === 'front') {
      const cw = Math.min(w * 0.72 * wk, s * 0.86), ch = Math.min(h * 0.5, cw * 0.86), ccy = y + h * 0.42 + ly;
      g.fillStyle = b.accent; g.fill(scallopPath(cx, ccy, cw / 2 + s * 0.022, ch / 2 + s * 0.022));
      g.fillStyle = lab; g.fill(scallopPath(cx, ccy, cw / 2, ch / 2));
      g.strokeStyle = b.accent; g.lineWidth = Math.max(1, s * 0.005); g.beginPath(); g.ellipse(cx, ccy, cw / 2 - s * 0.04, ch / 2 - s * 0.04, 0, 0, Math.PI * 2); g.stroke();
      drawLogo(g, b, cx, ccy - ch * 0.07, Math.min(cw, ch) * 0.6, lab);
      ribbon(g, cx, ccy + ch * 0.4, Math.min(w * 0.9 * wk, cw * 1.3), s * 0.11, s * 0.045, b.accent, String(b.tagline || '').toUpperCase(), body);
      if (b.detail) {
        g.save(); g.font = fontCss(body, 700, s * 0.03 * ts); const tw = Math.min(w * 0.8 * wk, g.measureText(b.detail.toUpperCase()).width + s * 0.12); g.restore();
        g.fillStyle = lab; g.beginPath(); g.roundRect(cx - tw / 2, y + h * 0.885, tw, s * 0.065, s * 0.033); g.fill();
        text(g, b.detail.toUpperCase(), cx, y + h * 0.885 + s * 0.0335, s * 0.03 * ts, labInk, { font: body, weight: 700, spacing: s * 0.004, maxW: tw - s * 0.06 });
      }
    } else if (role === 'back') {
      const cw = Math.min(w * 0.76 * wk, s * 0.9), ch = Math.min(h * 0.6, cw * 0.9), ccy = y + h * 0.48;
      g.fillStyle = b.accent; g.fill(scallopPath(cx, ccy, cw / 2 + s * 0.02, ch / 2 + s * 0.02));
      g.fillStyle = lab; g.fill(scallopPath(cx, ccy, cw / 2, ch / 2));
      drawLogo(g, b, cx, ccy - ch * 0.22, Math.min(cw, ch) * 0.3, lab);
      text(g, b.tagline, cx, ccy + ch * 0.04, s * 0.05 * ts, labInk, { font: disp, maxW: cw * 0.74 });
      text(g, b.detail, cx, ccy + ch * 0.18, s * 0.034 * ts, '#1c1a17', { font: body, weight: 500, maxW: cw * 0.74 });
    } else if (role === 'side') {
      g.fillStyle = b.accent; g.fillRect(x, y, w, h);
      side(String(b.name || '').toUpperCase(), Math.min(w * 0.42, h * 0.11) * ts, onCol(b.accent) === '#1c1a17' ? mix(b.accent, '#000000', 0.55) : lab, { font: disp, weight: 800, spacing: 3 });
    } else { g.fillStyle = lab; g.fill(scallopPath(cx, cy, s * 0.36, s * 0.36)); drawLogo(g, b, cx, cy, s * 0.5, lab); }
  } else if (st === 'matchbox') {
    // vintage matchbox label: double frame, tiny text running round the edge, a sunburst emblem and a banner
    const col = b.accent, onA = onCol(col), fg2 = readable(col, paper(b), 2.6);
    const frame = () => {
      const i1 = s * 0.032, i2 = s * 0.088;
      g.strokeStyle = fg2; g.lineWidth = s * 0.016; g.strokeRect(x + i1, y + i1, w - 2 * i1, h - 2 * i1);
      g.lineWidth = Math.max(1, s * 0.004); g.strokeRect(x + i2, y + i2, w - 2 * i2, h - 2 * i2);
      const mid = (i1 + i2) / 2 + s * 0.002, unit = ` ${String(b.name || '').toUpperCase()} • ${String(b.tagline || '').toUpperCase()} •`, ts2 = s * 0.022;
      const rep2 = (len) => unit.repeat(Math.max(1, Math.ceil(len / (unit.length * ts2 * 0.62)))).trim();
      for (const [ex, ey, len, rot] of [[cx, y + mid, w - 2 * i2, 0], [cx, y + h - mid, w - 2 * i2, 0], [x + mid, cy, h - 2 * i2, -Math.PI / 2], [x + w - mid, cy, h - 2 * i2, Math.PI / 2]]) {
        g.save(); g.translate(ex, ey); g.rotate(rot); text(g, rep2(len), 0, 0, ts2, fg2, { font: body, weight: 700, spacing: s * 0.003, maxW: len * 0.96 }); g.restore();
      }
      for (const [qx, qy] of [[x + i1 + (i2 - i1) / 2, y + i1 + (i2 - i1) / 2], [x + w - i1 - (i2 - i1) / 2, y + i1 + (i2 - i1) / 2], [x + i1 + (i2 - i1) / 2, y + h - i1 - (i2 - i1) / 2], [x + w - i1 - (i2 - i1) / 2, y + h - i1 - (i2 - i1) / 2]]) {
        const k2 = (i2 - i1) * 0.9 / 24; g.save(); g.translate(qx, qy); g.scale(k2, k2); g.translate(-12, -12); g.fillStyle = fg2; g.fill(new Path2D(MOTIFS.star)); g.restore();
      }
    };
    if (role === 'front') {
      frame();
      const bandY = y + h * 0.13, bandH = h * 0.085;
      g.fillStyle = col; g.fillRect(x + s * 0.1, bandY, w - s * 0.2, bandH);
      text(g, (b.detail || 'Made with care').toUpperCase(), cx, bandY + bandH / 2, Math.min(bandH * 0.5, s * 0.04) * ts, onA, { font: body, weight: 800, spacing: s * 0.008, maxW: w - s * 0.3 });
      const Rm = Math.min(w * 0.34 * wk, h * 0.27), ecy = y + h * 0.5 + ly;
      g.save(); g.beginPath(); g.arc(cx, ecy, Rm, 0, Math.PI * 2); g.clip();
      g.fillStyle = mix(col, paper(b), 0.55); g.fillRect(cx - Rm, ecy - Rm, Rm * 2, Rm * 2);
      g.fillStyle = mix(col, paper(b), 0.25);
      for (let i = 0; i < 28; i += 2) { const a0 = (i / 28) * Math.PI * 2, a1 = ((i + 1) / 28) * Math.PI * 2; g.beginPath(); g.moveTo(cx, ecy); g.arc(cx, ecy, Rm, a0, a1); g.closePath(); g.fill(); }
      g.restore();
      g.strokeStyle = fg2; g.lineWidth = s * 0.008; g.beginPath(); g.arc(cx, ecy, Rm, 0, Math.PI * 2); g.stroke();
      const disc = paper(b); g.fillStyle = disc; g.beginPath(); g.arc(cx, ecy, Rm * 0.66, 0, Math.PI * 2); g.fill();
      g.lineWidth = Math.max(1, s * 0.004); g.beginPath(); g.arc(cx, ecy, Rm * 0.62, 0, Math.PI * 2); g.stroke();
      drawLogo(g, b, cx, ecy, Rm * 1.05, disc);
      ribbon(g, cx, ecy + Rm * 0.82, Math.min(w * 0.88 * wk, Rm * 2.7), s * 0.1, s * 0.035, col, String(b.tagline || '').toUpperCase(), body);
      // checker strip
      const sq = s * 0.022, cy2 = y + h - s * 0.088 - sq * 2.6, n = Math.floor((w - s * 0.24) / sq), x0 = cx - (n * sq) / 2;
      g.fillStyle = fg2; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) g.fillRect(x0 + i * sq, cy2 + j * sq, sq, sq);
    } else if (role === 'back') {
      frame();
      drawLogo(g, b, cx, y + h * 0.32, s * 0.36);
      ribbon(g, cx, y + h * 0.52, Math.min(w * 0.8 * wk, s * 0.8), s * 0.09, s * 0.03, col, String(b.tagline || '').toUpperCase(), body);
      text(g, b.detail, cx, y + h * 0.68, s * 0.036 * ts, fg, { font: body, weight: 600, maxW: w * 0.7 * wk });
    } else if (role === 'side') {
      g.fillStyle = col; g.fillRect(x, y, w, h);
      side(String(b.name || '').toUpperCase(), Math.min(w * 0.42, h * 0.1) * ts, onA, { font: disp, weight: 800, spacing: 4 });
    } else drawLogo(g, b, cx, cy, s * 0.6);
  } else if (st === 'label') {
    // a classic jar-style oval label sitting on the pack colour
    const lw = Math.min(w * 0.78 * wk, s * 0.92), lh = Math.min(h * 0.62, lw * 0.82), lcy = y + h * 0.46;
    const lab = isDark(paper(b)) ? '#fbf6ec' : mix(paper(b), '#ffffff', 0.75);
    g.fillStyle = lab; g.beginPath(); g.ellipse(cx, lcy, lw / 2, lh / 2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = b.accent; g.lineWidth = s * 0.008; g.beginPath(); g.ellipse(cx, lcy, lw / 2 - s * 0.02, lh / 2 - s * 0.02, 0, 0, Math.PI * 2); g.stroke();
    g.lineWidth = s * 0.003; g.beginPath(); g.ellipse(cx, lcy, lw / 2 - s * 0.034, lh / 2 - s * 0.034, 0, 0, Math.PI * 2); g.stroke();
    const lf = autoInk(lab) === '#1c1a17' ? readable(b.accent, lab, 3) : '#1c1a17';
    if (role === 'front') {
      drawLogo(g, b, cx, lcy - lh * 0.06 + ly, Math.min(lw, lh) * 0.66, lab);
      text(g, b.tagline, cx, lcy + lh * 0.3, s * 0.038 * ts, lf, { font: disp, italic: true, maxW: lw * 0.7 });
      text(g, b.detail.toUpperCase(), cx, y + h * 0.88, s * 0.032 * ts, fg, { font: body, weight: 600, spacing: s * 0.006, maxW: w * 0.84 * wk });
    } else if (role === 'back') { text(g, b.tagline, cx, lcy - lh * 0.08, s * 0.05 * ts, lf, { font: disp, maxW: lw * 0.72 }); text(g, b.detail, cx, lcy + lh * 0.12, s * 0.036 * ts, lf, { font: body, weight: 500, maxW: lw * 0.72 }); }
    else if (role === 'side') side(b.name, Math.min(w * 0.34, h * 0.09) * ts, ac, { font: disp });
    else drawLogo(g, b, cx, cy, s * 0.6);
  } else if (st === 'monogram') {
    // their own logo, tiny and repeated: a signature pattern no other brand has
    const mid = `${role}:monopattern:0`, mhid = b.els?.[mid]?.hide;
    if (b.logo) rec({ id: mid, kind: 'pattern', label: 'Logo pattern', hidden: !!mhid, noHit: true });
    if (b.logo && !mhid) {
      const t = s * 0.13, lg = b.logo, k = t / Math.max(lg.width, lg.height), g = g0;
      g.save(); g.globalAlpha = isDark(paper(b)) ? 0.16 : 0.13; g.translate(cx, cy); g.rotate(-0.2);
      const R = Math.hypot(w, h);
      for (let yy = -R, r = 0; yy < R; yy += t * 1.25, r++) for (let xx = -R + (r % 2) * t * 0.7; xx < R; xx += t * 1.4) g.drawImage(lg, xx, yy, lg.width * k, lg.height * k);
      g.restore();
    }
    if (role === 'front') {
      const pw = Math.min(w * 0.66 * wk, s * 0.84), ph = h * 0.5;
      g.fillStyle = paper(b); g.beginPath(); g.roundRect(cx - pw / 2, y + h * 0.42 - ph / 2, pw, ph, s * 0.04); g.fill();
      g.strokeStyle = b.accent; g.lineWidth = s * 0.006; g.stroke();
      drawLogo(g, b, cx, y + h * 0.39 + ly, Math.min(pw, ph) * 0.66);
      text(g, b.tagline.toUpperCase(), cx, y + h * 0.42 + ph * 0.36, s * 0.032 * ts, ac, { font: body, weight: 700, spacing: s * 0.006, maxW: pw * 0.85 });
      text(g, b.detail, cx, y + h * 0.86, s * 0.034 * ts, fg, { font: body, weight: 500, maxW: w * 0.8 * wk });
    } else if (role === 'back') backRole();
    else if (role === 'side') side(b.name, Math.min(w * 0.34, h * 0.09) * ts, ac, { font: disp });
    else drawLogo(g, b, cx, cy, s * 0.6);
  } else if (st === 'editorial') {
    // magazine-cover type: the name set huge, a small lockup and fine rules
    if (role === 'front') {
      text(g, b.detail.toUpperCase(), cx, y + h * 0.09, s * 0.028 * ts, fg, { font: body, weight: 600, spacing: s * 0.01, maxW: w * 0.8 * wk });
      g.fillStyle = fg; g.fillRect(cx - w * 0.36 * wk, y + h * 0.13, w * 0.72 * wk, Math.max(1, s * 0.003));
      if (b.logoHasName) {
        drawLogo(g, b, cx, y + h * 0.48 + ly, s * 0.74);
      } else {
      drawLogo(g, b, cx, y + h * 0.3 + ly, s * 0.34);
      const words = String(b.name || '').split(/\s+/).slice(0, 2), lines = words.length > 1 ? words : [words[0]];
      const big = Math.min(h * 0.2, (w * 0.9 * wk) / Math.max(...lines.map((l) => Math.max(1, l.length))) * 1.55);
      lines.forEach((ln, i) => text(g, ln, cx, y + h * (lines.length > 1 ? 0.56 : 0.62) + i * big * 0.92, big, ac, { font: disp, weight: 700, maxW: w * 0.94 * wk }));
      }
      g.fillStyle = fg; g.fillRect(cx - w * 0.36 * wk, y + h * 0.84, w * 0.72 * wk, Math.max(1, s * 0.003));
      text(g, b.tagline, cx, y + h * 0.9, s * 0.036 * ts, fg, { font: disp, italic: true, maxW: w * 0.8 * wk });
    } else if (role === 'back') backRole();
    else if (role === 'side') side(b.name.toUpperCase(), Math.min(w * 0.36, h * 0.1) * ts, ac, { font: disp, weight: 700 });
    else drawLogo(g, b, cx, cy, s * 0.6);
  } else if (b.style === 'minimal') {
    g.fillStyle = b.accent; g.fillRect(x, y + h - h * 0.06, w, h * 0.06);
    if (role === 'front') {
      if (b.logoHasName) drawLogo(g, b, cx, y + h * 0.5 + ly, s * 0.62);
      else { drawLogo(g, b, cx, y + h * 0.42 + ly, s * 0.42); text(g, b.name, cx, y + h * 0.72, s * 0.07 * ts, fg, { font: disp, weight: 400, maxW: w * 0.85 * wk }); }
      text(g, b.detail.toUpperCase(), cx, y + h * 0.84, s * 0.032 * ts, mix(fg, paper(b), 0.35), { font: body, spacing: s * 0.006, maxW: w * 0.85 * wk });
    } else if (role === 'back') {
      text(g, b.tagline, cx, y + h * 0.3, s * 0.06 * ts, fg, { font: disp, weight: 400, italic: true, maxW: w * 0.85 * wk });
      text(g, b.detail, cx, y + h * 0.8, s * 0.035 * ts, mix(fg, paper(b), 0.35), { font: body, weight: 500, maxW: w * 0.85 * wk });
    } else if (role === 'side') side(b.name, Math.min(w * 0.3, h * 0.08) * ts, fg, { font: disp, weight: 400 });
    else drawLogo(g, b, cx, cy, s * 0.5);
  } else if (b.style === 'heritage') {
    // pattern bands top & bottom, framed centre field with name in display type
    g.fillStyle = b.accent; g.fillRect(x, y + h * 0.2, w, s * 0.012); g.fillRect(x, y + h * 0.8 - s * 0.012, w, s * 0.012);
    if (role === 'front') {
      if (b.logoHasName) drawLogo(g, b, cx, y + h * 0.46 + ly, s * 0.58);
      else { drawLogo(g, b, cx, y + h * 0.4 + ly, s * 0.38); text(g, b.name, cx, y + h * 0.6, s * 0.1 * ts, ac, { font: disp, weight: 700, maxW: w * 0.85 * wk }); }
      text(g, b.tagline, cx, y + h * 0.7, s * 0.04 * ts, fg, { font: body, weight: 500, maxW: w * 0.85 * wk });
    } else if (role === 'back') {
      text(g, b.tagline, cx, y + h * 0.42, s * 0.06 * ts, ac, { font: disp, weight: 700, maxW: w * 0.85 * wk });
      text(g, b.detail, cx, y + h * 0.58, s * 0.04 * ts, fg, { font: body, weight: 500, maxW: w * 0.85 * wk });
    } else if (role === 'side') side(b.name, Math.min(w * 0.35, h * 0.09) * ts, ac, { font: disp, weight: 700 });
    else drawLogo(g, b, cx, cy, s * 0.62);
  } else {
    // classic: centred logo, small caps
    if (role === 'front') {
      drawLogo(g, b, cx, y + h * 0.44 + ly, s * 0.6);
      text(g, b.tagline.toUpperCase(), cx, y + h * 0.8, s * 0.042 * ts, ac, { font: body, spacing: s * 0.008, maxW: w * 0.8 * wk });
      text(g, b.detail, cx, y + h * 0.87, s * 0.034 * ts, fg, { font: body, weight: 500, maxW: w * 0.8 * wk });
    } else if (role === 'back') {
      drawLogo(g, b, cx, y + h * 0.3, s * 0.32);
      text(g, b.tagline, cx, y + h * 0.52, s * 0.055 * ts, ac, { font: disp, weight: 400, italic: true, maxW: w * 0.8 * wk });
      text(g, b.detail, cx, y + h * 0.64, s * 0.038 * ts, fg, { font: body, weight: 500, maxW: w * 0.8 * wk });
    } else if (role === 'side') side(b.name.toUpperCase(), Math.min(w * 0.3, h * 0.08) * ts, ac, { font: disp, spacing: 6 });
    else drawLogo(g, b, cx, cy, s * 0.62);
  }
  if (role !== 'top') paintBorder(track(g0, `border-${b.border?.type === 'image' ? 'image' : borderType(b.border?.type)}`, b.border?.type === 'image'), x, y, w, h, b, s);
  drawLayers(g0, x, y, w, h, role, b);
  g0.restore();
  CUR = prevCur;
}

// ---------- your own layers (text, paragraphs, shapes, icons, images) from the artwork editor ----------
// Every layer lives on one face; x, y (centre), w and h are fractions of that face, so it fits any size.
export const SHAPE_PATHS = {
  star: (w, h) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1; d += `${i ? 'L' : 'M'}${(Math.cos(a) * r * w) / 2} ${(Math.sin(a) * r * h) / 2}`; } return d + 'Z'; },
  heart: (w, h) => { let d = ''; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2, x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)); d += `${i ? 'L' : 'M'}${(x / 34) * w} ${(y / 32) * h + h * 0.06}`; } return d + 'Z'; },
  badge: (w, h) => { let d = ''; const n = 24; for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 0.9 : 1; d += `${i ? 'L' : 'M'}${(Math.cos(a) * r * w) / 2} ${(Math.sin(a) * r * h) / 2}`; } return d + 'Z'; },
  arrow: (w, h) => `M${-w / 2} ${-h * 0.15}H${w * 0.15}V${-h / 2}L${w / 2} 0L${w * 0.15} ${h / 2}V${h * 0.15}H${-w / 2}Z`,
  ribbon: (w, h) => `M${-w / 2} ${-h / 2}H${w / 2}L${w * 0.42} 0L${w / 2} ${h / 2}H${-w / 2}L${-w * 0.42} 0Z`,
  pill: (w, h) => { const r = Math.min(w, h) / 2; return `M${-w / 2 + r} ${-h / 2}H${w / 2 - r}A${r} ${r} 0 0 1 ${w / 2 - r} ${h / 2}H${-w / 2 + r}A${r} ${r} 0 0 1 ${-w / 2 + r} ${-h / 2}Z`; },
  scallop: (w, h) => polar(w, h, (t) => 0.88 + 0.12 * Math.abs(Math.sin(8 * t))),
  flower: (w, h) => polar(w, h, (t) => 0.55 + 0.45 * Math.abs(Math.sin(2.5 * t)), 180),
  blob: (w, h) => polar(w, h, (t) => (1 + 0.12 * Math.sin(3 * t + 1) + 0.08 * Math.sin(5 * t + 2)) / 1.2),
  cloud: (w, h) => { let d = ''; for (let i = 0; i <= 160; i++) { const t = (i / 160) * Math.PI * 2, r = 0.78 + 0.22 * Math.abs(Math.sin(3 * t + 0.5)); const px = Math.cos(t) * r, py = Math.min(0.62, Math.sin(t) * r * 0.9 + 0.08); d += `${i ? 'L' : 'M'}${(px * w) / 2} ${(py * h) / 2}`; } return d + 'Z'; },
  sparkle: (w, h) => { let d = ''; for (let i = 0; i <= 160; i++) { const t = (i / 160) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t); d += `${i ? 'L' : 'M'}${(Math.sign(c) * Math.abs(c) ** 2.6 * w) / 2} ${(Math.sign(sn) * Math.abs(sn) ** 2.6 * h) / 2}`; } return d + 'Z'; },
  bubble: (w, h) => { const b = h * 0.3, top = -h / 2, bot = h / 2 - b * 0.7, r = Math.min(w, bot - top) * 0.3; return `M${-w / 2 + r} ${top}H${w / 2 - r}Q${w / 2} ${top} ${w / 2} ${top + r}V${bot - r}Q${w / 2} ${bot} ${w / 2 - r} ${bot}H${-w * 0.08}L${-w * 0.28} ${h / 2}L${-w * 0.22} ${bot}H${-w / 2 + r}Q${-w / 2} ${bot} ${-w / 2} ${bot - r}V${top + r}Q${-w / 2} ${top} ${-w / 2 + r} ${top}Z`; },
  crown: (w, h) => `M${-w / 2} ${h / 2}V${-h * 0.3}L${-w * 0.25} ${h * 0.05}L0 ${-h / 2}L${w * 0.25} ${h * 0.05}L${w / 2} ${-h * 0.3}V${h / 2}Z`,
  arch: (w, h) => { const ry = Math.min(w / 2, h * 0.6); return `M${-w / 2} ${h / 2}V${-h / 2 + ry}A${w / 2} ${ry} 0 0 1 ${w / 2} ${-h / 2 + ry}V${h / 2}Z`; },
  ticket: (w, h) => { const r = h * 0.18; return `M${-w / 2} ${-h / 2}H${w / 2}V${-r}A${r} ${r} 0 0 0 ${w / 2} ${r}V${h / 2}H${-w / 2}V${r}A${r} ${r} 0 0 0 ${-w / 2} ${-r}Z`; },
  wave: (w, h) => { let d = ''; for (let i = 0; i <= 80; i++) { const t = i / 80; d += `${i ? 'L' : 'M'}${-w / 2 + t * w} ${Math.sin(t * Math.PI * 4) * h * 0.32}`; } return d; },
  squiggle: (w, h) => { let d = ''; for (let i = 0; i <= 120; i++) { const t = i / 120; d += `${i ? 'L' : 'M'}${-w / 2 + t * w} ${Math.sin(t * Math.PI * 9) * h * 0.3}`; } return d; },
};
export const OPEN_SHAPES = new Set(['wave', 'squiggle']);
function polar(w, h, rf, n = 160) { let d = ''; for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, r = rf(t); d += `${i ? 'L' : 'M'}${(Math.cos(t - Math.PI / 2) * r * w) / 2} ${(Math.sin(t - Math.PI / 2) * r * h) / 2}`; } return d + 'Z'; }
function shapePath(sh, lw, lh) {
  let p;
  if (sh === 'rect') { p = new Path2D(); p.rect(-lw / 2, -lh / 2, lw, lh); }
  else if (sh === 'round') { p = new Path2D(); p.roundRect(-lw / 2, -lh / 2, lw, lh, Math.min(lw, lh) * 0.25); }
  else if (sh === 'circle') { p = new Path2D(); p.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2); }
  else p = new Path2D(SHAPE_PATHS[sh]?.(lw, lh) || '');
  return p;
}
export function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) { const t = line ? `${line} ${word}` : word; if (g.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t; }
    out.push(line);
  }
  return out;
}
export function drawLayers(g, x, y, w, h, role, b) {
  const layers = (b.layers || []).filter((l) => (l.face || 'front') === role && !l.hidden);
  for (const l of layers) {
    const cx = x + l.x * w, cy = y + l.y * h, lw = l.w * w, lh = (l.h ?? 0.1) * h;
    g.save(); g.translate(cx, cy); if (l.rot) g.rotate((l.rot * Math.PI) / 180); g.globalAlpha = l.opacity ?? 1;
    if (l.type === 'text') {
      if (l.bg && l.bg !== 'none') { g.fillStyle = l.bgColor || b.accent; g.fill(shapePath(l.bg, lw, lh)); }
      const size = (l.size ?? 0.05) * h; g.font = fontCss(l.font || b.fonts?.body || 'Inter', l.weight || 400, size, l.italic);
      if ('letterSpacing' in g) g.letterSpacing = `${(l.spacing || 0) * size}px`;
      g.fillStyle = l.color || ink(b); g.textBaseline = 'middle'; g.textAlign = l.align || 'center';
      const lines = l.upper ? wrapLines(g, String(l.text || '').toUpperCase(), lw) : wrapLines(g, l.text || '', lw), lead = size * (l.lead ?? 1.25);
      const ax = l.align === 'left' ? -lw / 2 : l.align === 'right' ? lw / 2 : 0;
      lines.forEach((ln, i) => g.fillText(ln, ax, (i - (lines.length - 1) / 2) * lead));
    } else if (l.type === 'image' && l.img) {
      const k = Math.min(lw / l.img.width, lh / l.img.height), iw = l.img.width * k, ih = l.img.height * k;
      if (l.round) { g.beginPath(); g.roundRect(-iw / 2, -ih / 2, iw, ih, Math.min(iw, ih) * 0.12); g.clip(); }
      g.drawImage(l.img, -iw / 2, -ih / 2, iw, ih);
    } else if (l.type === 'icon' && l.d) {
      const k = Math.min(lw, lh) / 24; g.scale(k, k); g.translate(-12, -12);
      const ip = new Path2D(l.d);
      if (l.iconFill) { g.fillStyle = l.iconFill; g.fill(ip); }
      g.strokeStyle = l.color || ink(b); g.lineWidth = (l.sw ?? 1.8); g.lineCap = g.lineJoin = 'round'; g.stroke(ip);
    } else if (l.type === 'shape') {
      g.fillStyle = l.fill || b.accent; g.strokeStyle = l.stroke || ink(b); g.lineWidth = (l.sw ?? 0) * Math.min(w, h) * 0.01;
      const sh = l.shape || 'rect';
      let p;
      if (sh === 'rect') { p = new Path2D(); p.rect(-lw / 2, -lh / 2, lw, lh); }
      else if (sh === 'round') { p = new Path2D(); p.roundRect(-lw / 2, -lh / 2, lw, lh, Math.min(lw, lh) * 0.25); }
      else if (sh === 'circle') { p = new Path2D(); p.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2); }
      else if (sh === 'line') { g.strokeStyle = l.fill || ink(b); g.lineWidth = Math.max(1, lh); g.beginPath(); g.moveTo(-lw / 2, 0); g.lineTo(lw / 2, 0); g.stroke(); g.restore(); continue; }
      else if (OPEN_SHAPES.has(sh)) { g.strokeStyle = l.fill && l.fill !== 'none' ? l.fill : ink(b); g.lineWidth = Math.max(1.5, Math.min(lh * 0.22, lw * 0.05)); g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(SHAPE_PATHS[sh](lw, lh))); g.restore(); continue; }
      else p = new Path2D(SHAPE_PATHS[sh]?.(lw, lh) || '');
      if (l.fill !== 'none') g.fill(p);
      if (l.sw) g.stroke(p);
    }
    g.restore();
  }
}

// Wrap-around label (can, tub, jar): front in the middle, back split across the seam.
// ---------- your own artwork ----------
// b.own = { slots: { key: { img, fit: 'fill' | 'fit', fx, fy, same } }, dieline, pattern, bg }
// Slot keys: wrap, front, back, left, right, top, bottom, side. A slot can say { same: 'front' }.
export function ownSlot(b, key) {
  const o = b.own; if (!o) return null;
  let s = o.slots?.[key], n = 0;
  while (s?.same && n++ < 4) s = o.slots?.[s.same];
  if (!s?.img && key === 'side') s = o.slots?.left;
  return s?.img ? s : null;
}
export function drawFit(g, img, x, y, w, h, fit = 'fill', fx = 0.5, fy = 0.5) {
  const iw = img.width, ih = img.height, k = fit === 'fit' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih), dw = iw * k, dh = ih * k;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.drawImage(img, x + (w - dw) * fx, y + (h - dh) * fy, dw, dh);
  g.restore();
}
function ownFill(g, b, key, x, y, w, h, unit) {
  const o = b.own;
  g.fillStyle = o.bg || b.pack || '#ffffff'; g.fillRect(x, y, w, h);
  const sl = ownSlot(b, key);
  if (sl) return drawFit(g, sl.img, x, y, w, h, sl.fit, sl.fx ?? 0.5, sl.fy ?? 0.5);
  if (o.pattern) { // one pattern everywhere: same tile size on every face
    const p = g.createPattern(o.pattern, 'repeat'), k = ((unit || Math.min(w, h)) * 0.4) / Math.max(o.pattern.width, o.pattern.height);
    p.setTransform(new DOMMatrix().translate(x, y).scale(k, k)); g.fillStyle = p; g.fillRect(x, y, w, h);
  }
}
export function paintWrap(b, aspect, W = 2048) {
  const H = Math.round(W / aspect);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (b.own) {
    ownFill(g, b, 'wrap', 0, 0, W, H, H);
    const panelW = W / 2, bw = { ...b, _wrapK: 0.66 };
    drawLayers(g, panelW / 2, 0, panelW, H, 'front', bw);
    const tmp = document.createElement('canvas'); tmp.width = panelW; tmp.height = H;
    drawLayers(tmp.getContext('2d'), 0, 0, panelW, H, 'back', bw);
    g.drawImage(tmp, panelW / 2, 0, panelW / 2, H, 0, 0, panelW / 2, H);
    g.drawImage(tmp, 0, 0, panelW / 2, H, W - panelW / 2, 0, panelW / 2, H);
    return c;
  }
  if (b.artwork) { g.drawImage(b.artwork, 0, 0, W, H); return c; }
  const panelW = W / 2;
  const bw = { ...b, _wrapK: 0.66 };
  paintPanel(g, panelW / 2, 0, panelW, H, 'front', bw);
  const tmp = document.createElement('canvas'); tmp.width = panelW; tmp.height = H;
  paintPanel(tmp.getContext('2d'), 0, 0, panelW, H, 'back', bw);
  g.drawImage(tmp, panelW / 2, 0, panelW / 2, H, 0, 0, panelW / 2, H);
  g.drawImage(tmp, 0, 0, panelW / 2, H, W - panelW / 2, 0, panelW / 2, H);
  grain(g, W, H);
  return c;
}
// Round lid. Logo size is capped so it can never spill past the rim.
export function paintDisc(b, S = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  if (b.own) {
    g.fillStyle = b.own.bg || b.pack; g.fillRect(0, 0, S, S);
    const sl = ownSlot(b, 'top'); if (sl) drawFit(g, sl.img, 0, 0, S, S, sl.fit, sl.fx ?? 0.5, sl.fy ?? 0.5);
    return c;
  }
  g.fillStyle = paper(b); g.fillRect(0, 0, S, S);
  paintPattern(g, 0, 0, S, S, { ...b, style: 'classic', pattern: b.pattern && { ...b.pattern, opacity: (b.pattern.opacity ?? 0.18) * 0.7 } }, S);
  g.strokeStyle = b.accent; g.lineWidth = S * 0.012;
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2); g.stroke();
  drawLogo(g, { ...b, logoScale: Math.min(b.logoScale ?? 1, 1) }, S / 2, S / 2, S * 0.58);
  return c;
}
export function paintFace(b, role, aspect, W = 1200) {
  const H = Math.round(W / aspect);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (b.own) {
    ownFill(g, b, role === 'band' ? 'side' : role, 0, 0, W, H);
    if (role === 'front' || role === 'back') drawLayers(g, 0, 0, W, H, role, b);
    return c;
  }
  if (b.artwork && role === 'front') { g.drawImage(b.artwork, 0, 0, W, H); return c; }
  paintPanel(g, 0, 0, W, H, role, b);
  grain(g, W, H);
  return c;
}
export function boxLayout(Wd, Hd, Dd, scale = 400) {
  const r = (x, y, w, h) => ({ x: x * scale, y: y * scale, w: w * scale, h: h * scale });
  return {
    width: Math.round((2 * Dd + 2 * Wd) * scale), height: Math.round((2 * Dd + Hd) * scale),
    left: r(0, Dd, Dd, Hd), front: r(Dd, Dd, Wd, Hd), right: r(Dd + Wd, Dd, Dd, Hd), back: r(2 * Dd + Wd, Dd, Wd, Hd),
    top: r(Dd, 0, Wd, Dd), bottom: r(Dd, Dd + Hd, Wd, Dd),
  };
}
export function paintBox(b, dims, scale = 400) {
  const L = boxLayout(dims.w, dims.h, dims.d, scale);
  const c = document.createElement('canvas'); c.width = L.width; c.height = L.height;
  const g = c.getContext('2d');
  if (b.own) {
    if (b.own.dieline) { g.fillStyle = b.own.bg || '#ffffff'; g.fillRect(0, 0, c.width, c.height); drawFit(g, b.own.dieline, 0, 0, c.width, c.height, 'fill'); }
    else for (const k of ['front', 'back', 'left', 'right', 'top', 'bottom']) { const R = L[k]; ownFill(g, b, k, R.x, R.y, R.w, R.h, Math.min(dims.w, dims.h, dims.d) * scale); }
    for (const k of ['front', 'back']) { const R = L[k]; drawLayers(g, R.x, R.y, R.w, R.h, k, b); }
    return { canvas: c, layout: L };
  }
  if (b.artwork) { g.drawImage(b.artwork, 0, 0, c.width, c.height); return { canvas: c, layout: L }; }
  g.fillStyle = '#c9a77c'; g.fillRect(0, 0, c.width, c.height);
  for (const [k, role] of [['front', 'front'], ['back', 'back'], ['left', 'side'], ['right', 'side'], ['top', 'top'], ['bottom', 'top']]) {
    const R = L[k]; paintPanel(g, R.x, R.y, R.w, R.h, role, b);
  }
  grain(g, c.width, c.height);
  return { canvas: c, layout: L };
}

export function templateFor(product, dims) {
  let c, g; const guides = [];
  if (product === 'box') {
    const L = boxLayout(dims.w, dims.h, dims.d, 600);
    c = document.createElement('canvas'); c.width = L.width; c.height = L.height; g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    for (const k of ['left', 'front', 'right', 'back', 'top', 'bottom']) guides.push([k.toUpperCase(), L[k]]);
  } else {
    const aspect = product === 'jar' ? (2 * Math.PI * dims.r) / (dims.h * 0.5) : product === 'pouch' ? dims.w / dims.h : (2 * Math.PI * dims.r) / dims.h;
    c = document.createElement('canvas'); c.width = 3000; c.height = Math.round(3000 / aspect); g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    if (product === 'pouch') guides.push(['FRONT', { x: 0, y: 0, w: c.width, h: c.height }]);
    else guides.push(['BACK (seam)', { x: 0, y: 0, w: c.width / 4, h: c.height }], ['FRONT', { x: c.width / 4, y: 0, w: c.width / 2, h: c.height }], ['BACK (seam)', { x: c.width * 0.75, y: 0, w: c.width / 4, h: c.height }]);
  }
  g.lineWidth = 4; g.setLineDash([24, 14]);
  for (const [label, R] of guides) {
    g.strokeStyle = '#ff4f8b'; g.strokeRect(R.x + 2, R.y + 2, R.w - 4, R.h - 4);
    g.fillStyle = 'rgba(255,79,139,.6)'; g.font = `600 ${Math.max(28, Math.min(R.w, R.h) * 0.08)}px Inter`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, R.x + R.w / 2, R.y + R.h / 2);
  }
  g.setLineDash([]); g.fillStyle = '#999'; g.font = '500 28px Inter'; g.textAlign = 'left';
  g.fillText(`Wrapt template · ${product} · ${c.width}×${c.height}px · keep text 5% inside the dashed lines`, 24, c.height - 24);
  return c;
}
