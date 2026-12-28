import { WerewolfModel, PARAMS, DEFAULTS, POSES, POSE_GROUPS, VERSION, upgrade } from './werewolf-model.js';
import { FurRenderer, DEFAULTS as FUR, ENVIRONMENTS } from './fur.js';
import { BASES, FIRST_BASE, COATS, LIGHTS, PRESETS, PANES } from './choices.js';
import { MarkMaps, SHAPES, SHAPE_IDS, PLACES, PAINTS, RANGES, MAX_MARKS, placesFor, newMark, cleanMarks, icon } from './marks.js';
const LOOK = { ...FUR, fluff: 1, chestTuft: 0, trail: 0, pits: 0, earTuft: 1, marks: [] }; // the tufts are the model's own fur settings, the rest belong to the renderer
const $ = id => document.getElementById(id), KEY = 'werewolf-designer-1', canvas = $('view');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k in props) if (k.includes('-') || k === 'role') e.setAttribute(k, props[k]); e.append(...kids); return e; };

// ---------------------------------------------------------------- the design: body and face sliders in B, coat, fur and light in L
let B = { ...DEFAULTS }, L = { ...LOOK }, S = { base: FIRST_BASE, pose: 'stand', flip: false }, tab = 'Body', bare = false, model, fur, still = 0;
const past = [], future = [], snap = () => ({ v: VERSION, body: { ...B }, look: { ...L }, ...S }), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let kept = snap();
function read(o) { // accepts a saved design, or the older text that held only body sliders
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { return null; } }
  if (!o || typeof o !== 'object') return null;
  // no base model named: made before there was a choice, or copied when the original was the default
  const b0 = o.body ?? (o.look ? {} : o), b = upgrade(b0, o.v), l = o.look ?? {}, out = { body: { ...DEFAULTS }, look: { ...LOOK }, base: Object.hasOwn(BASES, o.base) ? o.base : 'original', pose: Object.hasOwn(POSES, o.pose) ? o.pose : 'stand', flip: o.flip === true }; let n = o.body || o.look ? 1 : 0;
  for (const p of PARAMS) if (Number.isFinite(b[p.id])) { out.body[p.id] = Math.min(p.max, Math.max(p.min, b[p.id])); if (Number.isFinite(b0[p.id])) n++; }
  const range = Object.fromEntries(Object.values(PANES).flat().filter(r => r[0] === 's').map(r => [r[1], r]));
  for (const k in LOOK) { const v = l?.[k], d = LOOK[k]; if (typeof v !== typeof d || k === 'marks') continue;
    if (typeof v === 'number') { if (Number.isFinite(v)) out.look[k] = range[k] ? Math.min(range[k][4], Math.max(range[k][3], v)) : v; }
    else if (d[0] === '#' ? /^#[0-9a-f]{6}$/i.test(v) : k === 'env' ? Object.hasOwn(ENVIRONMENTS, v) : k === 'curve' ? ['tony', 'neutral'].includes(v) : v.length < 20) out.look[k] = v; }
  out.look.marks = cleanMarks(l?.marks); return n ? out : null;
}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(snap())); } catch {} $('undo').disabled = !past.length; $('redo').disabled = !future.length; };
const commit = () => { const now = snap(); if (same(now, kept)) return; past.push(kept); if (past.length > 100) past.shift(); future.length = 0; kept = now; keep(); };
// fur keeps its proportion to the body; bare skin draws almost no hair and a lighter skin so the form reads
const tufts = () => model?.setTufts({ fluff: L.fluff, chest: L.chestTuft, trail: L.trail, pits: L.pits, ears: L.earTuft });
const dress = () => { const { fluff, chestTuft, trail, pits, earTuft, marks, ...look } = L; tufts(); fur?.set({ ...look, length: L.length * (model?.scale ?? 1), ...(bare ? { density: 0, length: .02, under: '#c9bdb2', base: '#c9bdb2' } : {}) }); paint(marks); };
let maps, painted; function paint(marks) { if (!fur || !model || marks === painted) return; painted = marks; maps ??= new MarkMaps(model); fur.setMarks(maps.draw(marks)).then(() => { still = 0; }, fail); }
const push = () => { still = 0; sync(); dress(); };
const change = (body, look, done = true, pose) => { Object.assign(B, body); Object.assign(L, look); const moved = pose && (pose.pose !== S.pose || pose.flip !== S.flip), other = pose?.base && pose.base !== S.base; if (moved || other) S = { base: pose.base ?? S.base, pose: pose.pose, flip: !!pose.flip }; push(); if (moved) strike(); if (other) rebase(); if (done) commit(); };
const step = (from, to) => { if (!from.length) return; to.push(snap()); const s = from.pop(); B = { ...s.body }; L = { ...s.look }; const moved = s.pose !== S.pose || s.flip !== S.flip, other = s.base !== S.base; S = { base: s.base, pose: s.pose, flip: s.flip }; kept = snap(); push(); if (moved) strike(); if (other) rebase(); keep(); };
// put the chosen base model on screen: its file is fetched the first time, and the hairs are planted again because the skin is another size
const shapes = { original: null }; let planting = Promise.resolve(), baseNote = '';
const baseShape = async k => { if (!(k in shapes)) { const r = await fetch(BASES[k].file); if (!r.ok) throw new Error(r.status); shapes[k] = model.readBase(await r.arrayBuffer()); } return shapes[k]; }, missed = k => `${BASES[k].label} did not load. Check your connection and choose it again.`;
function rebase() { return planting = planting.then(async () => {
  const want = S.base; if (!model || model.base === shapes[want] || !shapes[want] && model.base === model._own && want === 'original') return;
  try {
    if (!(want in shapes)) { baseNote = 'Loading.'; sync(); await baseShape(want); }
    if (S.base !== want) return; while (busy) await new Promise(r => setTimeout(r, 5)); busy = true;
    try { model.setBase(shapes[want]); model.update(); await fur.setMesh({ ...model.arrays, groups: model.groups }); sent = -1; } finally { busy = false; }
    baseNote = ''; shapeChanged(); push(); frame(view, true, true);
  } catch (e) { console.error(e); baseNote = missed(want); if (S.base === want) { S = { ...S, base: Object.keys(shapes).find(k => (shapes[k] ?? model._own) === model.base) }; kept = snap(); keep(); } sync(); }
}); }
// take up the chosen pose: the camera goes there at once, the body glides after it
let glide = null;
function strike(now) { if (!model) return; const slow = !now && !calm && !window.__ww?.hold; model.setPose(S.pose, S.flip, slow); glide = slow ? { t0: null } : null; frame(view, now, true); }

