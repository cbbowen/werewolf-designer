import { WerewolfModel, PARAMS, DEFAULTS, POSES, fromVersion1 } from './werewolf-model.js';
import { FurRenderer, DEFAULTS as FUR, ENVIRONMENTS } from './fur.js';
import { COATS, LIGHTS, PRESETS, PANES } from './choices.js';
const LOOK = { ...FUR, fluff: 1 }; // fluff is the model's own fur setting, the rest belong to the renderer
const $ = id => document.getElementById(id), KEY = 'werewolf-designer-1', canvas = $('view');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k in props) if (k.includes('-') || k === 'role') e.setAttribute(k, props[k]); e.append(...kids); return e; };

// ---------------------------------------------------------------- the design: body and face sliders in B, coat, fur and light in L
let B = { ...DEFAULTS }, L = { ...LOOK }, S = { pose: 'stand', flip: false }, tab = 'Body', bare = false, model, fur, still = 0;
const past = [], future = [], snap = () => ({ v: 2, body: { ...B }, look: { ...L }, ...S }), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let kept = snap();
function read(o) { // accepts a saved design, or the older text that held only body sliders
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { return null; } }
  if (!o || typeof o !== 'object') return null;
  const b0 = o.body ?? (o.look ? {} : o), b = o.v >= 2 ? b0 : fromVersion1(b0), l = o.look ?? {}, out = { body: { ...DEFAULTS }, look: { ...LOOK }, pose: Object.hasOwn(POSES, o.pose) ? o.pose : 'stand', flip: o.flip === true }; let n = o.body || o.look ? 1 : 0;
  for (const p of PARAMS) if (Number.isFinite(b[p.id])) { out.body[p.id] = Math.min(p.max, Math.max(p.min, b[p.id])); if (Number.isFinite(b0[p.id])) n++; }
  const range = Object.fromEntries(Object.values(PANES).flat().filter(r => r[0] === 's').map(r => [r[1], r]));
  for (const k in LOOK) { const v = l?.[k], d = LOOK[k]; if (typeof v !== typeof d) continue;
    if (typeof v === 'number') { if (Number.isFinite(v)) out.look[k] = range[k] ? Math.min(range[k][4], Math.max(range[k][3], v)) : v; }
    else if (d[0] === '#' ? /^#[0-9a-f]{6}$/i.test(v) : k === 'env' ? Object.hasOwn(ENVIRONMENTS, v) : v.length < 20) out.look[k] = v; }
  return n ? out : null;
}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(snap())); } catch {} $('undo').disabled = !past.length; $('redo').disabled = !future.length; };
const commit = () => { const now = snap(); if (same(now, kept)) return; past.push(kept); if (past.length > 100) past.shift(); future.length = 0; kept = now; keep(); };
// fur keeps its proportion to the body; bare skin draws almost no hair and a lighter skin so the form reads
const dress = () => { model?.setFluff(L.fluff); const { fluff, ...look } = L; fur?.set({ ...look, length: L.length * (model?.scale ?? 1), ...(bare ? { density: 0, length: .02, under: '#c9bdb2', base: '#c9bdb2' } : {}) }); };
const push = () => { still = 0; sync(); dress(); };
const change = (body, look, done = true, pose) => { Object.assign(B, body); Object.assign(L, look); const moved = pose && (pose.pose !== S.pose || pose.flip !== S.flip); if (moved) S = { pose: pose.pose, flip: !!pose.flip }; push(); if (moved) strike(); if (done) commit(); };
const step = (from, to) => { if (!from.length) return; to.push(snap()); const s = from.pop(); B = { ...s.body }; L = { ...s.look }; const moved = s.pose !== S.pose || s.flip !== S.flip; S = { pose: s.pose, flip: s.flip }; kept = snap(); push(); if (moved) strike(); keep(); };
// take up the chosen pose: the camera goes there at once, the body glides after it
let glide = null;
function strike(now) { if (!model) return; const slow = !now && !calm && !window.__ww?.hold; model.setPose(S.pose, S.flip, slow); glide = slow ? { t0: null } : null; frame(view, now, true); }

