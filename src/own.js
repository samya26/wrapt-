// "Use my own artwork": upload flat designs and Wrapt wraps them onto the 3D pack.
// Round packs take one wrap-around label; boxes take 6 faces or one dieline image.
import { drawFit, extractPalette, loadImage, boxLayout } from './art.js';
import { printArea, PRODUCT_NAMES } from './products.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DISC = ['tub', 'jar', 'papertube', 'tin'];

// what each pack needs, in millimetres
export function ownSlots(product, d) {
  const mm = (u) => u * 100, A = printArea(product, d);
  if (product === 'box') return { kind: 'box', dieline: { w: A.w, h: A.h }, slots: [
    { key: 'front', label: 'Front', w: mm(d.w), h: mm(d.h) },
    { key: 'back', label: 'Back', w: mm(d.w), h: mm(d.h), same: 'front' },
    { key: 'left', label: 'Left side', w: mm(d.d), h: mm(d.h) },
    { key: 'right', label: 'Right side', w: mm(d.d), h: mm(d.h), same: 'left' },
    { key: 'top', label: 'Top', w: mm(d.w), h: mm(d.d) },
    { key: 'bottom', label: 'Bottom', w: mm(d.w), h: mm(d.d), same: 'top' },
  ] };
  if (product === 'lidbox') return { kind: 'faces', slots: [{ key: 'front', label: 'Lid top', w: mm(d.w), h: mm(d.d) }], note: 'The lid sides and the base use your background colour.' };
  if (product === 'drawer') return { kind: 'faces', slots: [
    { key: 'front', label: 'Top', w: mm(d.w), h: mm(d.d) },
    { key: 'back', label: 'Bottom', w: mm(d.w), h: mm(d.d), same: 'front' },
    { key: 'side', label: 'Long sides', w: mm(d.w), h: mm(d.h) },
  ], note: 'The sliding tray uses your second colour.' };
  if (product === 'bag') return { kind: 'faces', slots: [
    { key: 'front', label: 'Front', w: mm(d.w), h: mm(d.h) },
    { key: 'back', label: 'Back', w: mm(d.w), h: mm(d.h), same: 'front' },
    { key: 'side', label: 'Side gussets', w: mm(d.d), h: mm(d.h) },
  ] };
  if (['pouch', 'card', 'bar', 'takeout'].includes(product)) return { kind: 'faces', slots: [
    { key: 'front', label: 'Front', w: A.w, h: A.h },
    { key: 'back', label: 'Back', w: A.w, h: A.h, same: 'front' },
  ] };
  const slots = [{ key: 'wrap', label: 'Wrap-around label', w: A.w, h: A.h, wrap: true }];
  if (DISC.includes(product)) slots.push({ key: 'top', label: 'Lid (circle)', w: mm(d.r * 2), h: mm(d.r * 2), circle: true });
  return { kind: 'wrap', slots };
}

const ratioText = (w, h) => { const r = w / h; return r >= 1 ? `${r.toFixed(2).replace(/\.?0+$/, '')} : 1` : `1 : ${(1 / r).toFixed(2).replace(/\.?0+$/, '')}`; };
const cm = (mm) => `${(mm / 10).toFixed(1).replace(/\.0$/, '')}`;
const printPx = (mm) => Math.round((mm / 25.4) * 150); // 150 dpi is fine for packaging mockups and short runs
function aiSize(w, h) { const r = w / h, L = 1536; return r >= 1 ? `${L} × ${Math.round(L / r)}` : `${Math.round(L * r)} × ${L}`; }
function aiTip(sl) {
  const shape = sl.circle ? 'a square, centred design (it is cut into a circle)' : `${sl.w >= sl.h ? 'wide' : 'tall'} ${ratioText(sl.w, sl.h)} artwork (about ${aiSize(sl.w, sl.h)} px)`;
  return `Flat ${shape}, edge to edge, no mockup, no 3D, no text${sl.wrap ? ', the left and right edges must join seamlessly' : ''}.`;
}