// ---------------------------------------------------------------- camera
const cam = { yaw: .55, pitch: .05, dist: 6, t: [0, 1.15, 0], s: [0, 0], fov: .5 }, goal = { yaw: .55, pitch: .05, dist: 6, t: [0, 1.15, 0], s: [0, 0] };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = { 'Three-quarter': [.55, .05], Front: [0, .04], Side: [Math.PI / 2, .03], Back: [Math.PI, .1], Face: [.5, .03, 1] }; let view = 'Three-quarter';
const wide = matchMedia('(min-width:900px),(min-width:600px) and (max-height:500px)'); // same test as the stylesheet
function room() { // the part of the window no control covers: its size, and its centre as a picture shift
  const W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, open = !$('panel').hidden, p = $('panel').getBoundingClientRect(), t = 56;
  const r = wide.matches && open ? p.left : W, b = wide.matches ? H - 24 : open ? p.top : $('tabs').getBoundingClientRect().top, h = Math.max(80, b - t); return { w: r / W, h: h / H, a: W / H, shift: [r / W - 1, 1 - (2 * t + h) / H] };
}
function fit(face) { // where the camera must be for the model, or its face, to fill that room
  const m = room(), tan = Math.tan(cam.fov / 2), th = 2 * tan * m.h, tw = 2 * tan * m.a * m.w;
  if (face) { const [fy, fp] = model.facing(), h = model.joint('head'), k = model.scale * (1 + .2 * Math.max(0, B.headSize)); return { s: m.shift, dist: Math.max(.86 * k / th, .92 * k / tw), t: [h[0] + .08 * k * Math.sin(fy) * Math.cos(fp), h[1] + .01 * k + .08 * k * Math.sin(fp), h[2] + .08 * k * Math.cos(fy) * Math.cos(fp)] }; }
  const { lo, hi } = model.poseBounds(), h = hi[1] - lo[1], w = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]); return { s: m.shift, dist: Math.max(h * 1.1 / th, w * .9 / tw) + w * .28, t: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] };
}
let fitted = 1;
function frame(name, now, hold) { // hold keeps the angle the person turned to
  view = name; const [yaw, pitch, face] = VIEWS[name], g = fit(face);
  if (!hold || face) { const f = face ? model.facing() : [0, 0], w = yaw + f[0]; goal.pitch = pitch + f[1] * .4; goal.yaw = w + Math.round((goal.yaw - w) / (2 * Math.PI)) * 2 * Math.PI; }
  fitted = goal.dist = g.dist; goal.t = g.t; goal.s = g.s; if (now || calm) Object.assign(cam, goal, { t: [...goal.t], s: [...goal.s] }); still = 0; sync();
}
function reroom() { if (!model) return; const g = fit(VIEWS[view][2]); goal.dist *= g.dist / fitted; fitted = g.dist; goal.s = g.s; still = 0; } // the window or panel changed: keep angle and zoom
const eye = () => [cam.t[0] + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist, Math.max(.06, cam.t[1] + Math.sin(cam.pitch) * cam.dist), cam.t[2] + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist];
const rein = () => { const c = (v, a, b) => Math.min(b, Math.max(a, v)); goal.pitch = c(goal.pitch, -.5, 1.45); goal.dist = c(goal.dist, .7, 18); goal.t = [c(goal.t[0], -1.5, 1.5), c(goal.t[1], 0, 3.2), c(goal.t[2], -1.5, 1.5)]; };
{
  const c = canvas, pts = new Map(); let pinch = 0, mid;
  const pan = (dx, dy) => { const k = cam.dist * cam.fov / c.clientHeight; goal.t[0] -= Math.cos(cam.yaw) * dx * k; goal.t[2] += Math.sin(cam.yaw) * dx * k; goal.t[1] += dy * k; };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  c.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { if (e.buttons & 6 || e.shiftKey) pan(dx, dy); else { goal.yaw -= dx * .0085; goal.pitch += dy * .0065; } }
    else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { goal.dist *= pinch / d; pan(m[0] - mid[0], m[1] - mid[1]); } pinch = d; mid = m; }
    rein();
  });
  for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; });
  c.addEventListener('wheel', e => { e.preventDefault(); goal.dist *= Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * .0012); rein(); }, { passive: false });
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('keydown', e => { const k = { ArrowLeft: ['yaw', -.15], ArrowRight: ['yaw', .15], ArrowUp: ['pitch', .1], ArrowDown: ['pitch', -.1] }[e.key]; if (k) goal[k[0]] += k[1]; else if (e.key === '+' || e.key === '=') goal.dist *= .9; else if (e.key === '-') goal.dist *= 1.1; else return; e.preventDefault(); rein(); });
}