// ---------------------------------------------------------------- camera
const cam = { yaw: .55, pitch: .05, dist: 6, t: [0, 1.15, 0], fov: .5 }, goal = { yaw: .55, pitch: .05, dist: 6, t: [0, 1.15, 0] };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = { 'Three-quarter': [.55, .05], Front: [0, .04], Side: [Math.PI / 2, .03], Back: [Math.PI, .1], Face: [.5, .03, 1] }; let view = 'Three-quarter';
function frame(name, now, hold) { // hold keeps the angle the person turned to
  view = name; const [yaw, pitch, face] = VIEWS[name], a = canvas.clientWidth / Math.max(1, canvas.clientHeight), tan = Math.tan(cam.fov / 2);
  if (!hold || face) { const f = face ? model.facing() : [0, 0]; goal.pitch = pitch + f[1] * .4; const w = yaw + f[0]; goal.yaw = w + Math.round((goal.yaw - w) / (2 * Math.PI)) * 2 * Math.PI; }
  if (face) { const h = model.joint('head'), k = model.scale * (1 + .2 * Math.max(0, B.headSize)); const [fy, fp] = model.facing(); goal.t = [h[0] + .08 * k * Math.sin(fy) * Math.cos(fp), h[1] + .01 * k + .08 * k * Math.sin(fp), h[2] + .08 * k * Math.cos(fy) * Math.cos(fp)]; goal.dist = 1.95 * k / Math.min(1, a / .95); }
  else if (S.pose !== 'stand') { const { lo, hi } = model.poseBounds(), h = hi[1] - lo[1], w = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]); goal.t = [(lo[0] + hi[0]) / 2, lo[1] + h * (innerWidth > 760 ? .49 : .43), (lo[2] + hi[2]) / 2]; goal.dist = Math.max(h * (innerWidth > 760 ? 1.3 : 1.5) / (2 * tan), w * 1.0 / (2 * tan * a)) + w * .3; }
  else { goal.t = [0, model.height * (innerWidth > 760 ? .49 : .43), .02]; goal.dist = Math.max(model.height * 1.30 / (2 * tan), 1.95 * model.scale / (2 * tan * a)) + (innerWidth > 760 ? .4 : .9); }
  if (now || calm) Object.assign(cam, goal, { t: [...goal.t] }); still = 0; sync();
}
const eye = () => [cam.t[0] + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist, Math.max(.06, cam.t[1] + Math.sin(cam.pitch) * cam.dist), cam.t[2] + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist];
const rein = () => { const c = (v, a, b) => Math.min(b, Math.max(a, v)); goal.pitch = c(goal.pitch, -.5, 1.45); goal.dist = c(goal.dist, .7, 14); goal.t = [c(goal.t[0], -1.5, 1.5), c(goal.t[1], 0, 3.2), c(goal.t[2], -1.5, 1.5)]; };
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
let quality = 'auto', level = 3, lowRes = false, test = null;
function slider({ id, label, min, max, step, def, get, set, words }) {
  const out = el('output', { htmlFor: id }), i = el('input', { type: 'range', id, min, max, step, title: 'Double-click to return to the starting value', oninput: () => set(+i.value, false), onchange: commit, ondblclick: () => set(def, true) });
  syncs.push(() => { const v = get(), f = x => (x - min) / (max - min), a = f(def), b = f(v), at = x => `calc(10px + (100% - 20px) * ${x})`; i.value = v; i.style.setProperty('--a', at(Math.min(a, b))); i.style.setProperty('--b', at(Math.max(a, b))); out.textContent = words(v); i.setAttribute('aria-valuetext', words(v)); });
  return el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: label }), out, i);
}
const words = p => v => Math.abs(v - p.def) < .005 ? 'as sculpted' : `${Math.round(Math.abs(v) * 100)}% ${p.min === 0 ? (v >= p.def ? p.hi : p.lo) : v < 0 ? p.lo : p.hi}`;
const pressed = (box, list, on) => syncs.push(() => list.forEach((v, i) => box.children[i].setAttribute('aria-pressed', on(v))));
const chips = (names, click, on, cls = 'chips') => { const b = el('div', { className: cls }, ...Object.entries(names).map(([v, t]) => el('button', { textContent: t, onclick: () => click(v) }))); if (on) pressed(b, Object.keys(names), on); return b; };
const make = {
  s: (key, label, min, max, fmt) => slider({ id: 's-' + key, label, min, max, step: (max - min) / 200, def: LOOK[key], get: () => L[key], set: (v, d) => change({}, { [key]: v }, d), words: fmt }),
  choice: (key, names) => chips(names, v => change({}, { [key]: v, ...(key === 'env' ? LIGHTS[v] : {}) }), v => L[key] === v),
  colors: names => el('div', { className: 'cols' }, ...Object.entries(names).map(([k, t]) => { const i = el('input', { type: 'color', id: 'k-' + k, oninput: () => change({}, { [k]: i.value }, false), onchange: commit }); syncs.push(() => { i.value = L[k]; }); return el('label', {}, i, t); })),
  coats: () => { const names = Object.keys(COATS), box = el('div', { className: 'chips' }, ...names.map(n => { const c = COATS[n], i = el('i'); i.style.background = `conic-gradient(from 200deg,${c.mark} 0 30%,${c.base} 34% 72%,${c.paleColor} 76% 100%)`; return el('button', { className: 'coat', onclick: () => change({}, { ...c, strength: 1 }) }, i, n); })); pressed(box, names, n => Object.keys(COATS[n]).every(k => L[k] === COATS[n][k])); return box; },
  shuffle: () => el('button', { textContent: 'New random layout', onclick: () => change({}, { seed: 1 + Math.floor(Math.random() * 98) }) }),
  quality: () => el('div', {}, chips({ auto: 'Automatic', 1: 'Fewer', 3: 'Many', 4: 'All' }, v => { quality = v; if (v !== 'auto') level = +v; still = 0; sync(); }, v => String(quality) === v), el('p', { className: 'hint', textContent: 'Automatic draws fewer, slightly wider hairs while things move if your graphics card needs it, then sharpens when you stop.' })),
  speed: () => el('div', {}, el('button', { id: 'go', textContent: 'Run a 4 second speed test', onclick: () => { if (!fur) return; test = { t0: performance.now(), yaw: cam.yaw, n: 0, gpu: [] }; $('speed').textContent = 'Turning the camera.'; } }), el('p', { id: 'speed', role: 'status', className: 'hint' })),
};
function shape(which) {
  const box = el('div'); let sec, g;
  if (which === 'body') box.append(el('section', {}, el('h2', { textContent: 'Start from' }), chips(Object.fromEntries(Object.keys(PRESETS).map(n => [n, n])), n => { change({ ...DEFAULTS, ...PRESETS[n] }, {}); refit(); }, null, 'pre')));
  for (const p of PARAMS.filter(p => p.tab === which)) {
    if (p.group !== g) { g = p.group; sec = el('section', {}, el('h2', { textContent: g })); box.append(sec); }
    sec.append(slider({ ...p, step: .01, get: () => B[p.id], set: (v, d) => change({ [p.id]: v }, {}, d), words: words(p) }));
  }
  return box;
}
function pane(rows) { const box = el('div'); let sec; for (const [k, ...a] of rows) { if (k === 'h') { sec = el('section', {}, el('h2', { textContent: a[0] })); box.append(sec); } else sec.append(make[k](...a)); } return box; }
const poses = () => { const names = Object.keys(POSES), b = el('button', { id: 'flip', textContent: 'Flip left and right', onclick: () => change({}, {}, true, { ...S, flip: !S.flip }) }); syncs.push(() => { b.setAttribute('aria-pressed', S.flip); b.disabled = S.pose === 'stand'; });
  return el('div', {}, el('section', {}, el('h2', { textContent: 'Pose' }), chips(Object.fromEntries(names.map(n => [n, POSES[n].label])), n => change({}, {}, true, { ...S, pose: n }), n => S.pose === n), el('div', { className: 'pre' }, b))); };