// quality checks for one uploaded image against its slot
function checks(img, sl, fit) {
  const out = [], ia = img.width / img.height, sa = sl.w / sl.h;
  // millimetres each image pixel covers once placed, so pixels per inch when printed
  const mmPerPx = fit === 'fit' ? Math.min(sl.w / img.width, sl.h / img.height) : Math.max(sl.w / img.width, sl.h / img.height);
  const dpi = 25.4 / mmPerPx;
  const needW = printPx(sl.w);
  if (dpi < 110) out.push(['warn', `A bit small for sharp printing: ${img.width} px wide, about ${needW} px is ideal. Fine for mockups.`]);
  if (Math.abs(Math.log(ia / sa)) > 0.1) out.push(['info', fit === 'fit' ? 'Different shape, so the gaps are filled with your background colour.' : 'Different shape, so some edges get cropped. Drag the picture to choose what shows, or switch to Fit.']);
  if (sl.wrap) {
    const c = document.createElement('canvas'); c.width = 2; c.height = 64; const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 1, img.height, 0, 0, 1, 64); g.drawImage(img, img.width - 1, 0, 1, img.height, 1, 0, 1, 64);
    const d = g.getImageData(0, 0, 2, 64).data; let diff = 0;
    for (let y = 0; y < 64; y++) { const a = y * 8, b = a + 4; diff += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]); }
    if (diff / 64 > 60) out.push(['warn', 'The left and right edges don’t match, so a seam will show at the back.']);
  }
  if (!out.length) out.push(['ok', 'Looks good.']);
  return out;
}

// a blank template at the right size, with safe-area guides
function template(sl, title) {
  const L = 2400, r = sl.w / sl.h, W = r >= 1 ? L : Math.round(L * r), H = r >= 1 ? Math.round(L / r) : L;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.lineWidth = 4; g.setLineDash([22, 12]); g.strokeStyle = '#ff4f8b';
  if (sl.circle) { g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 4, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(W / 2, H / 2, W * 0.42, 0, Math.PI * 2); g.stroke(); }
  else { const m = Math.min(W, H) * 0.05; g.strokeRect(m, m, W - 2 * m, H - 2 * m); }
  if (sl.wrap) { g.setLineDash([]); g.strokeStyle = 'rgba(255,79,139,.35)'; g.strokeRect(W * 0.25, 0, W * 0.5, H); }
  g.setLineDash([]); g.fillStyle = 'rgba(255,79,139,.75)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${Math.round(Math.min(W, H) * 0.06)}px Inter, sans-serif`;
  g.fillText(sl.wrap ? 'FRONT' : sl.label.toUpperCase(), W / 2, H / 2);
  g.font = `500 ${Math.round(Math.min(W, H) * 0.028)}px Inter, sans-serif`;
  g.fillText(`${title} · ${sl.label} · ${cm(sl.w)} × ${cm(sl.h)} cm · keep text inside the dashed line`, W / 2, H / 2 + Math.min(W, H) * 0.08);
  if (sl.wrap) { g.fillText('back seam', W * 0.125, H * 0.92); g.fillText('back seam', W * 0.875, H * 0.92); }
  return c;
}
function dielineTemplate(d) {
  const L = boxLayout(d.w, d.h, d.d, 600), c = document.createElement('canvas'); c.width = L.width; c.height = L.height; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.lineWidth = 4; g.setLineDash([22, 12]); g.strokeStyle = '#ff4f8b';
  g.fillStyle = 'rgba(255,79,139,.7)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of ['left', 'front', 'right', 'back', 'top', 'bottom']) { const R = L[k]; g.strokeRect(R.x + 2, R.y + 2, R.w - 4, R.h - 4); g.font = `600 ${Math.max(28, Math.min(R.w, R.h) * 0.12)}px Inter, sans-serif`; g.fillText(k.toUpperCase(), R.x + R.w / 2, R.y + R.h / 2); }
  return { canvas: c, layout: L };
}

// ---------- the panel ----------
let O = null; // { own, product, dims, onChange, onClose, mode }
export function openOwn({ brand, product, dims, onChange, onDone, onRemove, name }) {
  const own = brand.own ? { ...brand.own, slots: { ...brand.own.slots } } : { slots: {}, dieline: null, pattern: null, bg: null };
  const spec = ownSlots(product, dims);
  for (const sl of spec.slots) if (sl.same && !own.slots[sl.key]) own.slots[sl.key] = { same: sl.same };
  O = { own, product, dims, spec, onChange, onDone, onRemove, name: name || 'Your brand', mode: own.dieline ? 'dieline' : 'faces' };
  render(); $('#own').hidden = false; document.body.classList.add('own-open');
}
export function closeOwn() { $('#own').hidden = true; document.body.classList.remove('own-open'); O = null; }
const changed = () => { O.onChange?.({ ...O.own, slots: { ...O.own.slots } }); };

