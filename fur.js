// WebGPU fur renderer. See README.md for the mesh layout and the settings.
import { FIELD, BODY_FIELD, GROW, SHADOW, SHADOW_BODY, DEPTH, CULL, STRAND, down, body, STAGE, METER, POST } from './shaders.js';
import { MAX_MARKS, FIELD_SIZE, SHAPE_IDS, bakeShape } from './marks.js';
import { scatterTable, toHalf, TABLE } from './marschner.js';

const UNDER_SEGS = 3, GUARD_SEGS = 6, BATCH = 32, SAMPLES = 4, FINE = 5; // FINE: hairs in each strand, as in shaders.js
export const PATTERNS = ['solid', 'saddle', 'brindle', 'grizzled', 'wolf grey', 'patches'];
export const MATERIALS = { skin: 0, eyes: 1, nose: 2, claws: 3, teeth: 4, mouth: 5 };

// Tone curves, with the exposure each needs: Tony compresses bright colours more, so it is fed a brighter picture.
const CURVES = { tony: { id: 1, goal: 1.6, lift: 1.35 }, neutral: { id: 0, goal: .92, lift: 1.2 } };
const HDR_TOP = 2; // brightest highlight on an HDR screen, in units of normal white
export const DEFAULTS = {
  length: 1.15, density: .8, thickness: 1, undercoat: .5, mane: 1, clumping: .62, lift: .26, curl: .08, droop: .22, drape: 1, wind: 0,
  roughness: .36, sheen: 1, second: 1, warmth: .75, tilt: 6, glints: .6, glow: 1, earGlow: 1,
  pattern: 'wolf grey', strength: 1, scale: 1, softness: .4, seed: 3, pale: .85, variation: .5,
  base: '#77716d', mark: '#1d1a1b', paleColor: '#cbc3b7', under: '#57504c', eye: '#d98f1f',
  keyAz: 38, keyEl: 42, keyPower: 2.5, keyColor: '#fff5e8', keySoft: .4,
  rimAz: 205, rimEl: 32, rimPower: 2.1, rimColor: '#cfdeff',
  env: 'studio', envPower: 1, envTurn: 0, exposure: 1, auto: 1, curve: 'tony',
};
// Surroundings: [top, middle, ground, glow colour, glow direction (az, el, tightness), backdrop low, backdrop high, floor]
export const ENVIRONMENTS = {
  studio:   { top: [.62, .66, .74], mid: [.3, .3, .32], low: [.16, .14, .13], glow: [1.1, 1.0, .9], at: [-50, 35, 7], bg0: [.2, .185, .185], bg1: [.085, .08, .09], floor: [.17, .16, .16] },
  moonlight:{ top: [.085, .125, .23], mid: [.045, .07, .125], low: [.018, .022, .03], glow: [.25, .36, .6], at: [150, 50, 10], bg0: [.035, .06, .1], bg1: [.007, .012, .026], floor: [.07, .085, .1] },
  dusk:     { top: [.2, .24, .42], mid: [.62, .33, .2], low: [.12, .075, .06], glow: [2.6, 1.05, .35], at: [160, 8, 6], bg0: [.56, .25, .13], bg1: [.075, .075, .15], floor: [.16, .115, .09] },
  overcast: { top: [1.0, 1.06, 1.12], mid: [.66, .7, .74], low: [.2, .2, .18], glow: [.4, .42, .45], at: [0, 80, 2], bg0: [.5, .53, .55], bg1: [.34, .38, .42], floor: [.28, .28, .27] },
};

const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
export const direction = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const look = (eye, at, up = [0, 1, 0]) => { const z = norm(sub(eye, at)), x = norm(cross(Math.abs(z[1]) > .999 ? [0, 0, 1] : up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); };
const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, f / (n - f), -1, 0, 0, n * f / (n - f), 0]); };
const ortho = (r, d) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / d, 0, 0, 0, 0, 1]);
const invert = m => { // general 4x4 inverse
  const a = Array.from({ length: 4 }, (_, r) => [0, 1, 2, 3].map(c => m[c * 4 + r]).concat([0, 1, 2, 3].map(c => +(c === r))));
  for (let i = 0; i < 4; i++) { let p = i; for (let r = i; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i]; for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r][i]; for (let c = 0; c < 8; c++) a[r][c] -= f * a[i][c]; } }
  const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][c + 4]; return o; };
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export class FurError extends Error { constructor(code, message) { super(message); this.code = code; } }