const TABS = { Body: shape('body'), Face: shape('face'), Pose: poses(), ...Object.fromEntries(Object.entries(PANES).map(([n, r]) => [n, pane(r)])) };
for (const [n, box] of Object.entries(TABS)) { box.id = 'pane-' + n; box.setAttribute('role', 'tabpanel'); box.setAttribute('aria-labelledby', 'tab-' + n); $('list').append(box); $('tabs').append(el('button', { id: 'tab-' + n, role: 'tab', textContent: n, 'aria-controls': box.id, onclick: () => show(n) })); }
function show(n) { const was = tab; tab = n; for (const k in TABS) { $('tab-' + k).setAttribute('aria-selected', k === n); TABS[k].hidden = k !== n; } $('list').scrollTop = 0; if (model && n === 'Face') frame('Face'); else if (model && was === 'Face' && n === 'Body') frame('Three-quarter'); }
{
  const note = el('div', { id: 'note', role: 'status' }), text = el('textarea', { id: 'design', 'aria-label': 'Design as text', spellcheck: false, placeholder: 'Paste a copied design here, then press Load' });
  $('list').append(el('details', {}, el('summary', { textContent: 'Save or load a design' }), text, el('div', { className: 'pre' },
    el('button', { id: 'copy', textContent: 'Copy this design', onclick: async () => { const pick = (o, d) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== d[k]).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])); text.value = JSON.stringify({ v: 2, body: pick(B, DEFAULTS), look: pick(L, LOOK), ...(S.pose === 'stand' ? {} : S) }); try { await navigator.clipboard.writeText(text.value); note.textContent = 'Copied. Your last design is also remembered in this browser.'; } catch { text.select(); note.textContent = 'Select the text above and copy it.'; } } }),
    el('button', { id: 'load', textContent: 'Load', onclick: () => { const s = read(text.value); if (s) { change(s.body, s.look, true, s); refit(); note.textContent = 'Loaded.'; } else note.textContent = 'That text is not a werewolf design. Paste the whole copied text, including the braces.'; } })), note));
}
$('cams').append(...chips(Object.fromEntries(Object.keys(VIEWS).map(n => [n, n])), n => model && frame(n)).children); pressed($('cams'), Object.keys(VIEWS), n => view === n);
$('looks').append(...chips({ fur: 'Fur', bare: 'Bare skin' }, v => { bare = v === 'bare'; push(); }).children); pressed($('looks'), ['fur', 'bare'], v => (v === 'bare') === bare);
const refit = () => { if (!model) return; model.set(B); shapeChanged(); frame(view); };
$('undo').onclick = () => { step(past, future); }; $('redo').onclick = () => { step(future, past); };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); } });
$('reset').onclick = () => { change(DEFAULTS, LOOK, true, { pose: 'stand', flip: false }); refit(); };
const pickOne = a => a[Math.floor(Math.random() * a.length)], bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
$('rand').onclick = () => { // bell-shaped around the sculpt, so results stay believable; each tab randomises its own part
  if (tab === 'Body' || tab === 'Face') { const s = {}; for (const p of PARAMS) s[p.id] = p.min === 0 ? Math.max(0, Math.min(1, p.def + bell() * .5)) : bell() * .95; s.belly = Math.random() < .3 ? Math.random() * .7 : 0; change(s, {}); refit(); }
  else if (tab === 'Pose') change({}, {}, true, { pose: pickOne(Object.keys(POSES).filter(n => n !== 'stand' && n !== S.pose)), flip: Math.random() < .5 });
  else if (tab === 'Coat') change({}, { ...pickOne(Object.values(COATS)), pattern: pickOne(['solid', 'saddle', 'brindle', 'grizzled', 'wolf grey', 'patches']), seed: 1 + Math.floor(Math.random() * 98), scale: 1 + bell() * .5, strength: .7 + Math.random() * .3 });
  else if (tab === 'Fur') change({}, { length: 1.15 + bell() * .7, mane: 1.1 + bell() * .5, fluff: 1.05 + bell() * .5, clumping: .6 + bell() * .35, lift: .3 + bell() * .25, droop: .25 + bell() * .22, curl: Math.max(0, bell() * .6) });
  else { const e = pickOne(Object.keys(LIGHTS)); change({}, { env: e, ...LIGHTS[e], keyAz: Math.round(bell() * 120), envTurn: Math.round(bell() * 180) }); }
};