function slotCard(sl) {
  const s = O.own.slots[sl.key] || {}, same = s.same && !s.img, ratio = sl.w / sl.h;
  const tall = ratio < 0.75;
  return `<div class="os" data-key="${sl.key}">
    <div class="os-h"><b>${esc(sl.label)}</b><small>${cm(sl.w)} × ${cm(sl.h)} cm · ${ratioText(sl.w, sl.h)}</small></div>
    ${sl.same ? `<label class="check os-same"><input type="checkbox" data-same="${sl.key}" ${same ? 'checked' : ''}/><span>Same as ${esc(O.spec.slots.find((x) => x.key === sl.same).label.toLowerCase())}</span></label>` : ''}
    ${same ? '' : `
    <div class="os-drop ${s.img ? 'has' : ''} ${sl.circle ? 'circle' : ''}" data-drop="${sl.key}" style="aspect-ratio:${ratio};${tall ? 'max-width:46%;' : ''}">
      ${s.img ? `<canvas data-prev="${sl.key}"></canvas>` : `<span><b>Drop an image</b> or click to upload<br><small>${aiSize(sl.w, sl.h)} px is ideal</small></span>`}
      <input type="file" accept="image/*" hidden data-file="${sl.key}" />
    </div>
    ${s.img ? `<div class="os-row"><div class="seg sm"><button type="button" data-fit="${sl.key}" data-v="fill" class="${(s.fit || 'fill') === 'fill' ? 'on' : ''}">Fill</button><button type="button" data-fit="${sl.key}" data-v="fit" class="${s.fit === 'fit' ? 'on' : ''}">Fit</button></div><button type="button" class="link small" data-pickfile="${sl.key}">Replace</button><button type="button" class="link small" data-clear="${sl.key}">Remove</button></div>
    <ul class="os-chk">${checks(s.img, sl, s.fit || 'fill').map(([t, m]) => `<li class="${t}">${esc(m)}</li>`).join('')}</ul>` : ''}
    <details class="os-tip"><summary>Making it with AI?</summary><p>Ask for: <q>${esc(aiTip(sl))}</q></p><div class="os-row"><button type="button" class="link small" data-copytip="${sl.key}">Copy</button><button type="button" class="link small" data-tpl="${sl.key}">Download template</button></div></details>`}
  </div>`;
}