// ---------------------------------------------------------------- panel
const syncs = [], sync = () => syncs.forEach(f => f());
const hdrScreen = matchMedia('(dynamic-range: high)'); let hdr = false; try { hdr = localStorage.getItem(KEY + '-hdr') === 'on'; } catch {}
async function applyHdr() { const on = hdr && hdrScreen.matches; if (fur && !!fur.hdr !== on) { await fur.setHdr(on); still = 0; } } // belongs to this screen, so it is not part of a design
let quality = 'auto', level = 3, lowRes = false, test = null;
function slider({ id, label, min, max, step, def, get, set, words }) {
  const out = el('output', { htmlFor: id }), i = el('input', { type: 'range', id, min, max, step, title: 'Double-click to return to the starting value', oninput: () => set(+i.value, false), onchange: commit, ondblclick: () => set(def, true) });
  syncs.push(() => { const v = get(), f = x => (x - min) / (max - min), a = f(def), b = f(v), at = x => `calc(10px + (100% - 20px) * ${x})`; i.value = v; i.style.setProperty('--a', at(Math.min(a, b))); i.style.setProperty('--b', at(Math.max(a, b))); out.textContent = Math.abs(v - def) < 1e-3 ? '' : words(v); i.setAttribute('aria-valuetext', words(v)); });
  return el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: label }), out, i);
}
const words = p => v => Math.abs(v - p.def) < .005 ? 'as sculpted' : `${Math.round(Math.abs(v) * 100)}% ${p.min === 0 ? (v >= p.def ? p.hi : p.lo) : v < 0 ? p.lo : p.hi}`;
const pressed = (box, list, on) => syncs.push(() => list.forEach((v, i) => box.children[i].setAttribute('aria-pressed', on(v))));
const chips = (names, click, on, cls = 'chips') => { const b = el('div', { className: cls }, ...Object.entries(names).map(([v, t]) => el('button', { textContent: t, onclick: () => click(v) }))); if (on) pressed(b, Object.keys(names), on); return b; };
const make = {
  s: (key, label, min, max, fmt) => slider({ id: 's-' + key, label, min, max, step: (max - min) / 200, def: LOOK[key], get: () => L[key], set: (v, d) => change({}, { [key]: v }, d), words: fmt }),
  choice: (key, names) => chips(names, v => change({}, { [key]: v, ...(key === 'env' ? LIGHTS[v] : {}) }), v => L[key] === v),
  colors: names => el('div', { className: 'cols' }, ...Object.entries(names).map(([k, t]) => { const i = el('input', { type: 'color', id: 'k-' + k, oninput: () => change({}, { [k]: i.value }, false), onchange: commit }); syncs.push(() => { i.value = L[k]; }); return el('label', {}, i, t); })),
  coats: () => { const names = Object.keys(COATS), box = el('div', { className: 'coats' }, ...names.map(n => { const c = COATS[n], i = el('i'); i.style.background = `conic-gradient(from 200deg,${c.mark} 0 30%,${c.base} 34% 72%,${c.paleColor} 76% 100%)`; return el('button', { onclick: () => change({}, { ...c, strength: 1 }) }, i, n); })); pressed(box, names, n => Object.keys(COATS[n]).every(k => L[k] === COATS[n][k])); return box; },
  shuffle: () => el('button', { className: 'shuffle', textContent: 'New random layout', onclick: () => change({}, { seed: 1 + Math.floor(Math.random() * 98) }) }),
  quality: () => el('div', {}, chips({ auto: 'Automatic', 1: 'Fewer', 3: 'Many', 4: 'All' }, v => { quality = v; if (v !== 'auto') level = +v; still = 0; sync(); }, v => String(quality) === v), el('p', { className: 'hint', textContent: 'Automatic draws fewer hairs while things move if your graphics card needs it, then sharpens when you stop.' })),
  hdr: () => { const box = el('section', {}, el('h2', { textContent: 'HDR screen' }), chips({ off: 'Off', on: 'On' }, v => { hdr = v === 'on'; try { localStorage.setItem(KEY + '-hdr', v); } catch {} sync(); applyHdr().catch(fail); }, v => v === (hdr ? 'on' : 'off')), el('p', { className: 'hint', textContent: 'Lets highlights shine brighter than normal white.' })), show = () => { box.hidden = !hdrScreen.matches; }; show(); hdrScreen.addEventListener('change', () => { show(); applyHdr().catch(fail); }); return box; },
  speed: () => el('div', {}, el('button', { id: 'go', className: 'plain', textContent: 'Run a 4 second speed test', onclick: () => { if (!fur) return; test = { t0: performance.now(), yaw: cam.yaw, n: 0, gpu: [] }; $('speed').textContent = 'Turning the camera.'; } }), el('p', { id: 'speed', role: 'status', className: 'hint' })),
};
function shape(which) {
  const box = el('div'); let sec, g;
  if (which === 'body') { const note = el('p', { id: 'basenote', role: 'status', className: 'hint' }); syncs.push(() => { note.textContent = baseNote; note.hidden = !baseNote; });
    box.append(el('section', {}, el('h2', { textContent: 'Base model' }), chips(Object.fromEntries(Object.entries(BASES).map(([k, b]) => [k, b.label])), k => change({}, {}, true, { ...S, base: k }), k => S.base === k, 'chips bases'), note)); }
  if (which === 'body') box.append(el('section', {}, el('h2', { textContent: 'Start from' }), chips(Object.fromEntries(Object.keys(PRESETS).map(n => [n, n])), n => { change({ ...DEFAULTS, ...PRESETS[n] }, {}); refit(); })));
  for (const p of PARAMS.filter(p => p.tab === which)) {
    if (p.group !== g) { g = p.group; sec = el('section', {}, el('h2', { textContent: g })); box.append(sec); }
    sec.append(slider({ ...p, step: .01, get: () => B[p.id], set: (v, d) => change({ [p.id]: v }, {}, d), words: words(p) })); if (p.id === 'height') sec.append(el('p', { id: 'tall', className: 'hint' }));
  }
  return box;
}
function pane(rows) { const box = el('div'); let sec; for (const [k, ...a] of rows) { if (k === 'h') { sec = el('section', {}, el('h2', { textContent: a[0] })); box.append(sec); } else sec.append(make[k](...a)); } return box; }
const poses = () => { const b = el('button', { id: 'flip', textContent: 'Flip left and right', onclick: () => change({}, {}, true, { ...S, flip: !S.flip }) }); syncs.push(() => { b.setAttribute('aria-pressed', S.flip); b.disabled = S.pose === 'stand'; });
  return el('div', {}, ...Object.entries(POSE_GROUPS).map(([title, names]) => el('section', {}, el('h2', { textContent: title }), chips(Object.fromEntries(names.map(n => [n, POSES[n].label])), n => change({}, {}, true, { ...S, pose: n }), n => S.pose === n, 'chips poses'))), el('section', {}, el('div', { className: 'pre' }, b))); };