export class FurRenderer {
  // strands: total hairs held in memory. A fifth of the buffer is drawn at the lowest quality step.
  static async create(canvas, { strands = 640000, onLost } = {}) {
    if (!navigator.gpu) throw new FurError('missing', 'This browser does not offer WebGPU.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new FurError('no-adapter', 'WebGPU is here, but no usable graphics adapter was found.');
    const timing = adapter.features.has('timestamp-query');
    const device = await adapter.requestDevice({ requiredFeatures: timing ? ['timestamp-query'] : [] });
    const r = new FurRenderer();
    Object.assign(r, { canvas, adapter, device, timing, maxStrands: strands, settings: { ...DEFAULTS }, camera: { eye: [0, 1.5, 6], at: [0, 1.25, 0], fov: .5 } });
    device.lost.then(i => { if (i.reason !== 'destroyed') { r.dead = true; onLost?.(i.message); } });
    r.errors = []; device.onuncapturederror = e => { r.errors.push(e.error.message); console.error(e.error.message); };
    await r.#init();
    return r;
  }

  async #init() {
    const d = this.device;
    // a few short strands blend the soft undercoat layers into the long guard hairs
    this.nStrands = Math.floor(this.maxStrands / 64) * 64; this.nUnder = Math.floor(this.nStrands * .18 / 32) * 32;
    this.ctx = this.canvas.getContext('webgpu'); this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: d, format: this.format, alphaMode: 'opaque' });
    this.ubo = d.createBuffer({ size: 1280, usage: 72 }); this.u = new Float32Array(320);
    this.postUbo = d.createBuffer({ size: 32, usage: 72 }); this.bBins = d.createBuffer({ size: 256, usage: 128 }); this.bExposure = d.createBuffer({ size: 16, usage: 128 | 8 | 4 }); this.snap = true;
    const table = d.createTexture({ size: [TABLE.width, TABLE.height], format: 'rgba16float', usage: 6 });
    d.queue.writeTexture({ texture: table }, toHalf(scatterTable()), { bytesPerRow: TABLE.width * 8 }, [TABLE.width, TABLE.height]);
    const tony = d.createTexture({ size: [48, 48, 48], dimension: '3d', format: 'rgb9e5ufloat', usage: 6 }), got = await fetch('tony.bin'); if (!got.ok) throw new FurError('load', `tony.bin: ${got.status}`);
    d.queue.writeTexture({ texture: tony }, await got.arrayBuffer(), { bytesPerRow: 192, rowsPerImage: 48 }, [48, 48, 48]); this.vTony = tony.createView();
    this.scatter = { 10: table.createView(), 11: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) };
    this.shapes = d.createTexture({ size: [FIELD_SIZE, FIELD_SIZE, SHAPE_IDS.length], format: 'r8unorm', usage: 6 }); this.baked = new Set(); this.marks = []; this.sentMarks = [];
    this.markSmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' }); this.keyMap = this.#depth(2048); this.rimMap = this.#depth(1024);
    const U = BATCH, idx = segs => { const v = (segs + 1) * 2, a = []; for (let s = 0; s < U; s++) for (let k = 0; k < segs; k++) { const b = s * v + k * 2; a.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } return a; };
    this.ib = [UNDER_SEGS, GUARD_SEGS, 2, 3].map(n => { const a = new Uint16Array(idx(n)); const b = this.#buf(a, 16); b.n = a.length; return b; });
    const mod = code => d.createShaderModule({ code });
    const strand = mod(STRAND), shadow = mod(SHADOW), sbody = mod(SHADOW_BODY), stage = mod(STAGE), post = mod(POST), HDR = 'rgba16float';
    const main = (module, constants, over = {}) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module, constants }, fragment: { module, targets: [{ format: HDR }] },
      primitive: { topology: 'triangle-list', ...over.primitive }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal' }, multisample: { count: SAMPLES } });
    const shad = (module, constants) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module, constants }, primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
    const full = (entryPoint, format, blend) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: post, entryPoint: 'vs' }, fragment: { module: post, entryPoint, targets: [{ format, blend }] } });
    const avg = { operation: 'add', srcFactor: 'constant', dstFactor: 'one-minus-constant' };
    [this.pDown, this.pUnder, this.pGuard, this.pBody, this.pStage, this.sUnder, this.sGuard, this.sBody, this.pAcc, this.pShow] = await Promise.all([
      main(mod(down(false)), {}), main(strand, { SEGS: UNDER_SEGS }), main(strand, { SEGS: GUARD_SEGS, FIRST: this.nUnder }), main(mod(body(false)), {}), main(stage, {}),
      Promise.all([0, 1].map(RIM => shad(shadow, { SEGS: 2, RIM }))), Promise.all([0, 1].map(RIM => shad(shadow, { SEGS: 3, RIM }))), Promise.all([0, 1].map(RIM => shad(sbody, { RIM }))),
      full('copy', HDR, { color: avg, alpha: avg }), full('show', this.format)]);
    this.withMarks = () => Promise.all([main(mod(down(true)), {}), main(mod(body(true)), {})]); // made when the first mark is added, so a design without any draws as fast as before
    this.showIn = format => full('show', format);
    const cull = mod(CULL), look = entryPoint => d.createComputePipelineAsync({ layout: 'auto', compute: { module: cull, entryPoint, constants: { GUARD_START: this.nUnder } } });
    [this.cSift, this.cTally] = await Promise.all([look('sift'), look('tally')]);
    this.pDepth = await d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mod(DEPTH) }, primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
    this.bSeen = d.createBuffer({ size: this.nStrands * 4, usage: 128 }); this.bArgs = d.createBuffer({ size: 64, usage: 128 | 256 | 8 | 4 }); this.bCount = d.createBuffer({ size: 64, usage: 1 | 8 });
    const meter = mod(METER); [this.cMeasure, this.cSettle] = await Promise.all(['measure', 'settle'].map(entryPoint => d.createComputePipelineAsync({ layout: 'auto', compute: { module: meter, entryPoint } })));
    this.growModule = mod(GROW);
    const field = mod(BODY_FIELD), make = (entryPoint, constants) => d.createComputePipelineAsync({ layout: 'auto', compute: { module: field, entryPoint, constants } }), cells = FIELD.x * FIELD.y * FIELD.z;
    [this.cSplat, this.cSettleField, ...this.cSpread] = await Promise.all([make('splat'), make('settle'), ...[4, 2, 1].map(STEP => make('spread', { STEP }))]);
    this.bBox = d.createBuffer({ size: 16, usage: 72 }); this.bCells = [0, 1].map(() => d.createBuffer({ size: cells * 4, usage: 128 | 8 }));
    this.vField = d.createTexture({ size: [FIELD.x, FIELD.y, FIELD.z], dimension: '3d', format: 'rgba16float', usage: 4 | 8 }).createView();
    if (this.timing) { this.qs = d.createQuerySet({ type: 'timestamp', count: 2 }); this.qb = d.createBuffer({ size: 16, usage: 0x200 | 4 }); this.qr = d.createBuffer({ size: 16, usage: 1 | 8 }); }
  }
  #depth(n) { return this.device.createTexture({ size: [n, n], format: 'depth32float', usage: 20 }).createView(); }
  #buf(data, usage = 128) { const b = this.device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | 8, mappedAtCreation: true }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); return b; }

  // Load a mesh. Topology is read once; call updateMesh() when only the shape changes.
  async setMesh(m) {
    const n = m.position.length / 4;
    for (const [k, c] of [['normal', 4], ['groom', 4], ['rest', 4], ['regionsA', 4], ['regionsB', 4], ['regionsC', 4], ['regionsD', 4]])
      if (m[k]?.length !== n * c) throw new FurError('mesh', `Mesh field "${k}" should hold ${c} values for each of the ${n} vertices.`);
    for (const b of this.meshBuffers ?? []) b.destroy();
    this.mesh = m; const d = this.device;
    const fx = new ArrayBuffer(n * 32), ff = new Float32Array(fx), fu = new Uint32Array(fx), RG = ['regionsA', 'regionsB', 'regionsC', 'regionsD'].map(k => new Uint32Array(new Uint8Array(m[k]).buffer));
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { ff[i * 8 + c] = m.rest[i * 4 + c]; } for (let c = 0; c < 4; c++) fu[i * 8 + 3 + c] = RG[c][i]; }
    this.bPos = this.#buf(m.position); this.bNrm = this.#buf(m.normal); this.bGrm = this.#buf(m.groom); this.bFix = this.#buf(new Uint8Array(fx)); this.bIdx = this.#buf(m.index, 16);
    const s = this.#scatter(m);
    this.bSeed = this.#buf(s.strands); this.bCSeed = this.#buf(s.clumps);
    this.nGuard = s.n - s.nUnder; this.nClump = s.clumps.length / 6;
    const skin = m.groups.find(g => g.name === 'skin') ?? { start: 0, count: m.index.length }; this.bSkin = this.#buf(Uint32Array.from(new Set(m.index.subarray(skin.start, skin.start + skin.count)))); this.nSkin = this.bSkin.size / 4;
    this.bClump = d.createBuffer({ size: this.nClump * 48, usage: 128 }); this.bStrand = d.createBuffer({ size: s.n * 64, usage: 128 | 4 }); this.bCoat = d.createBuffer({ size: n * 16, usage: 128 }); this.nVertex = n; this.bMarks = d.createBuffer({ size: n * 4 * MAX_MARKS, usage: 128 | 8 }); this.sentMarks = [];
    this.meshBuffers = [this.bPos, this.bNrm, this.bGrm, this.bFix, this.bIdx, this.bSeed, this.bCSeed, this.bClump, this.bStrand, this.bCoat, this.bSkin, this.bMarks];
    const grow = (entryPoint, constants) => d.createComputePipelineAsync({ layout: 'auto', compute: { module: this.growModule, entryPoint, constants } });
    [this.cSkin, this.cClump, this.cStrand] = await Promise.all([grow('skinPass'), grow('clumpPass'), grow('strandPass', { GUARD_START: s.nUnder })]);
    const bg = (p, list) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(list).map(([b, r]) => ({ binding: +b, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
    const mesh = { 0: this.ubo, 1: this.bPos, 2: this.bNrm, 3: this.bGrm, 4: this.bFix }, light = { 8: this.keyMap, 9: this.rimMap }, st = { 0: this.ubo, 1: this.bStrand }, seen = { 2: this.bSeen }, lie = { 8: this.vField, 9: this.scatter[11] }, marks = { 12: this.bMarks, 13: this.shapes.createView({ dimension: '2d-array' }), 14: this.markSmp };
    this.bindMesh = () => { this.g.sift = bg(this.cSift, { ...st, 2: this.bSeen, 3: this.bArgs, 4: this.vBody }); };
    this.g = {
      splat: bg(this.cSplat, { 0: this.bBox, 1: this.bPos, 3: this.bSkin, 4: this.bCells[0] }), spread: this.cSpread.map((p, i) => bg(p, { 0: this.bBox, 1: this.bPos, 4: this.bCells[i & 1], 5: this.bCells[1 - (i & 1)] })),
      settle: bg(this.cSettleField, { 0: this.bBox, 1: this.bPos, 2: this.bNrm, 4: this.bCells[1], 6: this.vField }),
      clump: bg(this.cClump, { ...mesh, 5: this.bCSeed, 6: this.bClump, ...lie }), strand: bg(this.cStrand, { ...mesh, 5: this.bSeed, 6: this.bClump, 7: this.bStrand, ...lie, ...marks }),
      under: bg(this.pUnder, { ...st, ...seen, ...light, ...this.scatter }), guard: bg(this.pGuard, { ...st, ...seen, ...light, ...this.scatter }), stage: bg(this.pStage, { 0: this.ubo, ...light }),
      tally: bg(this.cTally, { 2: this.bSeen, 3: this.bArgs }), depth: bg(this.pDepth, { 0: this.ubo, 1: this.bPos }), skin: bg(this.cSkin, { 0: this.ubo, 1: this.bPos, 2: this.bNrm, 4: this.bFix, 7: this.bCoat }), down: bg(this.pDown, { ...mesh, 5: this.bCoat, ...light, ...this.scatter }),
      body: bg(this.pBody, { 0: this.ubo, 1: this.bPos, 2: this.bNrm, 4: this.bFix, ...light }),
      sUnder: this.sUnder.map(p => bg(p, st)), sGuard: this.sGuard.map(p => bg(p, st)), sBody: this.sBody.map(p => bg(p, { 0: this.ubo, 1: this.bPos })),
    };
    this.bindMarks = () => { this.g.downMarked = bg(this.pDownMarked, { ...mesh, 5: this.bCoat, ...light, ...this.scatter, ...marks }); this.g.bodyMarked = bg(this.pBodyMarked, { 0: this.ubo, 1: this.bPos, 2: this.bNrm, 4: this.bFix, ...light, ...marks }); };
    if (this.pDownMarked) this.bindMarks(); if (this.marks.length) this.#sendMarks();
    if (this.vBody) this.bindMesh();
    this.#bounds(m.position); this.invalidate();
  }
  // New shape, same topology. Arrays are in the same layout as in setMesh; groom may be left out.
  updateMesh(position, normal, groom) {
    const q = this.device.queue; q.writeBuffer(this.bPos, 0, position); q.writeBuffer(this.bNrm, 0, normal); if (groom) q.writeBuffer(this.bGrm, 0, groom);
    this.#bounds(position); this.invalidate();
  }
  #bounds(p) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < p.length; i += 4) for (let c = 0; c < 3; c++) { if (p[i + c] < lo[c]) lo[c] = p[i + c]; if (p[i + c] > hi[c]) hi[c] = p[i + c]; }
    this.bounds = { lo, hi, mid: lo.map((v, i) => (v + hi[i]) / 2), r: Math.hypot(...sub(hi, lo)) / 2 };
    const D = [FIELD.x, FIELD.y, FIELD.z], cell = Math.max(...D.map((n, i) => (hi[i] - lo[i]) / (n - 8))); // four cells to spare on each side
    this.box = [...D.map((n, i) => (lo[i] + hi[i] - n * cell) / 2), cell]; this.device.queue.writeBuffer(this.bBox, 0, new Float32Array(this.box)); this.fieldOld = true;
  }

  // Place hair roots and clump centres on the skin, once per topology.
  #scatter(m) {
    const rand = rng(7), skin = m.groups.find(g => g.name === 'skin') ?? { start: 0, count: m.index.length }, T = skin.count / 3, I = m.index, Q = m.rest, N = m.normal, G = m.groom;
    const cumA = new Float64Array(T), cumW = new Float64Array(T); let A = 0, W = 0;
    for (let t = 0; t < T; t++) {
      const [a, b, c] = [0, 1, 2].map(k => I[skin.start + t * 3 + k] * 4);
      const u = [Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]], v = [Q[c] - Q[a], Q[c + 1] - Q[a + 1], Q[c + 2] - Q[a + 2]];
      const bare = (m.regionsC[a + 3] + m.regionsC[b + 3] + m.regionsC[c + 3]) / 765, len = (G[a + 3] + G[b + 3] + G[c + 3]) / 3;
      const area = Math.hypot(...cross(u, v)) / 2 * (bare > .98 || len < .001 ? 0 : 1);
      A += area; W += area * Math.min(5, Math.max(.75, .075 / Math.max(len, .004)) * (1 - 1.2 * Math.min(0, m.position[a + 3], m.position[b + 3], m.position[c + 3]))); cumA[t] = A; cumW[t] = W; // short fur needs more, finer hairs, and the tuft in an ear is thick
    }
    const put = (cum, total, count, shuffle) => { // even spacing along the area, then a random order so any prefix covers the whole body
      const out = new Uint32Array(count * 6), order = Uint32Array.from({ length: count }, (_, i) => i);
      if (shuffle) for (let i = count - 1; i > 0; i--) { const j = rand() * (i + 1) | 0; const o = order[i]; order[i] = order[j]; order[j] = o; }
      let t = 0;
      for (let i = 0; i < count; i++) {
        const x = (i + rand()) / count * total; while (t < T - 1 && cum[t] < x) t++;
        let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const o = order[i] * 6; for (let k = 0; k < 3; k++) out[o + k] = I[skin.start + t * 3 + k];
        out[o + 3] = Math.round(u * 65535) | Math.round(v * 65535) << 16; out[o + 4] = out[o + 5] = 0xffffffff;
      }
      return out;
    };
    const n = this.nStrands, nUnder = this.nUnder;
    const big = Math.max(1, Math.round(W / .0021)), small = Math.max(1, Math.round(W / .00021));
    const clumps = put(cumW, W, big + small, true); // first `big` are locks, the rest are wisps
    const strands = new Uint32Array(n * 6); strands.set(put(cumW, W, nUnder, true)); strands.set(put(cumW, W, n - nUnder, true), nUnder * 6);
    const where = (S, i, F, o) => { const e = i * 6, u = (S[e + 3] & 65535) / 65535, v = (S[e + 3] >>> 16) / 65535; for (let c = 0; c < 3; c++) o[c] = F[S[e] * 4 + c] * (1 - u - v) + F[S[e + 1] * 4 + c] * u + F[S[e + 2] * 4 + c] * v; return o; };
    const near = (from, to, cell, slot) => { // nearest clump centre on the same side of the body
      const key = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, map = new Map(), P = new Float32Array((to - from) * 6), a = [0, 0, 0], b = [0, 0, 0];
      for (let i = from; i < to; i++) { where(clumps, i, Q, a); where(clumps, i, N, b); P.set(a, (i - from) * 6); P.set(b, (i - from) * 6 + 3); const k = key(...a.map(v => Math.floor(v / cell))); const l = map.get(k); l ? l.push(i) : map.set(k, [i]); }
      for (let s = 0; s < n; s++) {
        where(strands, s, Q, a); where(strands, s, N, b); let best = 1e9, id = 0xffffffff; const x = Math.floor(a[0] / cell), y = Math.floor(a[1] / cell), z = Math.floor(a[2] / cell);
        for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const l = map.get(key(x + i, y + j, z + k)); if (l) for (const c of l) {
          const o = (c - from) * 6, dn = P[o + 3] * b[0] + P[o + 4] * b[1] + P[o + 5] * b[2]; if (dn < .35) continue;
          const e = ((P[o] - a[0]) ** 2 + (P[o + 1] - a[1]) ** 2 + (P[o + 2] - a[2]) ** 2) * (3 - 2 * dn); if (e < best) { best = e; id = c; } } }
        strands[s * 6 + slot] = id;
      }
    };
    near(0, big, .06, 4); near(big, big + small, .02, 5);
    return { strands, clumps, n, nUnder };
  }

  // Scars and paint, as MarkMaps.draw in marks.js gives them. Resolves once the shaders they need are ready.
  async setMarks(list) {
    this.marks = list.slice(0, MAX_MARKS); if (this.mesh) this.#sendMarks(); this.invalidate(); if (!list.length || this.pDownMarked) return;
    this.making ??= this.withMarks(); const [d, b] = await this.making; if (this.pDownMarked) return; this.pDownMarked = d; this.pBodyMarked = b; if (this.mesh) this.bindMarks(); this.invalidate();
  }
  #sendMarks() {
    const q = this.device.queue, n = this.nVertex * 4;
    this.marks.forEach((m, i) => {
      if (!this.baked.has(m.layer)) { this.baked.add(m.layer); q.writeTexture({ texture: this.shapes, origin: [0, 0, m.layer] }, bakeShape(SHAPE_IDS[m.layer]), { bytesPerRow: FIELD_SIZE }, [FIELD_SIZE, FIELD_SIZE]); }
      if (this.sentMarks[i] !== m.key) { this.sentMarks[i] = m.key; q.writeBuffer(this.bMarks, i * n, m.map); }
    });
  }
  set(patch) { Object.assign(this.settings, patch); this.invalidate(); }
  invalidate() { this.dirty = true; this.accum = 0; }
  moved() { this.accum = 0; }

  #uniforms(time, quality) {
    const s = this.settings, u = this.u, c = this.camera, w = this.canvas.width, h = this.canvas.height, E = ENVIRONMENTS[s.env], b = this.bounds, f = this.accum;
    const halton = (i, b) => { let r = 0, k = 1; while (i > 0) { k /= b; r += k * (i % b); i = Math.floor(i / b); } return r; };
    const P = persp(c.fov, w / h, .05, 40), jx = f ? halton(f, 2) - .5 : 0, jy = f ? halton(f, 3) - .5 : 0; P[8] = jx * 2 / w - (c.shift?.[0] ?? 0); P[9] = jy * 2 / h - (c.shift?.[1] ?? 0); // shift slides the picture, in half screens
    const vp = mul(P, look(c.eye, c.at)), kd = direction(s.keyAz, s.keyEl), rd = direction(s.rimAz, s.rimEl), R = b.r + .22 * s.length * Math.max(1, s.mane), L = d => mul(ortho(R, 2 * R), look(b.mid.map((v, i) => v + d[i] * R), b.mid));
    u.set(vp, 0); u.set(invert(vp), 16); u.set(L(kd), 32); u.set(L(rd), 48);
    let o = 64; const v = (...a) => { u.set(a, o); o += 4; }, ep = s.envPower, x = (a, k, w = 0) => v(a[0] * k, a[1] * k, a[2] * k, w);
    v(...c.eye, 2 * Math.tan(c.fov / 2) / h); v(time, s.wind, f, .003 + s.keySoft * .035);
    v(s.length, s.clumping, s.lift, s.curl); v(s.thickness, s.undercoat, s.droop, s.mane); v(s.roughness, s.sheen, s.glow, quality ** -.5);
    v(...kd, 0); x(lin(s.keyColor), s.keyPower); v(...rd, 0); x(lin(s.rimColor), s.rimPower);
    x(E.top, ep); x(E.mid, ep); x(E.low, ep); v(...direction(E.at[0] + s.envTurn, E.at[1]), E.at[2]); x(E.glow, ep);
    const bk = .35 + .65 * Math.min(ep, 2); x(E.bg0, bk); x(E.bg1, bk); x(E.floor, 1);
    for (const k of ['base', 'mark', 'paleColor', 'under', 'eye']) x(lin(s[k]), 1);
    v(Math.max(0, PATTERNS.indexOf(s.pattern)), s.strength, s.scale, s.softness); v(s.seed, s.pale, s.variation, .017 * Math.sqrt(Math.max(.3, s.length)) / (.45 + .7 * s.density));
    v(2 * R, 2 * R, 2.6 * Math.max(.6, .8 / Math.max(.25, quality)), 0);
    // hairs up to 15% out of round; the paper's section 5.2.3 turns that into a refraction index
    const a2 = (1 - .15 * s.glints) ** 2, e1 = 2 * .55 * a2 - 1.55 + 2, e2 = 2 * .55 / a2 - 1.55 + 2;
    v(s.warmth, s.earGlow, 0, 0); v(s.tilt * Math.PI / 180, s.second, (e1 + e2) / 2 - 1.55, (e1 - e2) / 2);
    const share = Math.min(1, s.density) * quality; const away = Math.hypot(...sub(c.eye, c.at));
    this.layers = share > .01 ? Math.max(1, Math.round((1 + 5 * quality) * Math.min(1, Math.max(.5, 2.4 / away * h / 900)))) : 0;
    v(P[0], P[5], this.nUnder * share, this.nGuard * share); v(this.layers, share / Math.max(quality, .01), s.drape, this.marks.length); v(...this.box);
    for (const m of this.marks) { v(m.layer, m.size, +m.band + 2 * m.scar, m.age); v(m.cos, m.sin, ...m.shift); x(lin(m.color), 1, m.strength); }
    this.device.queue.writeBuffer(this.ubo, 0, u);
    // exposure settles within half a second, and in time for the last frame of a view that rests
    const dt = Math.max(0, time - (this.lastTime ?? time)); this.lastTime = time; const curve = CURVES[s.curve] ?? CURVES.tony; if (this.snap || this.lastCurve !== curve) this.device.queue.writeBuffer(this.bExposure, 0, new Float32Array(4)); this.snap = false; this.lastCurve = curve;
    this.device.queue.writeBuffer(this.postUbo, 0, new Float32Array([s.exposure, 1, this.hdr ? HDR_TOP : 1, curve.id, s.auto, Math.max(.12, 1 - Math.exp(-6 * dt)), curve.goal, curve.lift]));
  }
  #targets() {
    const w = this.canvas.width, h = this.canvas.height; if (this.tw === w && this.th === h) return;
    for (const t of this.tex ?? []) t.destroy(); this.tw = w; this.th = h; this.accum = 0;
    const t = (format, usage, sampleCount = 1) => this.device.createTexture({ size: [w, h], format, usage, sampleCount });
    this.tex = [t('rgba16float', 16, SAMPLES), t('depth32float', 16, SAMPLES), t('rgba16float', 20), t('rgba16float', 20)];
    const half = this.device.createTexture({ size: [Math.ceil(w / 2), Math.ceil(h / 2)], format: 'depth32float', usage: 20 }); this.tex.push(half); this.vBody = half.createView(); this.bindMesh();
    [this.vMs, this.vZ, this.vOne, this.vAcc] = this.tex.map(t => t.createView());
    this.gAcc = this.device.createBindGroup({ layout: this.pAcc.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.vOne }] });
    const bind = (p, ...b) => this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: b.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
    this.gShow = bind(this.pShow, [0, this.vAcc], [1, this.postUbo], [2, this.bExposure], [3, this.vTony], [4, this.scatter[11]]);
    this.gMeasure = bind(this.cMeasure, [0, this.vAcc], [2, this.bBins]); this.gSettle = bind(this.cSettle, [1, this.postUbo], [2, this.bBins], [3, this.bExposure]);
  }

  // Draw one frame. quality 0..1 scales the share of hairs drawn; hairs get wider to keep coverage.
  // Calling render() again without changes blends frames together, so a still view sharpens over time.
  render(time = 0, quality = 1) {
    if (this.dead || !this.mesh) return;
    this.#targets(); if (this.settings.wind > 0) this.accum = 0;
    if (this.lastQuality !== quality) { this.dirty = true; this.accum = 0; this.lastQuality = quality; }
    this.#uniforms(time, quality);
    const e = this.device.createCommandEncoder(), share = Math.min(1, this.settings.density) * quality, busy = this.timing && !this.reading;
    const uB = Math.max(1, Math.round(this.nUnder / BATCH * share)), gB = Math.max(1, Math.round(this.nGuard / BATCH * share)), g0 = this.nUnder / BATCH, skin = this.mesh.groups.find(g => g.name === 'skin') ?? { start: 0, count: this.mesh.index.length };
    if (this.fieldOld && this.settings.drape > 0) {
      e.clearBuffer(this.bCells[0]); this.fieldOld = false; const p = e.beginComputePass(), go = (pipe, group, ...n) => { p.setPipeline(pipe); p.setBindGroup(0, group); p.dispatchWorkgroups(...n); }, n = [FIELD.x / 4, FIELD.y / 4, FIELD.z / 4];
      go(this.cSplat, this.g.splat, Math.ceil(this.nSkin / 64)); this.cSpread.forEach((c, i) => go(c, this.g.spread[i], ...n)); go(this.cSettleField, this.g.settle, ...n); p.end();
    }
    if (this.dirty) {
      const p = e.beginComputePass(), k = Math.ceil((this.nUnder + this.nGuard) / 64);
      p.setPipeline(this.cClump); p.setBindGroup(0, this.g.clump); p.dispatchWorkgroups(Math.ceil(this.nClump / 64));
      p.setPipeline(this.cSkin); p.setBindGroup(0, this.g.skin); p.dispatchWorkgroups(Math.ceil(this.nVertex / 64));
      p.setPipeline(this.cStrand); p.setBindGroup(0, this.g.strand); p.dispatchWorkgroups(k); p.end();
      [this.keyMap, this.rimMap].forEach((view, i) => {
        const p = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setPipeline(this.sBody[i]); p.setBindGroup(0, this.g.sBody[i]); p.setIndexBuffer(this.bIdx, 'uint32'); p.drawIndexed(this.mesh.index.length);
        p.setPipeline(this.sUnder[i]); p.setBindGroup(0, this.g.sUnder[i]); p.setIndexBuffer(this.ib[2], 'uint16'); p.drawIndexed(this.ib[2].n, Math.ceil(uB * .3));
        p.setPipeline(this.sGuard[i]); p.setBindGroup(0, this.g.sGuard[i]); p.setIndexBuffer(this.ib[3], 'uint16'); p.drawIndexed(this.ib[3].n, Math.ceil(gB * .3), 0, 0, g0); p.end();
      });
      this.dirty = false;
    }
    if (!this.accum) { // the camera or the fur changed: choose the strands to draw again
      const list = i => [0, 0, this.ib[i].n, 0, 0, 0, 0, 0];
      this.device.queue.writeBuffer(this.bArgs, 0, new Uint32Array([...list(0), ...list(1)]));
      const z = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.vBody, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      z.setPipeline(this.pDepth); z.setBindGroup(0, this.g.depth); z.setIndexBuffer(this.bIdx, 'uint32'); z.drawIndexed(skin.count, 1, skin.start); z.end();
      const c = e.beginComputePass(); c.setPipeline(this.cSift); c.setBindGroup(0, this.g.sift); c.dispatchWorkgroups(Math.ceil(this.nStrands / 64));
      c.setPipeline(this.cTally); c.setBindGroup(0, this.g.tally); c.dispatchWorkgroups(1); c.end();
      if (!this.counting) e.copyBufferToBuffer(this.bArgs, 0, this.bCount, 0, 64);
    }
    const p = e.beginRenderPass({ colorAttachments: [{ view: this.vMs, resolveTarget: this.vOne, loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: this.vZ, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' }, timestampWrites: busy ? { querySet: this.qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } : undefined });
    const marked = this.marks.length && this.pDownMarked; p.setPipeline(marked ? this.pBodyMarked : this.pBody); p.setBindGroup(0, marked ? this.g.bodyMarked : this.g.body); p.setIndexBuffer(this.bIdx, 'uint32');
    for (const g of this.mesh.groups) if (g.count) p.drawIndexed(g.count, 1, g.start, 0, MATERIALS[g.name] ?? 0);
    p.setPipeline(this.pGuard); p.setBindGroup(0, this.g.guard); p.setIndexBuffer(this.ib[1], 'uint16'); p.drawIndexedIndirect(this.bArgs, 40);
    p.setPipeline(this.pUnder); p.setBindGroup(0, this.g.under); p.setIndexBuffer(this.ib[0], 'uint16'); p.drawIndexedIndirect(this.bArgs, 8);
    if (this.layers) { p.setPipeline(marked ? this.pDownMarked : this.pDown); p.setBindGroup(0, marked ? this.g.downMarked : this.g.down); p.setIndexBuffer(this.bIdx, 'uint32'); p.drawIndexed(skin.count, this.layers, skin.start); }
    p.setPipeline(this.pStage); p.setBindGroup(0, this.g.stage); p.draw(3); p.end();
    const a = e.beginRenderPass({ colorAttachments: [{ view: this.vAcc, loadOp: this.accum ? 'load' : 'clear', storeOp: 'store' }] }), k = 1 / (this.accum + 1);
    a.setPipeline(this.pAcc); a.setBindGroup(0, this.gAcc); a.setBlendConstant([k, k, k, k]); a.draw(3); a.end();
    const m = e.beginComputePass(); m.setPipeline(this.cMeasure); m.setBindGroup(0, this.gMeasure); m.dispatchWorkgroups(16, 16); m.setPipeline(this.cSettle); m.setBindGroup(0, this.gSettle); m.dispatchWorkgroups(1); m.end();
    const s = e.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] });
    s.setPipeline(this.pShow); s.setBindGroup(0, this.gShow); s.draw(3); s.end();
    if (busy) { e.resolveQuerySet(this.qs, 0, 2, this.qb, 0); e.copyBufferToBuffer(this.qb, 0, this.qr, 0, 16); }
    const count = !this.accum && !this.counting; this.device.queue.submit([e.finish()]); this.accum++;
    if (count) { this.counting = true; this.bCount.mapAsync(1).then(() => { const n = new Uint32Array(this.bCount.getMappedRange()); this.drawn = (n[1] + n[9]) * FINE; this.bCount.unmap(); this.counting = false; }, () => {}); }
    if (busy) { this.reading = true; this.qr.mapAsync(1).then(() => { const t = new BigUint64Array(this.qr.getMappedRange()); this.gpuMs = Number(t[1] - t[0]) / 1e6; this.qr.unmap(); this.reading = false; }, () => {}); }
  }
  // Highlights brighter than normal white, on screens and browsers that offer it. Returns whether it is on.
  async setHdr(on) {
    const plain = navigator.gpu.getPreferredCanvasFormat(), set = (format, mode) => this.ctx.configure({ device: this.device, format, alphaMode: 'opaque', toneMapping: { mode } });
    let format = on ? 'rgba16float' : plain; const show = await this.showIn(format);
    set(format, on ? 'extended' : 'standard');
    if (on && this.ctx.getConfiguration?.()?.toneMapping?.mode !== 'extended') { set(this.format, 'standard'); return this.hdr; } // an older browser would clip the highlights
    this.format = format; this.pShow = show; this.hdr = on; this.tw = 0; return on;
  }
  destroy() { this.device.destroy(); }
}