// ---------------------------------------------------------------- drawing: adapts while moving, refines when still, then rests
const STEPS = [.2, .34, .55, .78, 1], REFINE = 40; let slow = 0, fast = 0;
function size() { const r = Math.min(devicePixelRatio || 1, lowRes ? 1 : 1.75), w = Math.max(2, Math.round(canvas.clientWidth * r)), h = Math.max(2, Math.round(canvas.clientHeight * r)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; still = 0; } }
let sentScale = 1, sent = -1;
function shapeChanged() { // true when the sliders changed the mesh
  model.update(); if (model.version === sent) return false; sent = model.version; const A = model.arrays; fur?.updateMesh(A.position, A.normal, A.groom);
  if (model.scale !== sentScale) { sentScale = model.scale; dress(); }
  const i = Math.round(model.height * 39.3701); $('tall').textContent = `${model.height.toFixed(2)} m tall (${Math.floor(i / 12)} ft ${i % 12} in) to the ear tips`; return true;
}
function advance(now) { // sliders and camera easing; returns true while anything moves
  model.set(B); if (glide) { glide.t0 ??= now; const t = Math.min(1, (now - glide.t0) / 650); model.mixPose(t * t * (3 - 2 * t)); if (t >= 1) glide = null; } let moved = shapeChanged(), d = 0;
  if (test) { goal.yaw = cam.yaw = test.yaw + (now - test.t0) * .0016; moved = true; }
  const k = calm ? 1 : .2; for (const q of ['yaw', 'pitch', 'dist']) { const e = goal[q] - cam[q]; d += Math.abs(e); cam[q] += e * k; } for (let i = 0; i < 3; i++) { const e = goal.t[i] - cam.t[i]; d += Math.abs(e); cam.t[i] += e * k; }
  if (d > 1e-3) moved = true; else { for (const q of ['yaw', 'pitch', 'dist']) cam[q] = goal[q]; cam.t = [...goal.t]; } return moved;
}
async function draw(now) {
  size(); if (advance(now)) still = 0;
  const moving = still < 6 || L.wind > 0; if (still < 6) fur.moved(); if (!moving && still >= REFINE + 6) return;
  const q = moving ? STEPS[level] : quality === 'auto' ? Math.max(STEPS[level], STEPS[Math.min(4, level + 1)]) : STEPS[level];
  fur.camera = { eye: eye(), at: cam.t, fov: cam.fov }; const t = performance.now(); fur.render(now / 1000, q); still++;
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
  let old; try { old = localStorage.getItem(KEY); } catch {} const s = read(data?.design) || read(old); if (s) { B = s.body; L = s.look; S = { pose: s.pose, flip: s.flip }; } kept = snap(); sync(); show(Object.hasOwn(TABS, data?.tab) ? data.tab : 'Body');
  try {
    fur = await FurRenderer.create(canvas, { onLost: m => fail(new Error(m || 'The graphics card was reset.')) });
    try { model = await WerewolfModel.load('werewolf.bin', n => { $('mp').value = Math.min(.9, n / 5777228); $('mb').textContent = `Loading the model, ${(n / 1e6).toFixed(1)} MB of 5.8 MB.`; }); } catch (e) { e.code = 'load'; throw e; }
    $('mb').textContent = 'Placing 640,000 hairs.'; await new Promise(r => setTimeout(r, 30));
    await fur.setMesh({ ...model.arrays, groups: model.groups }); model.set(B).setPose(S.pose, S.flip); model.version || model.update(); shapeChanged(); push(); { const i = Math.round(model.height * 39.3701); $('tall').textContent = `${model.height.toFixed(2)} m tall (${Math.floor(i / 12)} ft ${i % 12} in) to the ear tips`; }
    frame(tab === 'Face' ? 'Face' : 'Three-quarter', true); $('msg').hidden = true; new ResizeObserver(() => { if (!window.__ww.hold) frame(view); }).observe(canvas);
    window.__ww = { model, fur, cam, goal, advance, size, change, frame, hold: !!window.__ww?.hold, get look() { return L; }, get pose() { return S; } }; requestAnimationFrame(loop);
  } catch (e) { fail(e); }
}
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ design: snap(), tab })); hot?.ready ? hot.ready(start) : start(hot?.data);