// scars and paint: a list of marks in L.marks, each a ready-made shape on a chosen place. `picked` is the one the controls change
let picked = 0, close = false;
function marksPane() {
  const at = () => Math.min(picked, L.marks.length - 1), cur = () => L.marks[at()], put = (patch, done = true) => change({}, { marks: L.marks.map((m, i) => i === at() ? { ...m, ...patch } : m) }, done);
  const pic = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '-1.08 -1.08 2.16 2.16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'mark'); p.setAttribute('d', icon(id)); s.append(p); return s; };
  const face = () => { // bring the camera close to it, and round to its side
    const m = cur(); if (!m || !model) return; maps ??= new MarkMaps(model); const p = PLACES[m.place], v = maps.vertex(m); if (p.face) return void frame('Face'); if (view === 'Face') frame('Three-quarter');
    const { position: P, normal: N } = model.arrays, i = v * 4, back = m.place === 'tail', w = v < 0 ? (back ? Math.PI * .85 : m.side === 'right' ? -.6 : .6) : Math.hypot(N[i], N[i + 2]) > .25 ? Math.atan2(N[i], N[i + 2]) : goal.yaw;
    goal.yaw = w + Math.round((goal.yaw - w) / (2 * Math.PI)) * 2 * Math.PI; goal.pitch = .05; close = true; const g = fit(); goal.s = g.s; fitted = g.dist; goal.dist = g.dist * (v < 0 ? .7 : .5);
    if (v < 0) { const j = model.joint({ upperArm: 'forearm', forearm: 'hand', thigh: 'shin', shin: 'shin', tail: 'tail2' }[m.place]); goal.t = [g.t[0], j[1], g.t[2]]; } else goal.t = [0, 1, 2].map(k => P[i + k] * .85 + g.t[k] * .15); rein(); still = 0;
  };
  const add = id => { if (L.marks.length >= MAX_MARKS) return; picked = L.marks.length; change({}, { marks: [...L.marks, newMark(id)] }); face(); $('list').scrollTop = 0; };
  const list = el('div', { className: 'chips marks' }), mine = el('section', {}, el('h2', { textContent: 'On this werewolf' }), list), edit = el('div'), full = el('p', { className: 'hint', textContent: `That is the most it can wear, ${MAX_MARKS} at once. Remove one to add another.` });
  const where = el('div', { className: 'chips poses', id: 'place' }), side = chips({ left: 'Its left', right: 'Its right', both: 'Both' }, v => { put({ side: v }); face(); }, v => cur()?.side === v, 'chips poses'), sides = el('section', { id: 'side' }, el('h2', { textContent: 'Side' }), side);
  const color = el('input', { type: 'color', id: 'k-paint', oninput: () => put({ color: color.value }, false), onchange: commit }), swatches = el('div', { className: 'swatches' }, ...Object.entries(PAINTS).map(([n, c]) => { const b = el('button', { title: n, 'aria-label': n, onclick: () => put({ color: c }) }, el('i')); b.firstChild.style.background = c; return b; })), paint = el('section', { id: 'paint' }, el('h2', { textContent: 'Paint' }), swatches, el('label', { className: 'own' }, color, 'Any colour'));
  pressed(swatches, Object.values(PAINTS), c => cur()?.color === c);
  const pct = v => Math.round(v * 100) + '%', off = (a, b) => v => `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? a : b}`, row = (key, label, fmt) => slider({ id: 'm-' + key, label, min: RANGES[key][0], max: RANGES[key][1], step: key === 'turn' ? 1 : .01, def: RANGES[key][2], get: () => cur()?.[key] ?? RANGES[key][2], set: (v, d) => put({ [key]: v }, d), words: fmt });
  const age = row('age', 'Age', v => v < .25 ? 'fresh' : v < .5 ? 'healing' : v < .8 ? 'healed' : 'old'), across = row('x', 'Move sideways', off('back', 'forward')), power = row('strength', 'Strength', pct);
  edit.append(el('section', {}, el('h2', { textContent: 'Place' }), where), sides, paint, el('section', {}, el('h2', { textContent: 'Adjust' }), row('size', 'Size', v => '×' + v.toFixed(2)), row('turn', 'Turn', v => Math.round(v) + '°'), across, row('y', 'Move up or down', off('down', 'up')), power, age,
    el('div', { className: 'pre' }, el('button', { id: 'unmark', textContent: 'Remove', onclick: () => { const i = at(); picked = Math.max(0, i - 1); change({}, { marks: L.marks.filter((_, k) => k !== i) }); } }), el('button', { id: 'unmarkall', textContent: 'Remove all', onclick: () => { picked = 0; change({}, { marks: [] }); } }))));
  const grid = scar => { const b = el('div', { className: 'coats shapes' }, ...SHAPE_IDS.filter(id => !!SHAPES[id].scar === scar).map(id => el('button', { onclick: () => add(id) }, pic(id), SHAPES[id].label))); syncs.push(() => { for (const k of b.children) k.disabled = L.marks.length >= MAX_MARKS; }); return b; };
  let shown = '';
  syncs.push(() => {
    const m = cur(); mine.hidden = edit.hidden = !m; full.hidden = L.marks.length < MAX_MARKS; if (!m) { shown = ''; return; }
    const s = SHAPES[m.shape], now = L.marks.map(m => m.shape + m.place).join() + at(); sides.hidden = !!PLACES[m.place].middle; paint.hidden = !!s.scar; age.hidden = !s.scar; across.hidden = !!s.band; color.value = m.color;
    across.firstChild.textContent = 'Move sideways'; power.firstChild.textContent = s.scar ? 'Fur lost' : 'Paint thickness'; if (now === shown) return; shown = now;
    list.replaceChildren(...L.marks.map((m, i) => el('button', { 'aria-pressed': i === at(), onclick: () => { picked = i; sync(); face(); } }, pic(m.shape), el('span', {}, SHAPES[m.shape].label, el('small', { textContent: PLACES[m.place].label })))));
    where.replaceChildren(...placesFor(m.shape).map(p => el('button', { textContent: PLACES[p].label, 'aria-pressed': m.place === p, onclick: () => { put({ place: p }); face(); } })));
  });
  return el('div', {}, mine, edit, full, el('section', {}, el('h2', { textContent: 'Add a scar' }), grid(true)), el('section', {}, el('h2', { textContent: 'Add paint' }), grid(false)));
}
const TABS = { Body: shape('body'), Face: shape('face'), Pose: poses(), ...Object.fromEntries(Object.entries(PANES).map(([n, r]) => [n, pane(r)])), Marks: marksPane() };
for (const [n, box] of Object.entries(TABS)) { box.id = 'pane-' + n; box.setAttribute('role', 'tabpanel'); box.setAttribute('aria-labelledby', 'tab-' + n); box.hidden = true; $('list').append(box); $('tabs').append(el('button', { id: 'tab-' + n, role: 'tab', textContent: n, 'aria-controls': box.id, onclick: () => show(n === tab && !$('panel').hidden ? null : n) })); }
function show(n) { // open a tab, or with null put the controls away
  const was = tab, shut = $('panel').hidden; if (n) tab = n; $('panel').hidden = !n; for (const k in TABS) { $('tab-' + k).setAttribute('aria-selected', k === n); TABS[k].hidden = k !== tab; }
  if (n && n !== was) $('list').scrollTop = 0; $('rand').lastChild.textContent = 'Randomise ' + tab.toLowerCase(); if (!model) return;
  if (n && n !== 'Marks' && close) { close = false; if (n !== 'Face') frame('Three-quarter'); }
  if (n === 'Face' && view !== 'Face') frame('Face'); else if (view === 'Face' && n && n !== 'Face') frame('Three-quarter'); else if (shut !== !n) reroom();
}
$('close').onclick = () => { show(null); $('tab-' + tab).focus({ preventScroll: true }); };
const menus = { viewbtn: 'viewpop', morebtn: 'more' }, menu = id => { for (const [b, p] of Object.entries(menus)) { const on = b === id && $(p).hidden; $(p).hidden = !on; $(b).setAttribute('aria-expanded', on); } };
for (const b in menus) $(b).onclick = () => menu(b);
addEventListener('pointerdown', e => { if (!e.target.closest('.pop,.tools')) menu(); });
addEventListener('keydown', e => { if (e.key !== 'Escape') return; const b = Object.keys(menus).find(b => !$(menus[b]).hidden); if (b) { menu(); $(b).focus(); } else if (!$('panel').hidden) $('close').click(); });
{
  const note = el('div', { id: 'note', role: 'status' }), text = el('textarea', { id: 'design', 'aria-label': 'Design as text', spellcheck: false, placeholder: 'Copy puts your design here as text. To load one, paste it here.' });
  $('more').append(el('section', {}, el('h2', { textContent: 'Save or load' }), text, el('div', { className: 'pre' },
    el('button', { id: 'copy', textContent: 'Copy', onclick: async () => { const pick = (o, d) => Object.fromEntries(Object.entries(o).filter(([k, v]) => k === 'marks' ? v.length : v !== d[k]).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])); text.value = JSON.stringify({ v: VERSION, body: pick(B, DEFAULTS), look: pick(L, LOOK), base: S.base, ...(S.pose === 'stand' ? {} : { pose: S.pose, flip: S.flip }) }); try { await navigator.clipboard.writeText(text.value); note.textContent = 'Copied. Your last design is also remembered in this browser.'; } catch { text.select(); note.textContent = 'Select the text above and copy it.'; } } }),
    el('button', { id: 'load', textContent: 'Load', onclick: () => { const s = read(text.value); if (s) { change(s.body, s.look, true, s); refit(); note.textContent = 'Loaded.'; } else note.textContent = 'That text is not a werewolf design. Paste the whole copied text, including the braces.'; } }), el('button', { id: 'reset', textContent: 'Start over' })), note),
    el('section', {}, el('h2', { textContent: 'Hairs drawn' }), make.quality(), make.speed()), make.hdr());
}
$('cams').append(...chips(Object.fromEntries(Object.keys(VIEWS).map(n => [n, n])), n => { if (model) { frame(n); if (!wide.matches) menu(); } }).children); pressed($('cams'), Object.keys(VIEWS), n => view === n);
$('looks').append(...chips({ fur: 'Fur', bare: 'Bare skin' }, v => { bare = v === 'bare'; push(); }).children); pressed($('looks'), ['fur', 'bare'], v => (v === 'bare') === bare);
const refit = () => { if (!model) return; model.set(B); shapeChanged(); frame(view); };
$('undo').onclick = () => { step(past, future); }; $('redo').onclick = () => { step(future, past); };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); } });
$('reset').onclick = () => { change(DEFAULTS, LOOK, true, { base: S.base, pose: 'stand', flip: false }); refit(); };
const pickOne = a => a[Math.floor(Math.random() * a.length)], bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
$('rand').onclick = () => { // bell-shaped around the sculpt, so results stay believable; each tab randomises its own part
  if (tab === 'Body' || tab === 'Face') { const s = {}; for (const p of PARAMS) s[p.id] = p.min === 0 ? Math.max(0, Math.min(1, p.def + bell() * .5)) : bell() * .95; s.belly = Math.random() < .3 ? Math.random() * .7 : -Math.random(); change(s, {}); refit(); }
  else if (tab === 'Pose') change({}, {}, true, { pose: pickOne(Object.keys(POSES).filter(n => n !== 'stand' && n !== S.pose)), flip: Math.random() < .5 });
  else if (tab === 'Coat') change({}, { ...pickOne(Object.values(COATS)), pattern: pickOne(['solid', 'saddle', 'brindle', 'grizzled', 'wolf grey', 'patches']), seed: 1 + Math.floor(Math.random() * 98), scale: 1 + bell() * .5, strength: .7 + Math.random() * .3 });
  else if (tab === 'Fur') change({}, { length: 1.15 + bell() * .7, mane: 1.1 + bell() * .5, fluff: 1.05 + bell() * .5, earTuft: 1 + bell() * .5, ...Object.fromEntries(['chestTuft', 'trail', 'pits'].map(k => [k, Math.random() < .5 ? 0 : 1 + bell() * .5])), clumping: .6 + bell() * .35, lift: .3 + bell() * .25, droop: .25 + bell() * .22, curl: Math.max(0, bell() * .6) });
  else if (tab === 'Marks') { const scar = Math.random() < .5, color = pickOne(Object.values(PAINTS)); picked = 0; // one kind at a time, and one colour, so it looks meant
    change({}, { marks: Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => { const m = newMark(pickOne(SHAPE_IDS.filter(id => !!SHAPES[id].scar === scar))); return { ...m, color, place: pickOne(placesFor(m.shape)), side: scar ? pickOne(['left', 'right']) : pickOne(['left', 'right', 'both']), size: +(1 + bell() * .35).toFixed(2), turn: Math.round(bell() * (scar ? 60 : 12)), age: +Math.random().toFixed(2) }; }) }); }
  else { const e = pickOne(Object.keys(LIGHTS)); change({}, { env: e, ...LIGHTS[e], keyAz: Math.round(bell() * 120), envTurn: Math.round(bell() * 180) }); }
};