function render() {
  const { spec, own } = O, P = $('#own-body');
  const isBox = spec.kind === 'box';
  let h = `<p class="own-lead">Upload your flat designs and Wrapt wraps them onto the ${esc(PRODUCT_NAMES[O.product].toLowerCase())}. You can still add text and stickers with <b>Edit artwork</b>.</p>`;
  if (isBox) h += `<div class="seg own-mode"><button type="button" data-mode="faces" class="${O.mode === 'faces' ? 'on' : ''}">6 sides</button><button type="button" data-mode="dieline" class="${O.mode === 'dieline' ? 'on' : ''}">One dieline image</button></div>`;
  if (isBox && O.mode === 'dieline') {
    const dl = spec.dieline;
    h += `<div class="os" data-key="dieline"><div class="os-h"><b>Whole box, unfolded</b><small>${cm(dl.w)} × ${cm(dl.h)} cm · ${ratioText(dl.w, dl.h)}</small></div>
      <p class="own-note">Download the template, put your design on it (left, front, right, back in a row, top and bottom above and below the front), then upload the whole thing.</p>
      <div class="os-drop ${own.dieline ? 'has' : ''}" data-drop="dieline" style="aspect-ratio:${dl.w / dl.h}">${own.dieline ? '<canvas data-prev="dieline"></canvas>' : `<span><b>Drop your dieline</b> or click to upload</span>`}<input type="file" accept="image/*" hidden data-file="dieline" /></div>
      ${own.dieline ? `<div class="os-row"><button type="button" class="link small" data-pickfile="dieline">Replace</button><button type="button" class="link small" data-clear="dieline">Remove</button></div><ul class="os-chk">${checks(own.dieline, { w: dl.w, h: dl.h }, 'fill').map(([t, m]) => `<li class="${t}">${esc(m)}</li>`).join('')}</ul>` : ''}
      <div class="os-row"><button type="button" class="ghost small" data-tpl="dieline">Download dieline template</button></div></div>`;
  } else {
    if (isBox) h += `<div class="box-map">${['top', 'left', 'front', 'right', 'back', 'bottom'].map((k) => { const s = own.slots[k] || {}; const st = s.same && !s.img ? 'same' : s.img ? 'done' : ''; return `<button type="button" class="bm bm-${k} ${st}" data-jump="${k}">${k}</button>`; }).join('')}</div>`;
    h += spec.slots.map(slotCard).join('');
  }
  if (spec.note) h += `<p class="own-note">${esc(spec.note)}</p>`;
  h += `<div class="os os-extra"><div class="os-h"><b>Background colour</b><small>for empty sides, lids and gaps</small></div>
    <div class="os-row"><input type="color" id="own-bg" value="${own.bg || '#ffffff'}"/><span class="own-note">Picked automatically from your first image.</span></div>
    ${spec.slots.length > 1 || isBox ? `<div class="os-h" style="margin-top:12px"><b>One pattern for empty sides</b><small>optional, a seamless tile</small></div>
    <div class="os-row">${own.pattern ? '<canvas class="pat-prev" data-prev="pattern"></canvas><button type="button" class="link small" data-clear="pattern">Remove</button>' : ''}<label class="ghost small file">${own.pattern ? 'Replace' : 'Upload pattern'}<input type="file" accept="image/*" hidden data-file="pattern" /></label></div>` : ''}
  </div>`;
  P.innerHTML = h;
  drawPreviews();
}
function drawPreviews() {
  for (const cv of document.querySelectorAll('#own [data-prev]')) {
    const k = cv.dataset.prev, box = cv.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    const W = Math.max(40, Math.round((box.width || 200) * dpr)), H = Math.max(40, Math.round((box.height || 120) * dpr));
    cv.width = W; cv.height = H; const g = cv.getContext('2d');
    g.fillStyle = O.own.bg || '#fff'; g.fillRect(0, 0, W, H);
    if (k === 'dieline') {
      drawFit(g, O.own.dieline, 0, 0, W, H, 'fill');
      const L = boxLayout(O.dims.w, O.dims.h, O.dims.d, W / ((2 * O.dims.d + 2 * O.dims.w))); g.strokeStyle = 'rgba(255,79,139,.9)'; g.lineWidth = 1.5 * dpr; g.setLineDash([6 * dpr, 4 * dpr]);
      for (const f of ['left', 'front', 'right', 'back', 'top', 'bottom']) { const R = L[f]; g.strokeRect(R.x, R.y, R.w, R.h); }
    } else if (k === 'pattern') { const p = g.createPattern(O.own.pattern, 'repeat'), s = H / O.own.pattern.height; p.setTransform(new DOMMatrix().scale(s, s)); g.fillStyle = p; g.fillRect(0, 0, W, H); }
    else { const s = O.own.slots[k]; drawFit(g, s.img, 0, 0, W, H, s.fit || 'fill', s.fx ?? 0.5, s.fy ?? 0.5); }
  }
}