// ---------------------------------------------------------------- drawing: adapts while moving, refines when still, then rests
const STEPS = [.2, .34, .55, .78, 1], REFINE = 40; let slow = 0, fast = 0;
function size() { const r = Math.min(devicePixelRatio || 1, lowRes ? 1 : 1.75), w = Math.max(2, Math.round(canvas.clientWidth * r)), h = Math.max(2, Math.round(canvas.clientHeight * r)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; still = 0; } }
let sentScale = 1, sent = -1;
function shapeChanged() { // true when the sliders changed the mesh
  model.update(); if (model.version === sent) return false; sent = model.version; const A = model.arrays; fur?.updateMesh(A.position, A.normal, A.groom);
  if (model.scale !== sentScale) { sentScale = model.scale; dress(); }
  const i = Math.round(model.height * 39.3701); $('tall').textContent = `${model.height.toFixed(2)} m, or ${Math.floor(i / 12)} ft ${i % 12} in, to the ear tips`; return true;
}
function advance(now) { // sliders and camera easing; returns true while anything moves
  model.set(B); if (glide) { glide.t0 ??= now; const t = Math.min(1, (now - glide.t0) / 650); model.mixPose(t * t * (3 - 2 * t)); if (t >= 1) glide = null; } let moved = shapeChanged(), d = 0;
  if (test) { goal.yaw = cam.yaw = test.yaw + (now - test.t0) * .0016; moved = true; }
  const k = calm ? 1 : .2; for (const q of ['yaw', 'pitch', 'dist']) { const e = goal[q] - cam[q]; d += Math.abs(e); cam[q] += e * k; } for (let i = 0; i < 3; i++) { const e = goal.t[i] - cam.t[i]; d += Math.abs(e); cam.t[i] += e * k; } for (let i = 0; i < 2; i++) { const e = goal.s[i] - cam.s[i]; d += Math.abs(e); cam.s[i] += e * k; }
  if (d > 1e-3) moved = true; else { for (const q of ['yaw', 'pitch', 'dist']) cam[q] = goal[q]; cam.t = [...goal.t]; cam.s = [...goal.s]; } return moved;
}
async function draw(now) {
  size(); if (advance(now)) still = 0;
  const moving = still < 6 || L.wind > 0; if (still < 6) fur.moved(); if (!moving && still >= REFINE + 6) return;
  const q = moving ? STEPS[level] : quality === 'auto' ? Math.max(STEPS[level], STEPS[Math.min(4, level + 1)]) : STEPS[level];
  fur.camera = { eye: eye(), at: cam.t, fov: cam.fov, shift: cam.s }; const t = performance.now(); fur.render(now / 1000, q); still++;
  await fur.device.queue.onSubmittedWorkDone(); const ms = performance.now() - t;
  if (quality === 'auto' && (moving && still > 1 || test || still === 1)) { slow = ms > 30 ? slow + 1 : 0; fast = ms < 11 ? fast + 1 : 0; if (slow > 7) { slow = 0; if (level > 0) level--; else lowRes = true; } if (fast > 90 && level < 4) { fast = 0; level++; } }
  if (test) { test.n++; if (fur.gpuMs) test.gpu.push(fur.gpuMs); if (now - test.t0 > 4000) finish(now); }
}
function finish(now) {
  const g = test.gpu.sort((a, b) => a - b), i = fur.adapter.info ?? {}; goal.yaw = cam.yaw = test.yaw; const fps = test.n / (now - test.t0) * 1000; test = null; still = 0;
  $('speed').textContent = `${fps.toFixed(0)} frames a second${g.length ? `, ${g[g.length >> 1].toFixed(1)} ms of graphics time per frame` : ''}, drawing ${Math.round(fur.drawn / 1000)} thousand hairs at ${canvas.width} by ${canvas.height}. Graphics: ${[i.vendor, i.architecture].filter(Boolean).join(' ') || 'not reported'}.`;
}
let busy = false;
function loop(now) { requestAnimationFrame(loop); if (busy || fur.dead || document.hidden || window.__ww.hold) return; busy = true; draw(now).catch(fail).finally(() => { busy = false; }); }

// ---------------------------------------------------------------- start
const cover = (title, ...lines) => { $('msg').hidden = false; $('mp').hidden = true; $('mt').textContent = title; $('mb').replaceChildren(...lines.flatMap((l, i) => i ? [el('br'), el('br'), l] : [l])); };
function fail(e) {
  console.error(e);
  if (e?.code === 'missing') cover('This browser has no WebGPU', 'The werewolf is drawn with WebGPU, which this browser does not offer.', 'Open this page in a current Chrome or Edge on a computer, or in Safari 26 or later. In Firefox it depends on your version and system. If your browser is current, check that hardware acceleration is turned on.');
  else if (e?.code === 'no-adapter') cover('No graphics card available', 'This browser supports WebGPU but could not find a graphics card it can use.', 'Turn on hardware acceleration in the browser settings, update the graphics driver, or try another device.');
  else if (e?.code === 'load') cover('The model did not load', 'Check your connection and reload the page.', e.message);
  else cover('The 3D view stopped', 'Reload the page to continue. Your design is saved in this browser.', String(e?.message || '').slice(0, 300));
}
async function start(data) {
  let old; try { old = localStorage.getItem(KEY); } catch {} const s = read(data?.design) || read(old); if (s) { B = s.body; L = s.look; S = { base: s.base, pose: s.pose, flip: s.flip }; } kept = snap(); sync(); show(wide.matches || data?.tab ? (Object.hasOwn(TABS, data?.tab) ? data.tab : 'Body') : null);
  try {
    fur = await FurRenderer.create(canvas, { onLost: m => fail(new Error(m || 'The graphics card was reset.')) });
    await applyHdr();
    try { model = await WerewolfModel.load('werewolf.bin', n => { $('mp').value = Math.min(.9, n / 5867876); $('mb').textContent = `Loading the model, ${(n / 1e6).toFixed(1)} MB of 5.9 MB.`; }); } catch (e) { e.code = 'load'; throw e; }
    if (S.base !== 'original') try { model.setBase(await baseShape(S.base)); tufts(); model.update(); } catch (e) { console.error(e); baseNote = missed(S.base); S = { ...S, base: 'original' }; kept = snap(); } // before planting, so the hairs are planted once
    $('mb').textContent = 'Placing 640,000 hairs.'; await new Promise(r => setTimeout(r, 30));
    await fur.setMesh({ ...model.arrays, groups: model.groups }); model.set(B).setPose(S.pose, S.flip); model.version || model.update(); shapeChanged(); push();
    frame(tab === 'Face' ? 'Face' : 'Three-quarter', true); $('msg').hidden = true; new ResizeObserver(reroom).observe(canvas);
    window.__ww = { model, fur, cam, goal, advance, size, change, frame, hold: !!window.__ww?.hold, get look() { return L; }, get pose() { return S; }, rebase }; requestAnimationFrame(loop);
  } catch (e) { fail(e); }
}
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ design: snap(), tab })); hot?.ready ? hot.ready(start) : start(hot?.data);