async function takeFile(key, file) {
  if (!file || !/^image\//.test(file.type)) return;
  const url = URL.createObjectURL(file); let img;
  try { img = await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
  const own = O.own, first = !own.bg && !own.dieline && !Object.values(own.slots).some((s) => s?.img);
  if (key === 'dieline') own.dieline = img;
  else if (key === 'pattern') own.pattern = img;
  else own.slots[key] = { img, fit: 'fill', fx: 0.5, fy: 0.5 };
  if (first || !own.bg) { const [a, b2] = extractPalette(img); own.bg = a; own.accent = b2; }
  render(); changed();
}

export function initOwn() {
  const root = $('#own');
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, .os-drop, [data-jump]'); if (!t || !O) return;
    const d = t.dataset;
    if (t.classList.contains('os-drop') && !e.target.closest('canvas')) return t.querySelector('input[type=file]')?.click();
    if (d.pickfile) root.querySelector(`[data-file="${d.pickfile}"]`)?.click();
    if (d.mode) { O.mode = d.mode; if (d.mode === 'faces') O.own.dieline = null; render(); changed(); }
    if (d.fit) { const s = O.own.slots[d.fit]; s.fit = d.v; render(); changed(); }
    if (d.clear) { if (d.clear === 'dieline') O.own.dieline = null; else if (d.clear === 'pattern') O.own.pattern = null; else { const sl = O.spec.slots.find((x) => x.key === d.clear); O.own.slots[d.clear] = sl?.same ? { same: sl.same } : {}; } render(); changed(); }
    if (d.copytip) { const sl = O.spec.slots.find((x) => x.key === d.copytip); navigator.clipboard?.writeText(aiTip(sl)).then(() => { t.textContent = 'Copied'; }, () => {}); }
    if (d.tpl) {
      const c = d.tpl === 'dieline' ? dielineTemplate(O.dims).canvas : template(O.spec.slots.find((x) => x.key === d.tpl), O.name);
      c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `wrapt-${O.product}-${d.tpl}-template.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    }
    if (d.jump) root.querySelector(`.os[data-key="${d.jump}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  root.addEventListener('change', (e) => {
    const t = e.target; if (!O) return;
    if (t.dataset.file) { takeFile(t.dataset.file, t.files[0]); t.value = ''; }
    if (t.dataset.same) { const k = t.dataset.same, sl = O.spec.slots.find((x) => x.key === k); O.own.slots[k] = t.checked ? { same: sl.same } : {}; render(); changed(); }
  });
  root.addEventListener('input', (e) => { if (e.target.id === 'own-bg' && O) { O.own.bg = e.target.value; drawPreviews(); changed(); } });
  // drag and drop onto a slot
  root.addEventListener('dragover', (e) => { const z = e.target.closest('[data-drop]'); if (z) { e.preventDefault(); z.classList.add('over'); } });
  root.addEventListener('dragleave', (e) => { e.target.closest('[data-drop]')?.classList.remove('over'); });
  root.addEventListener('drop', (e) => { const z = e.target.closest('[data-drop]'); if (!z) return; e.preventDefault(); z.classList.remove('over'); takeFile(z.dataset.drop, e.dataTransfer.files[0]); });
  // drag the picture inside its slot to choose which part shows (Fill mode)
  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    const cv = e.target.closest('canvas[data-prev]'); if (!cv || !O) return; const k = cv.dataset.prev, s = O.own.slots[k];
    if (!s?.img || (s.fit || 'fill') !== 'fill') return;
    drag = { k, x: e.clientX, y: e.clientY, fx: s.fx ?? 0.5, fy: s.fy ?? 0.5, w: cv.clientWidth, h: cv.clientHeight }; cv.setPointerCapture(e.pointerId); e.preventDefault();
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag) return; const s = O.own.slots[drag.k], sl = O.spec.slots.find((x) => x.key === drag.k);
    const ia = s.img.width / s.img.height, sa = sl.w / sl.h;
    const ox = ia > sa ? drag.w * (ia / sa - 1) : 0, oy = ia < sa ? drag.h * (sa / ia - 1) : 0; // how far the picture can move
    if (ox) s.fx = Math.min(1, Math.max(0, drag.fx - (e.clientX - drag.x) / ox));
    if (oy) s.fy = Math.min(1, Math.max(0, drag.fy - (e.clientY - drag.y) / oy));
    drawPreviews(); clearTimeout(drag.t); drag.t = setTimeout(changed, 60);
  });
  root.addEventListener('pointerup', () => { if (drag) { changed(); drag = null; } });
  $('#own-done').onclick = () => { const f = O?.onDone; const own = O && { ...O.own, slots: { ...O.own.slots } }; closeOwn(); f?.(own); };
  $('#own-remove').onclick = () => { const f = O?.onRemove; closeOwn(); f?.(); };
  $('#own-x').onclick = () => { const f = O?.onDone; const own = O && { ...O.own, slots: { ...O.own.slots } }; closeOwn(); f?.(own); };
  addEventListener('resize', () => O && drawPreviews());
}
export { ownSlots as slotsFor };
