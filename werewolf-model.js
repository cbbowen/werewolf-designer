// Werewolf base model: loads werewolf.bin, applies the body and face sliders, and exposes the
// deformed mesh to any renderer. No rendering happens here. See README.md for the full contract.
//
// Space: metres, right handed, Y up, face toward +Z, the creature's left is +X, feet at y = 0.
// Topology and vertex order never change; sliders rewrite position, normal and groom only.

import { POSES, POSE_GROUPS, REST, solve, blend, bones, quatOf, bakeFingers, curlFingers } from './pose.js';
import { makePaws } from './hands.js';
export { POSES, POSE_GROUPS };

// ---------------------------------------------------------------- sliders
// unit '%' sliders run -1..1 around the sculpted default; the rest say what they are.
const S = (id, label, group, tab, lo = 'less', hi = 'more', min = -1, max = 1, def = 0) => ({ id, label, group, tab, lo, hi, min, max, def });
export const PARAMS = [
  S('height', 'Height', 'Build', 'body', 'shorter', 'taller'),
  S('hunch', 'Hunch', 'Build', 'body', 'upright', 'hunched'),
  S('headSize', 'Head size', 'Build', 'body', 'smaller', 'larger'),
  S('neck', 'Neck thickness', 'Build', 'body', 'slim', 'bull neck'),
  S('neckLength', 'Neck length', 'Build', 'body', 'shorter', 'longer'),
  S('shoulders', 'Shoulder width', 'Torso', 'body', 'narrow', 'broad'),
  S('chest', 'Chest', 'Torso', 'body', 'lean', 'barrel'),
  S('waist', 'Waist', 'Torso', 'body', 'cinched', 'thick'),
  S('belly', 'Belly', 'Torso', 'body', 'flat', 'heavy'),
  S('hips', 'Hips', 'Torso', 'body', 'narrow', 'wide'),
  S('armLength', 'Arm length', 'Arms', 'body', 'short', 'long'),
  S('upperArm', 'Upper arm', 'Arms', 'body', 'lean', 'massive'),
  S('forearm', 'Forearm', 'Arms', 'body', 'lean', 'massive'),
  S('hands', 'Hands', 'Arms', 'body', 'small', 'large'),
  S('claws', 'Claws', 'Arms', 'body', 'short', 'long'),
  S('legLength', 'Leg length', 'Legs and tail', 'body', 'short', 'long'),
  S('thighs', 'Thighs', 'Legs and tail', 'body', 'lean', 'massive'),
  S('calves', 'Lower legs', 'Legs and tail', 'body', 'lean', 'massive'),
  S('feet', 'Feet', 'Legs and tail', 'body', 'small', 'large'),
  S('tailLength', 'Tail length', 'Legs and tail', 'body', 'short', 'long'),
  S('tailBulk', 'Tail fullness', 'Legs and tail', 'body', 'thin', 'bushy'),

  S('muzzleLength', 'Muzzle length', 'Muzzle', 'face', 'short', 'long'),
  S('muzzleWidth', 'Muzzle width', 'Muzzle', 'face', 'narrow', 'broad'),
  S('muzzleDepth', 'Muzzle depth', 'Muzzle', 'face', 'shallow', 'deep'),
  S('bridge', 'Nose bridge', 'Muzzle', 'face', 'dished', 'arched'),
  S('nose', 'Nose', 'Muzzle', 'face', 'small', 'large'),
  S('jawOpen', 'Mouth', 'Jaw', 'face', 'closed', 'open', 0, 1, 0.12),
  S('jawWidth', 'Jaw', 'Jaw', 'face', 'slim', 'heavy'),
  S('cheeks', 'Cheekbones', 'Jaw', 'face', 'flat', 'wide'),
  S('fangs', 'Fangs', 'Jaw', 'face', 'short', 'long'),
  S('tusks', 'Lower fangs', 'Jaw', 'face', 'hidden', 'tusks'),
  S('brow', 'Brow ridge', 'Brow and eyes', 'face', 'smooth', 'heavy'),
  S('browAngle', 'Brow angle', 'Brow and eyes', 'face', 'soft', 'fierce'),
  S('eyeSize', 'Eye size', 'Brow and eyes', 'face', 'small', 'large'),
  S('eyeSpacing', 'Eye spacing', 'Brow and eyes', 'face', 'close', 'wide'),
  S('eyeSlant', 'Eye slant', 'Brow and eyes', 'face', 'level', 'slanted'),
  S('eyeOpen', 'Eyelids', 'Brow and eyes', 'face', 'narrowed', 'wide'),
  S('earSize', 'Ear size', 'Ears', 'face', 'small', 'large'),
  S('earSplay', 'Ear spread', 'Ears', 'face', 'upright', 'out to sides'),
  S('earBack', 'Ear direction', 'Ears', 'face', 'forward', 'pinned back'),
];
// Where slider zero sits relative to the raw sculpt: heavier up top and a shorter, deeper muzzle.
const BASE = { shoulders: -.54, chest: -.01, upperArm: .60, forearm: .55, neck: .45, hands: .40, thighs: .45, calves: .40, feet: .35, waist: -.45, belly: .2875, muzzleLength: -.34, muzzleDepth: .30, muzzleWidth: .15, jawWidth: .25 };
const REACH = { muzzleLength: 1.25, shoulders: 1.2, chest: 1.2, upperArm: 1.3, forearm: 1.3 }; // how far past the sculpt a slider end goes
const LOW = { belly: 0 }; // where the low end lies, if not as far down as up
const base = (k, v, mid = BASE, low = LOW) => { const b = mid[k] || 0, e = REACH[k] || 1.15; return v < 0 ? b + v * (b - (low[k] ?? -e)) : b + v * (e - b); };
export const DEFAULTS = Object.fromEntries(PARAMS.map(p => [p.id, p.def]));

// ---------------------------------------------------------------- small math (rows of a 3x3)
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const sst = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
const app = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };  // + tips the top toward +Z
const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const diag = (x, y, z) => [x, 0, 0, 0, y, 0, 0, 0, z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// scale 'len' along unit axis a, 'g' across it
const axial = (a, len, g) => { const d = len - g, o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = d * a[r] * a[c] + (r === c ? g : 0); return o; };
// slider value -> scale factor that is symmetric in ratio: -1 gives 1/(1+lo), +1 gives 1+hi
const sc = (v, lo, hi) => v < 0 ? 1 / (1 - v * lo) : 1 + v * hi;

// ---------------------------------------------------------------- rig constants (must match sculpt/sdf.h)
const JOINT = {
  pelvis: [0, 1.14, -.06], spine: [0, 1.27, -.06], chest: [0, 1.50, -.05], neck: [0, 1.92, .06], head: [0, 2.10, .24], jaw: [0, 2.055, .315],
  tail1: [0, 1.15, -.20], tail2: [0, .95, -.42], tail3: [0, .70, -.55],
  clavicle: [.10, 1.88, -.02], upperArm: [.37, 1.83, -.03], forearm: [.565, 1.45, -.10], hand: [.64, 1.07, .06],
  thigh: [.175, 1.09, -.04], shin: [.262, .71, .12], metatarsus: [.272, .33, -.20], foot: [.282, .09, -.03],
};
const PARENT = { spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', tail1: 'pelvis', tail2: 'tail1', tail3: 'tail2',
  clavicle: 'chest', upperArm: 'clavicle', forearm: 'upperArm', hand: 'forearm', thigh: 'pelvis', shin: 'thigh', metatarsus: 'shin', foot: 'metatarsus' };
const ORDER = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'tail1', 'tail2', 'tail3', 'clavicle', 'upperArm', 'forearm', 'hand', 'thigh', 'shin', 'metatarsus', 'foot'];
const HEAD_O = [0, 2.155, .30], HEAD_S = 1.28, HP = .20, HC = Math.cos(HP), HN = Math.sin(HP);
export const toHead = (x, y, z) => { const a = (y - HEAD_O[1]) / HEAD_S, b = (z - HEAD_O[2]) / HEAD_S; return [x / HEAD_S, a * HC + b * HN, -a * HN + b * HC]; };
const EYE = [.0465, .0250, .0835], EYE_R = .0142, GAZE = nrm([.42, .02, 1]);
const EAR = [.064, .054, -.044], EAR_UP = nrm([.46, 1, -.26]);
// ear frame of the sculpt: across the blade, and out of its open face
const EAR_FWD = (() => { const f = nrm([.62, 0, 1]), d = f[0] * EAR_UP[0] + f[1] * EAR_UP[1] + f[2] * EAR_UP[2]; return nrm(f.map((v, k) => v - EAR_UP[k] * d)); })();
const EAR_SIDE = [EAR_UP[1] * EAR_FWD[2] - EAR_UP[2] * EAR_FWD[1], EAR_UP[2] * EAR_FWD[0] - EAR_UP[0] * EAR_FWD[2], EAR_UP[0] * EAR_FWD[1] - EAR_UP[1] * EAR_FWD[0]];

// Designs saved by an older version measured some sliders from another default. Same shape, new numbers.
export const VERSION = 3;
const MOVED = [[2, { shoulders: .45, chest: .50 }], [3, { waist: .25, belly: null }]]; // the version that moved them, and where their middle was before; the belly slider once ran from flat up
export function upgrade(body, version) {
  const out = { ...body };
  for (const [v, old] of MOVED) if (!(version >= v)) for (const k in old) {
    const s = Number.isFinite(body[k]) ? body[k] : 0, e = REACH[k] || 1.15, o = old[k], x = o === null ? s * e : o + s * (s < 0 ? e + o : e - o), d = x - BASE[k];
    out[k] = cl(Math.round(d / (d < 0 ? BASE[k] - (LOW[k] ?? -e) : e - BASE[k]) * 100) / 100, -1, 1) || 0;
  }
  return out;
}

export class WerewolfModel {
  static async load(url = 'werewolf.bin', onProgress) {
    const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
    if (!r.body || !onProgress) return new WerewolfModel(await r.arrayBuffer());
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onProgress(n); }
    const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return new WerewolfModel(all.buffer);
  }

  constructor(buffer) {
    const jl = new DataView(buffer).getUint32(0, true), H = this.header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, jl)));
    const T = { '<f4': Float32Array, '<u4': Uint32Array, '<u2': Uint16Array, '<i2': Int16Array, '|u1': Uint8Array };
    const raw = {}; for (const [k, a] of Object.entries(H.arrays)) raw[k] = new T[a.type](buffer, 4 + jl + a.offset, a.length);
    this._fileCount = H.vertexCount; this._paws = makePaws(raw, H); // adds vertices
    const n = this.vertexCount = H.vertexCount; this.indexCount = H.indexCount; this.groups = H.groups; this.regionNames = H.regionNames;
    const A = this.arrays = { position: new Float32Array(n * 4), normal: new Float32Array(n * 4), groom: new Float32Array(n * 4), rest: new Float32Array(n * 4),
      uv: new Float32Array(n * 2), regionsA: new Uint8Array(n * 4), regionsB: new Uint8Array(n * 4), regionsC: new Uint8Array(n * 4), regionsD: new Uint8Array(n * 4), index: raw.index };
    this.part = raw.part; this.weld = raw.weld; this._bi = raw.bones; this._bw = raw.weights;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) A.rest[i * 4 + k] = raw.rest[i * 3 + k];
      A.uv[i * 2] = raw.uv[i * 2] / 65535; A.uv[i * 2 + 1] = raw.uv[i * 2 + 1] / 65535;
      for (let k = 0; k < 4; k++) { A.regionsA[i * 4 + k] = raw.regions[i * 16 + k]; A.regionsB[i * 4 + k] = raw.regions[i * 16 + 4 + k]; A.regionsC[i * 4 + k] = raw.regions[i * 16 + 8 + k]; A.regionsD[i * 4 + k] = raw.regions[i * 16 + 12 + k]; }
      A.normal[i * 4 + 3] = raw.ao[i] / 255; A.groom[i * 4 + 3] = raw.furLength[i] / 1000; A.position[i * 4 + 3] = 0;
    }
    this.params = { ...DEFAULTS }; this._eff = {}; this.version = 0; this._dirty = true; this._morphed = new Float32Array(n * 3); this._wn = new Float32Array(H.weldCount * 3);
    this.pose = 'stand'; this.flipped = false; this._mix = 1; this._from = this._now = REST; this._t = new Float32Array(n * 3);
    const bn = i => { let w = 0; for (let k = i * 6; k < i * 6 + 6; k++) if (raw.bones[k] === 12 || raw.bones[k] === 20) w += raw.weights[k]; return w > 60; }; this._fingers = bakeFingers(A.rest, n, bn);
    const on = (...b) => { const o = []; for (let i = 0; i < n; i++) { let w = 0; for (let k = i * 6; k < i * 6 + 6; k++) if (b.includes(raw.bones[k])) w += raw.weights[k]; if (w > 200) o.push(i); } return Uint32Array.from(o); };
    this._soles = on(16, 24).filter(i => !raw.part[i]); this._palms = [on(12), on(20)]; this._by = Array.from({ length: 25 }, () => []); for (let i = 0; i < n; i++) if (!raw.part[i] || raw.bones[i * 6] >= 9) this._by[raw.bones[i * 6]].push(i); // vertices by the bone that moves them most
    this._bakeHead(); this._bakeGroom(raw.groom); this._canon = A.rest; this._own = { rest: A.rest, joints: JOINT, hand: 1, tail: 1, middle: BASE, low: LOW }; this.base = this._own; this.tufts = { fluff: 1, chest: 0, trail: 0, pits: 0, ears: 1 }; this.update(); this._bakeTufts(); this._bakeEars(); this._earFur(1); this._dirty = true; this.update();
  }

  /** Read another base model: the same vertices in other places, with its own joints (see README.md). */
  readBase(buffer) {
    const l = new DataView(buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, l))), n = this._fileCount; if (H.format !== 'werewolf-shape' || H.vertexCount !== n) throw new Error('That base model does not fit this version of the designer');
    const q = new Uint16Array(buffer, 4 + l, n * 3), rest = new Float32Array(this.vertexCount * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) rest[i * 4 + k] = H.lo[k] + q[i * 3 + k] / 65535 * (H.hi[k] - H.lo[k]);
    this._paws(rest, H.hand);
    return { rest, joints: H.joints, hand: H.hand, tail: H.tail, middle: H.middle, low: H.low };
  }
  /** Switch to a base model from readBase, or back to the sculpted one with null. arrays.rest changes too, so give the renderer the mesh again. */
  setBase(b) { b ??= this._own; if (b === this.base) return this; this.base = b; this.arrays.rest = b.rest; this._dirty = true; return this; }

  /** Merge slider values. Unknown keys are ignored and values are clamped to each slider's range. */
  set(values) { for (const p of PARAMS) if (p.id in values && Number.isFinite(+values[p.id])) { const v = cl(+values[p.id], p.min, p.max); if (v !== this.params[p.id]) { this.params[p.id] = v; this._dirty = true; } } return this; }

  /** Change pose. Call mixPose(t) with t from 0 to 1 to move there; without glide it is there at once. */
  setPose(name, flipped = false, glide = false) {
    if (!Object.hasOwn(POSES, name)) name = 'stand'; if (name === this.pose && flipped === this.flipped) return this;
    this._from = this._now; this._mix = glide ? 0 : 1; this.pose = name; this.flipped = flipped; this._dirty = true; return this;
  }
  mixPose(t) { t = cl(t, 0, 1); if (t !== this._mix) { this._mix = t; this._dirty = true; } return this; }

  /** Fur tufts. fluff: crotch, 1 = as groomed. chest, trail, pits, ears (the hair inside them): 0 = none, 1 = full. Other fur is untouched. */
  setTufts(values) {
    const T = this.tufts, now = { ...T }; for (const k in T) if (Number.isFinite(values[k])) now[k] = Math.max(0, values[k]);
    if (Object.keys(T).every(k => now[k] === T[k])) return this; this.tufts = now;
    const { groom: G, regionsD: D, position: P } = this.arrays; this._fur ??= G.filter((_, i) => i % 4 === 3);
    for (let i = 0; i < this.vertexCount; i++) { const w = D[i * 4 + 2] / 255; if (w) G[i * 4 + 3] = this._fur[i] * (1 + (now.fluff - 1) * w); }
    // each added tuft: vertex, how much it belongs to the tuft, fur length there (the trail works these out from its slider). position.w tells the coat how far to take the crotch's colour
    for (const list of Object.values(this._tufts)) for (let k = 0; k < list.length; k += 3) { const i = list[k]; P[i * 4 + 3] = 0; if (!D[i * 4 + 2]) G[i * 4 + 3] = this._fur[i]; }
    for (const [name, list] of Object.entries(this._tufts)) if (now[name]) for (let k = 0; k < list.length; k += 3) {
      const v = now[name], o = list[k] * 4 + 3, [w, len] = name === 'trail' ? this._trail(v, list[k + 1], list[k + 2]) : [list[k + 1] * sst(0, .3, v), list[k + 2] * v];
      P[o] = Math.max(P[o], Math.min(1, w * 1.6)); G[o] += Math.max(0, len - G[o]) * w;
    }
    this._earFur(now.ears); this._dirty = true; return this;
  }

  // The trail is a narrow triangle with sides that curve inward, standing on the crotch fluff. Up to 1 the slider raises its point to just above the
  // navel and widens its foot; past 1 only the hair gets longer. Returns how much a spot belongs to it, and the hair length there.
  _trail(v, x, y) {
    const t = Math.min(v, 1), top = 1.20 + .235 * t, up = (y - 1.14) / (top - 1.14), half = (.045 + .037 * t) * (1 - cl(up, 0, 1)) ** 1.8, soft = .006 + .25 * half;
    return [up >= 1 ? 0 : sst(half + soft, half - soft, x) * sst(1, .9, up) * sst(1.06, 1.14, y) * sst(0, .1, v), (.13 - .045 * cl(up, 0, 1)) * (v < 1 ? .65 + .35 * v : v)];
  }

  // where the added tufts grow, measured on the sculpted model; other base models share its vertices
  _bakeTufts() {
    const { rest: R, normal: N } = this.arrays, out = { chest: [], trail: [], pits: [] }, mix = (a, b, t) => a + (b - a) * t;
    for (let i = 0; i < this.vertexCount; i++) {
      if (this.part[i]) continue; const x = Math.abs(R[i * 4]), y = R[i * 4 + 1], z = R[i * 4 + 2];
      if (z > .05 && x < .14 && y > 1.0 && y < 1.95) {
        // from the ruff down the breastbone to a tuft at the foot of the chest muscles
        const h = mix(.034, .075, sst(1.64, 1.86, y)), line = sst(h * 1.8, h * .5, x) * sst(1.94, 1.82, y) * sst(1.53, 1.57, y), tuft = sst(1, .25, Math.hypot(x / .115, (y - 1.575) / .1)), w = Math.max(line, tuft);
        if (w > .004) out.chest.push(i, w, mix(.1, .2, tuft));
        // belly skin the trail can cover: how far from the middle, and how high. _trail draws the shape
        if (x < .13 && y > 1.06 && y < 1.5) out.trail.push(i, x, y);
      }
      // the hollow between the arm and the ribs
      const w = sst(1, .3, Math.hypot((x - .355) / .105, (y - 1.69) / .105, (z - .01) / .14)) * sst(.35, -.25, N[i * 4 + 1]); if (w > .004) out.pits.push(i, w, .14);
    }
    this._tufts = out;
  }

  // Ears: short, sleek fur on the back and the rim, and a tuft inside. The tuft is rooted along both edges and the foot of the opening
  // and is combed inward and up across it, so the hollow stays dark between the two sides. Measured on the sculpted model, like the tufts above.
  _bakeEars() {
    const { rest: R, normal: N } = this.arrays, out = [], turn = ([x, y, z]) => [x, y * HC + z * HN, -y * HN + z * HC], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mix = (a, b, t) => a + (b - a) * t;
    const WIDE = [[.018, .046], [.027, .034], [.054, .0265], [.072, .0205], [.090, .0115], [.106, .004]]; // half the width of the blade at each height
    const half = v => { let i = 1; while (i < WIDE.length - 1 && v > WIDE[i][0]) i++; const [a, b] = [WIDE[i - 1], WIDE[i]]; return mix(a[1], b[1], cl((v - a[0]) / (b[0] - a[0]), 0, 1)); };
    for (let i = 0; i < this.vertexCount; i++) {
      if (this.part[i]) continue; const sx = R[i * 4] < 0 ? -1 : 1, q = toHead(sx * R[i * 4], R[i * 4 + 1], R[i * 4 + 2]).map((c, k) => c - EAR[k]);
      const up = dot(q, EAR_UP), side = dot(q, EAR_SIDE), out_ = dot(q, EAR_FWD); if (up < -.03 || Math.abs(side) > .07 || Math.abs(out_) > .07) continue;
      const face = dot(turn([sx * N[i * 4], N[i * 4 + 1], N[i * 4 + 2]]), EAR_FWD), s = side / half(up), a = Math.abs(s);
      const blade = sst(.012, .036, up) * sst(1.5, 1.15, a), inner = sst(.15, .55, face) * sst(.008, .026, up) * sst(1.08, .82, a) * sst(.03, .02, Math.abs(out_)), foot = sst(.05, .022, up);
      // forehead hair in front of the opening is kept short enough not to cover it
      const apron = sst(.2, .5, face) * sst(-.03, -.005, up) * sst(1.5, 1.1, a) * (1 - blade);
      if (Math.max(blade, inner, apron) < .004) continue;
      const len = this.arrays.groom[i * 4 + 3], short = mix(mix(len, Math.min(len, .03), apron), mix(.0095, .007, sst(.03, .09, up)), blade);
      const edge = sst(.3, .7, a), root = Math.max(edge, foot * .9), tuft = mix(.010, mix(.070, .032, sst(.03, .095, up)), root), hollow = (1 - edge) * (1 - foot * .5) * sst(.085, .045, up);
      out.push(i, inner, short, tuft, inner * (1 - .85 * hollow));
      if (inner > .02) { // comb it
        const d = EAR_UP.map((c, k) => c * mix(.75, .9, foot) - EAR_SIDE[k] * cl(s, -1, 1) * .95 * (1 - .5 * foot) + EAR_FWD[k] * .5), [x, y, z] = d; this._comb(i, sx * x, y * HC - z * HN, y * HN + z * HC, Math.min(1, inner * 1.5));
        N[i * 4 + 3] *= 1 - .6 * inner * hollow;
      }
    }
    this._ears = out;
  }
  _earFur(v) { // position.w below 0 marks the pale tuft inside an ear, for its coat and lift
    const { groom: G, position: P } = this.arrays, E = this._ears;
    for (let k = 0; k < E.length; k += 5) { const o = E[k] * 4 + 3, w = E[k + 1], short = E[k + 2]; P[o] = -E[k + 4]; G[o] = short + (Math.max(.006, E[k + 3] * v) - short) * w; }
  }

  // ---- bake once: head-space coordinates and falloff masks for every vertex the face sliders can touch
  _bakeHead() {
    const H = this.header, R = this.arrays.rest, n = this.vertexCount, tags = this.header.partTags, grp = this.header.partGroups, list = [];
    const near = (q, c, r0, r1) => sst(r1, r0, Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]));
    for (let i = 0; i < n; i++) { const q = toHead(R[i * 4], R[i * 4 + 1], R[i * 4 + 2]); if (Math.hypot(q[0], q[1], q[2] - .05) < .33) list.push(i); }
    const fangOf = i => H.fangs?.upper.includes(i) ? 1 : H.fangs?.lower.includes(i) ? 2 : 0;
    const M = ['mz', 'mw', 'md', 'nose', 'bridge', 'brow', 'cheek', 'jaw', 'ear', 'eye', 'eyeWide', 'lid', 'belly'];
    const h = this._h = { n: list.length, idx: Uint32Array.from(list), q: new Float32Array(list.length * 3), sx: new Float32Array(list.length), rigid: new Uint8Array(list.length), kind: new Uint8Array(list.length), fang: new Uint8Array(list.length), tag: new Float32Array(list.length * 3) };
    for (const m of M) h[m] = new Float32Array(list.length);
    const cache = new Map();
    list.forEach((i, j) => {
      const p = this.part[i], g = grp[p], s = R[i * 4] < 0 ? -1 : 1, q = toHead(Math.abs(R[i * 4]), R[i * 4 + 1], R[i * 4 + 2]);
      h.q.set(q, j * 3); h.sx[j] = s; h.kind[j] = g; h.fang[j] = fangOf(p);
      let e = q; const rigid = g === 1 || g === 4;                        // eyeballs and teeth move as solid pieces
      if (rigid) { const t = tags[p]; e = toHead(Math.abs(t[0]), t[1], t[2]); h.rigid[j] = 1; }
      h.tag.set(e, j * 3);
      const key = rigid ? p : -1; let m = rigid && cache.get(key);
      if (!m) {
        const [x, y, z] = e, offEye = 1 - near(e, EYE, .019, .050), ev = (x - EAR[0]) * EAR_UP[0] + (y - EAR[1]) * EAR_UP[1] + (z - EAR[2]) * EAR_UP[2];
        const t = cl((z - .072) / .17, 0, 1.2), ramp = t < .3 ? t * t / .6 : t - .15;   // slope starts at zero, then constant
        // Only the ear blade itself follows the ear sliders: measure sideways distance to the sculpted (cupped) blade.
        const ed = [x - EAR[0], y - EAR[1], z - EAR[2]], eu = ed[0] * EAR_SIDE[0] + ed[1] * EAR_SIDE[1] + ed[2] * EAR_SIDE[2], ew = ed[0] * EAR_FWD[0] + ed[1] * EAR_FWD[1] + ed[2] * EAR_FWD[2];
        const cup = 11 * Math.min(eu * eu, .0016) - .011, offBlade = Math.hypot(Math.max(0, Math.abs(eu) - .034), Math.max(0, Math.abs(ew - cup) - .012));
        const earIn = sst(-.006, .032, ev) * sst(.018, .004, offBlade) * sst(.010, .024, x);
        const bx = cl((x - .017) / .049, 0, 1), bc = [.017 + .049 * bx, .036 + .020 * bx, .102 - .042 * bx];
        m = {
          mz: ramp / .85, mw: sst(.040, .165, z) * offEye, md: sst(.084, .172, z), nose: near(e, [0, .014, .234], .022, .048) * sst(-.030, -.004, y),
          bridge: sst(.082, .140, z) * sst(.220, .160, z) * sst(-.025, .012, y) * offEye,
          brow: near(e, bc, .008, .040) * sst(-.10, .02, y), cheek: near(e, [.082, -.026, .005], .020, .080) * sst(.012, .04, x),
          jaw: sst(-.012, -.075, y) * sst(-.095, .015, z) * sst(-.175, -.100, y),
          ear: earIn, eye: near(e, EYE, .021, .046), eyeWide: near(e, EYE, .022, .064) * sst(.004, .022, x), lid: g === 0 ? near(e, EYE, .0195, .036) : 0, belly: 0,
        };
        if (g === 1) { m.eye = 1; m.eyeWide = 1; m.brow = 0; m.cheek = 0; m.bridge = 0; m.mw = 0; m.md = 0; m.mz = 0; }
        if (rigid) cache.set(key, m);
      }
      for (const k of M) h[k][j] = m[k];
    });
    // belly: push the torso out to a smooth dome, so a full slider gives a round gut whatever the abs underneath do
    const b = [], C = [0, 1.27, 0], E = [.29, .245, .295], up = .37, bi = this._bi, bw = this._bw;
    // how far out each vertex sits (1 = on the dome), and the same with the muscle relief smoothed away; vertices split by the atlas share one entry
    const radius = i => Math.hypot(...[0, 1, 2].map(k => (R[i * 4 + k] - C[k]) / (k === 1 && R[i * 4 + 1] > C[1] ? up : E[k]))), weld = new Map(), id = new Int32Array(n).fill(-1), S0 = [];
    for (let i = 0; i < n; i++) {
      if (this.part[i]) continue; const s = radius(i); if (s > 1.9) continue;
      const key = Math.round(R[i * 4] * 2e4) + ',' + Math.round(R[i * 4 + 1] * 2e4) + ',' + Math.round(R[i * 4 + 2] * 2e4); let w = weld.get(key);
      if (w === undefined) { weld.set(key, w = S0.length); S0.push(s); } id[i] = w;
    }
    const F = this.arrays.index, links = []; for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { const p = id[F[t + k]], q = id[F[t + (k + 1) % 3]]; if (p >= 0 && q >= 0) links.push(p, q); }
    let sm = Float32Array.from(S0);
    for (let it = 0; it < 40; it++) { const sum = sm.slice(), c = new Float32Array(sm.length).fill(1); for (let l = 0; l < links.length; l += 2) { sum[links[l]] += sm[links[l + 1]]; c[links[l]]++; } for (let k = 0; k < sum.length; k++) sum[k] /= c[k]; sm = sum; }
    for (let i = 0; i < n; i++) {
      if (id[i] < 0) continue; const s = S0[id[i]], q = sm[id[i]]; if (q > 1.4 || s < .05) continue;
      let torso = 0; for (let k = i * 6; k < i * 6 + 6; k++) if (bi[k] < 3) torso += bw[k] / 255;
      const h = Math.max(0, .4 - Math.abs(q - 1)) / .4, out = (q + 1 + Math.sqrt((q - 1) ** 2 + .004)) / 2 - q, push = (out + h * h * .08) * sst(1.4, 1.25, q);
      const w = (push + (q - s) * sst(.01, .09, push)) / s * sst(-.12, .06, R[i * 4 + 2]) * sst(.3, .9, torso);
      if (Math.abs(w) > .001) b.push(i, ...C.map((c, k) => (R[i * 4 + k] - c) * w));
    }
    this._belly = Float32Array.from(b);
    // how much of the upper arm's roll each vertex takes, by its height along the bone
    this._arm = new Float64Array(8); this._roll = new Float32Array(n); { const A = JOINT.upperArm, d = JOINT.forearm.map((v, k) => v - A[k]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      for (let i = 0; i < n; i++) this._roll[i] = cl((((Math.abs(R[i * 4]) - A[0]) * d[0] + (R[i * 4 + 1] - A[1]) * d[1] + (R[i * 4 + 2] - A[2]) * d[2]) / l - .10) / .90, 0, 1); }
  }

  // groom is stored in the edge basis of one incident triangle, so it follows any deformation exactly
  _bakeGroom(g16) {
    const { index: F, rest: R } = this.arrays, n = this.vertexCount, best = new Float32Array(n).fill(-1), o1 = this._g1 = new Uint32Array(n), o2 = this._g2 = new Uint32Array(n), ab = this._gab = new Float32Array(n * 2);
    for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) {
      const i = F[t + k], j = F[t + (k + 1) % 3], l = F[t + (k + 2) % 3], a = [0, 1, 2].map(c => R[j * 4 + c] - R[i * 4 + c]), b = [0, 1, 2].map(c => R[l * 4 + c] - R[i * 4 + c]);
      const aa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2], c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], det = aa * bb - c * c, q = det / (aa * bb || 1);
      if (q <= best[i] || det <= 0) continue; best[i] = q; o1[i] = j; o2[i] = l;
      const gx = g16[i * 3] / 32767, gy = g16[i * 3 + 1] / 32767, gz = g16[i * 3 + 2] / 32767, ga = gx * a[0] + gy * a[1] + gz * a[2], gb = gx * b[0] + gy * b[1] + gz * b[2];
      ab[i * 2] = (ga * bb - gb * c) / det; ab[i * 2 + 1] = (gb * aa - ga * c) / det;
    }
  }

  // Turn the groom of one vertex toward a direction on the sculpted model.
  _comb(i, x, y, z, w) {
    const R = this.arrays.rest, j = this._g1[i], l = this._g2[i], ab = this._gab, D = [x, y, z], a = [0, 1, 2].map(c => R[j * 4 + c] - R[i * 4 + c]), b = [0, 1, 2].map(c => R[l * 4 + c] - R[i * 4 + c]), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const old = a.map((v, k) => v * ab[i * 2] + b[k] * ab[i * 2 + 1]), g = nrm(D).map((v, k) => v * w + old[k] * (1 - w)), aa = dot(a, a), bb = dot(b, b), c = dot(a, b), det = aa * bb - c * c, ga = dot(g, a), gb = dot(g, b); if (det <= 0) return;
    ab[i * 2] = (ga * bb - gb * c) / det; ab[i * 2 + 1] = (gb * aa - ga * c) / det;
  }

  _face(P) {
    const h = this._h, out = this._morphed, p = this._eff, O = HEAD_O, R = this.arrays.rest, K = this._canon;
    const len = p.muzzleLength * (p.muzzleLength < 0 ? .062 : .070), wid = p.muzzleWidth * (p.muzzleWidth < 0 ? .34 : .48), dep = p.muzzleDepth * (p.muzzleDepth < 0 ? .28 : .32), br = p.bridge * .012;
    const ns = p.nose * (p.nose < 0 ? .30 : .34), bro = p.brow, ba = p.browAngle, ch = p.cheeks * (p.cheeks < 0 ? .013 : .024), jw = p.jawWidth;
    const es = p.eyeSize * (p.eyeSize < 0 ? .26 : .30), ew = p.eyeSpacing * (p.eyeSpacing < 0 ? .0085 : .0125), et = p.eyeSlant * .30, eo = p.eyeOpen * (p.eyeOpen < 0 ? .52 : .18);
    const rs = p.earSize * (p.earSize < 0 ? .42 : .52), sp = -p.earSplay * (p.earSplay < 0 ? .20 : .62), bk = -p.earBack * (p.earBack < 0 ? .28 : .78), fg = p.fangs * (p.fangs < 0 ? .45 : .60), tu = p.tusks * (p.tusks < 0 ? .72 : .45);
    const Re = mul(rotZ(sp), rotX(bk)), ce = Math.cos(et), sn = Math.sin(et);
    // eye frame: r across, u up, g gaze
    const g = GAZE, r = nrm([g[2], 0, -g[0]]), u = [g[1] * r[2] - g[2] * r[1], g[2] * r[0] - g[0] * r[2], g[0] * r[1] - g[1] * r[0]];
    for (let j = 0; j < h.n; j++) {
      const a = j * 3, tx = h.tag[a], ty = h.tag[a + 1], tz = h.tag[a + 2], kind = h.kind[j];
      let X = h.q[a], Y = h.q[a + 1], Z = h.q[a + 2], dx = 0, dy = 0, dz = 0;
      const rigid = h.rigid[j];
      if (kind === 4) { // teeth lengthen from the root; the canines take the full amount, the lower pair has its own slider
        const lower = h.fang[j] === 2, upper = h.fang[j] === 1, k = 1 + (lower ? tu : upper ? fg : fg * .3), g = 1 + (k - 1) * .35;
        X = tx + (X - tx) * (lower ? (k > 1 ? 1 + (k - 1) * 1.7 : k) : g); Y = ty + (Y - ty) * k; Z = tz + (Z - tz) * g;
      }
      const ex = rigid ? tx : X, ey = rigid ? ty : Y, ez = rigid ? tz : Z;   // where the fields are sampled
      dz += len * (h.mz[j] + (kind === 4 ? (Z - tz) * cl((tz - .072) / .051, 0, 1) / .1445 : 0)); // the tooth row stretches with the muzzle, so its teeth never crowd or part
      dx += (kind === 4 ? X : ex) * wid * h.mw[j]; // teeth narrow with the muzzle, for the same reason
      dy += (ey + .045) * dep * (dep < 0 && ey < -.045 ? .4 : 1) * h.md[j]; // a shallow muzzle keeps most of its lower jaw
      dy += br * h.bridge[j];
      if (h.nose[j]) { const w = h.nose[j] * ns; dx += ex * w; dy += (ey - .016) * w; dz += (ez - .224) * w * .8; }
      if (h.brow[j]) {
        const w = h.brow[j], out1 = bro > 0 ? bro : bro * .8;
        dy += w * (out1 * -.0015 + ba * ((ex - .040) * .30 - .0028)); dz += w * (out1 * .0125 + Math.max(0, ba) * .0025); dx += w * out1 * .0035 * sst(.01, .05, ex);
      }
      dx += h.cheek[j] * ch; dz += h.cheek[j] * ch * .25;
      if (h.jaw[j]) { const w = h.jaw[j] * (jw < 0 ? jw * .8 : jw); dx += w * .024 * sst(0, .045, ex); dy += w * (kind === 4 || kind === 5 ? 0 : -.011 * sst(-.06, -.09, ey)); }
      if (h.eyeWide[j]) dx += h.eyeWide[j] * ew;
      let ox = X - EYE[0], oy = Y - EYE[1], oz = Z - EYE[2];
      if (h.eye[j]) {
        const w = h.eye[j]; let A = ox * r[0] + oy * r[1] + oz * r[2], B = ox * u[0] + oy * u[1] + oz * u[2], G = ox * g[0] + oy * g[1] + oz * g[2]; const A0 = A, B0 = B, G0 = G;
        if (h.lid[j] && G > 0 && eo) { // slide lid skin along the eyeball, in the slanted frame of the opening
          const c = .936, s = .352, a2 = A * c + B * s, b2 = -A * s + B * c, b3 = b2 * (1 + eo * h.lid[j]); A = a2 * c - b3 * s; B = a2 * s + b3 * c;
          const R1 = Math.hypot(A0, B0, G0), t = R1 * R1 - A * A - B * B; if (t > 0) G = Math.sqrt(t);
        }
        const k = 1 + es, A1 = (A * ce - B * sn) * k, B1 = (A * sn + B * ce) * k, G1 = G0 + (G - G0) + G * es;
        const da = (A1 - A0) * w, db = (B1 - B0) * w, dg = (G1 - G0) * w - es * .004 * w;
        dx += da * r[0] + db * u[0] + dg * g[0]; dy += da * r[1] + db * u[1] + dg * g[1]; dz += da * r[2] + db * u[2] + dg * g[2];
      }
      if (h.ear[j]) {
        const w = h.ear[j]; let ax = X - EAR[0], ay = Y - EAR[1], az = Z - EAR[2]; const k = 1 + rs, kw = 1 + rs * .7;
        const v = ax * EAR_UP[0] + ay * EAR_UP[1] + az * EAR_UP[2]; let bx = (ax - v * EAR_UP[0]) * kw + v * k * EAR_UP[0], by = (ay - v * EAR_UP[1]) * kw + v * k * EAR_UP[1], bz = (az - v * EAR_UP[2]) * kw + v * k * EAR_UP[2];
        const c = [Re[0] * bx + Re[1] * by + Re[2] * bz, Re[3] * bx + Re[4] * by + Re[5] * bz, Re[6] * bx + Re[7] * by + Re[8] * bz];
        dx += (c[0] - ax) * w; dy += (c[1] - ay) * w; dz += (c[2] - az) * w;
      }
      X = (X + dx) * h.sx[j] * HEAD_S; Y = (Y + dy) * HEAD_S; Z = (Z + dz) * HEAD_S;
      const v = h.idx[j], i = v * 3, o = v * 4; // the sliders work on the sculpted head; another base model takes over how far they moved each point
      out[i] = X + R[o] - K[o]; out[i + 1] = O[1] + Y * HC - Z * HN + R[o + 1] - K[o + 1]; out[i + 2] = O[2] + Y * HN + Z * HC + R[o + 2] - K[o + 2];
    }
  }

  // bone transforms: p' = D * (p - J) + J'
  _pose() {
    const p = this._eff, JOINT = this.base.joints, B = {}, hu = p.hunch, big = v => Math.max(0, v);
    const chx = sc(p.chest, .20, .22), chz = sc(p.chest, .30, .34), shx = sc(p.shoulders, .30, .34), wa = sc(p.waist, .24, .30), hi = sc(p.hips, .22, .26);
    const ua = sc(p.upperArm, .42, .42), fa = sc(p.forearm, .40, .45), th = sc(p.thighs, .34, .28), ca = sc(p.calves, .34, .36), nk = sc(p.neck, .30, .24);
    const al = sc(p.armLength, .24, .24), ll = sc(p.legLength, .26, .24), hs = sc(p.headSize, .24, .26);
    const lean = hu * (hu < 0 ? .20 : .27), R = { pelvis: rotX(lean * .25) };
    R.spine = rotX(lean * .75); R.chest = rotX(lean * (hu < 0 ? 1.35 : 1.75)); R.neck = rotX(lean * (hu < 0 ? 1.1 : 1.55)); R.head = rotX(lean * .35);
    R.jaw = mul(R.head, rotX(-.215 + p.jawOpen * .56));
    // arms hang from the shoulder; bulk elsewhere pushes them out so hands clear the thighs and lats
    const clear = .16 * big(p.upperArm) + .07 * big(p.chest) + .10 * big(p.thighs) + .10 * big(p.hips) + .06 * big(p.waist) + .07 * big(p.hands) - .06 * p.shoulders - .05 * p.armLength + .05 * p.belly;
    const armA = rotZ(cl(clear, -.06, .30)), foreA = rotZ(cl(clear, -.06, .30) * .55);
    R.clavicle = R.chest; R.upperArm = mul(armA, rotX(lean * .25)); R.forearm = mul(foreA, rotX(lean * .10)); R.hand = foreA;
    const legA = rotZ(.10 * big(p.thighs) + .04 * big(p.calves) - .05 * big(p.hips)); R.thigh = legA; R.shin = legA; R.metatarsus = legA; R.foot = I3;
    R.tail1 = rotX(lean * .1); R.tail2 = R.tail1; R.tail3 = R.tail1;
    const ax = (a, b) => nrm(sub(JOINT[b], JOINT[a])), tl = sc(p.tailLength, .55, .45), tb = sc(p.tailBulk, .60, .55);
    const Sx = {
      pelvis: diag(hi, 1, 1 + (hi - 1) * .45 + (wa - 1) * .25), spine: diag(wa * (1 + (hi - 1) * .25) * (1 + (chx - 1) * .3), 1, 1 + (wa - 1) * .9 + (chz - 1) * .25),
      chest: diag(chx * (1 + (shx - 1) * .45), 1 + (chz - 1) * .10, chz), neck: mul(axial(ax('neck', 'head'), sc(p.neckLength, .60, .45), 1), diag(nk, 1, nk)), head: diag(hs, hs, hs), jaw: diag(hs, hs, hs),
      clavicle: diag(shx * (1 + (chx - 1) * .5), 1 + (ua - 1) * .35, 1 + (ua - 1) * .3 + (chz - 1) * .4),
      upperArm: axial(ax('upperArm', 'forearm'), al, ua), forearm: axial(ax('forearm', 'hand'), al, fa), hand: null,
      thigh: axial(ax('thigh', 'shin'), ll, th), shin: axial(ax('shin', 'metatarsus'), ll, ca), metatarsus: axial(ax('metatarsus', 'foot'), ll, 1 + (ca - 1) * .75), foot: null,
      tail1: axial(ax('tail1', 'tail2'), tl, 1 + (tb - 1) * .75), tail2: axial(ax('tail2', 'tail3'), tl, tb), tail3: axial(nrm([0, -.24, -.025]), tl, tb),
    };
    const hd = sc(p.hands, .34, .36), ft = sc(p.feet, .30, .34); Sx.hand = diag(hd, hd, hd); Sx.foot = diag(ft, ft, ft);
    // girth at the shoulder root should not balloon away from the torso
    for (const b of ORDER) {
      const D = mul(R[b], Sx[b]), par = PARENT[b], J = JOINT[b]; let Jn;
      if (!par) Jn = J.slice(); else { const q = B[par], d = app(q.D, sub(J, JOINT[par])); Jn = [q.J[0] + d[0], q.J[1] + d[1], q.J[2] + d[2]]; }
      B[b] = { D, J: Jn };
    }
    // widen the shoulder joint with arm bulk so the deltoid keeps clear of the neck and lats
    const M = new Float32Array(25 * 12), put = (k, b, m) => { const { D, J } = B[b], r = JOINT[b], d = m ? D.map((v, i) => (i % 3 === 0) !== (i < 3) ? -v : v) : D, jx = m ? -J[0] : J[0], rx = m ? -r[0] : r[0];
      for (let i = 0; i < 3; i++) { M[k * 12 + i * 4] = d[i * 3]; M[k * 12 + i * 4 + 1] = d[i * 3 + 1]; M[k * 12 + i * 4 + 2] = d[i * 3 + 2]; M[k * 12 + i * 4 + 3] = [jx, J[1], J[2]][i] - (d[i * 3] * rx + d[i * 3 + 1] * r[1] + d[i * 3 + 2] * r[2]); } };
    ORDER.forEach((b, i) => { put(i, b, false); if (i >= 9) put(i + 8, b, true); });
    this._B = B; this._spread = Math.max(0, clear); return M;
  }

  /** Recompute position, normal and groom if any slider changed. Returns true when it did work. */
  update() {
    if (!this._dirty) return false; this._dirty = false;
    const { rest: R, position: P, normal: N, groom: G, index: F } = this.arrays, n = this.vertexCount, Q = this._morphed, p = this._eff; for (const k in this.params) p[k] = base(k, this.params[k], this.base.middle, this.base.low);
    const aim = this.pose === 'stand' ? REST : POSES[this.pose], mj = this._from.jaw + ((aim.jaw || 0) - this._from.jaw) * this._mix, ml = this._from.lids + ((aim.lids || 0) - this._from.lids) * this._mix; p.jawOpen = Math.max(p.jawOpen, mj); p.eyeOpen = Math.max(-1.15, p.eyeOpen + ml);
    for (let i = 0; i < n; i++) { Q[i * 3] = R[i * 4]; Q[i * 3 + 1] = R[i * 4 + 1]; Q[i * 3 + 2] = R[i * 4 + 2]; }
    if (p.belly) for (let k = 0, b = this._belly; k < b.length; k += 4) for (let c = 0; c < 3; c++) Q[b[k] * 3 + c] += b[k + 1 + c] * p.belly;
    this._face();
    // claws grow from their root
    const cg = p.claws * (p.claws < 0 ? .55 : .9); if (cg) { const t = this.header.partTags, g = this.header.partGroups, pt = this.part; for (let i = 0; i < n; i++) if (pt[i] && g[pt[i]] === 3) { const c = t[pt[i]]; for (let k = 0; k < 3; k++) Q[i * 3 + k] += (this._canon[i * 4 + k] - c[k]) * cg * this.base.hand; } }
    const still = this.pose === 'stand' && this._mix >= 1, M = this._pose(), bi = this._bi, bw = this._bw; let lo = 1e9, hiY = -1e9;
    if (!still) { const a = this._from.grip, b = aim === REST ? REST.grip : solve.grips(this.pose, this.flipped), t = this._mix; curlFingers(this._fingers, Q, a.map((g, i) => g.map((v, k) => v + (b[i][k] - v) * t)), this.base.joints.hand, this.base.hand); }
    for (let i = 0; i < n; i++) {
      const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2]; let X = 0, Y = 0, Z = 0;
      for (let k = i * 6, e = k + 6; k < e; k++) { const w = bw[k]; if (!w) break; const m = bi[k] * 12; X += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]); Y += w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]); Z += w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]); }
      P[i * 4] = X / 255; P[i * 4 + 1] = Y / 255; P[i * 4 + 2] = Z / 255; if (Y > hiY && !this.part[i]) hiY = Y;
    }
    for (const i of this._soles) if (P[i * 4 + 1] < lo) lo = P[i * 4 + 1]; const H = sc(p.height, .22, .25), top = (hiY / 255 - lo) * H; this._place(P, lo, still);
    for (let i = 0; i < n; i++) { P[i * 4] *= H; P[i * 4 + 1] = (P[i * 4 + 1] - lo) * H; P[i * 4 + 2] *= H; }
    this.height = top; this.scale = H;
    // normals: area weighted, summed over welded vertices so atlas seams stay invisible
    const W = this._wn, wd = this.weld; W.fill(0);
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t] * 4, b = F[t + 1] * 4, c = F[t + 2] * 4, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; let k = wd[F[t]] * 3; W[k] += nx; W[k + 1] += ny; W[k + 2] += nz; k = wd[F[t + 1]] * 3; W[k] += nx; W[k + 1] += ny; W[k + 2] += nz; k = wd[F[t + 2]] * 3; W[k] += nx; W[k + 1] += ny; W[k + 2] += nz;
    }
    const g1 = this._g1, g2 = this._g2, ab = this._gab;
    for (let i = 0; i < n; i++) {
      const k = wd[i] * 3; let x = W[k], y = W[k + 1], z = W[k + 2], l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l; N[i * 4] = x; N[i * 4 + 1] = y; N[i * 4 + 2] = z;
      const a = ab[i * 2], b = ab[i * 2 + 1], o = i * 4, j = g1[i] * 4, q = g2[i] * 4; let gx = a * (P[j] - P[o]) + b * (P[q] - P[o]), gy = a * (P[j + 1] - P[o + 1]) + b * (P[q + 1] - P[o + 1]), gz = a * (P[j + 2] - P[o + 2]) + b * (P[q + 2] - P[o + 2]);
      const d = gx * x + gy * y + gz * z; gx -= d * x; gy -= d * y; gz -= d * z; l = 1 / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1); G[o] = gx * l; G[o + 1] = gy * l; G[o + 2] = gz * l;
    }
    this.version++; return true;
  }

  // second pass: turn the finished body into the pose. Dual quaternions keep shoulders and elbows from collapsing.
  _place(P, floor, still) {
    const B = this._B, J = ORDER.map(b => B[b].J).concat(ORDER.slice(9).map(b => [-B[b].J[0], B[b].J[1], B[b].J[2]])); this._floor = floor; this._now = REST;
    const v = [0, 0, 0], R = this._canon, hd = sc(this._eff.hands, .34, .36), hand = { q: quatOf(B.hand.D.map(v => v / hd)), scale: hd * this.base.hand };
    const near = this._near ??= {}, probe = p => { let b = 9, k = near[p] ?? 0; if (!(p in near)) for (let i = 0; i < this.vertexCount; i++) { const d = Math.hypot(R[i * 4] - p[0], R[i * 4 + 1] - p[1], R[i * 4 + 2] - p[2]); if (d < b) { b = d; near[p] = k = i; } } return [P[k * 4], P[k * 4 + 1], P[k * 4 + 2]]; };
    const on = { J, floor, hand, spread: this._spread, probe }; let goal = solve(this.pose, this.flipped, on);
    if (still && goal === REST) { this.joints = J; this._look = null; return; }
    if (!POSES[this.pose].rest && Object.values(POSES[this.pose]).some(a => a?.ground)) for (let n = 0; n < 2; n++) { // set planted hands down by their actual lowest point
      const { D } = bones(goal, J), L = on.lift || [0, 0]; on.lift = this._palms.map((l, s) => { let y = 9; for (const i of l) { this._turn(D, P, i, v); if (v[1] < y) y = v[1]; } return L[s] + floor - .01 - y; }); goal = solve(this.pose, this.flipped, on);
    }
    const P0 = POSES[this.pose]; if (P0.rest) { // settle onto the ground: the resting parts, legs, elbows and hands each by their lowest skin
      on.sink = floor + (P0.high || .22) * (J[0][1] - floor) / 1.05 - J[0][1]; on.tailR = .075 * this.base.tail * sc(this._eff.tailBulk, .60, .70); on.arch = 0; on.legLift = [0, 0]; on.propLift = [0, 0]; on.lift = [0, 0]; const f = this.flipped, side = k => { const o = [P0[k]?.left || P0.left || P0.arms, P0[k]?.right || P0.right || P0.arms]; return f ? o.reverse() : o; }, arms = side('arms'), legs = side('legs');
      const swap = b => f && b >= 9 ? b < 17 ? b + 8 : b - 8 : b, rest = P0.rest.map(swap), low = (D, ...b) => { let y = 9; for (const k of b) for (const i of this._by[k]) { this._turn(D, P, i, v); if (v[1] < y) y = v[1]; } return y; };
      for (let n = 0; n < 9; n++) {
        goal = solve(this.pose, this.flipped, on); const { D } = bones(goal, J); on.sink += floor - .025 - low(D, ...rest); if (arms.some(a => a.prop)) on.arch = Math.min(0, on.arch - 1.2 * (floor - .03 - low(D, 2, 9, 17))); // a deep chest or broad shoulder arches the back clear of the ground
        for (const s of [0, 1]) { const o = s * 8; on.legLift[s] += .8 * (floor - .008 - low(D, 15 + o, 16 + o, ...(legs[s].lie ? [14 + o] : []))); if (arms[s].prop) on.propLift[s] += floor - .015 - low(D, 10 + o, 11 + o); if (arms[s].prop || arms[s].ground) on.lift[s] += floor - .01 - low(D, 12 + o); }
      }
      goal = solve(this.pose, this.flipped, on);
    }
    const S = this._now = blend(this._from, goal, this._mix), { D, X } = bones(S, J); this.joints = X; { const [a, b, c, d] = D.subarray(32, 36); this._look = [2 * (a * c + b * d), 2 * (b * c - a * d), 1 - 2 * (a * a + b * b)]; }
    for (let i = 0; i < this.vertexCount; i++) { this._turn(D, P, i, v); const o = i * 4; P[o] = v[0]; P[o + 1] = v[1]; P[o + 2] = v[2]; }
    if (this._mix > 0 && this._mix < 1) { // halfway between two poses a limb can swing through the ground: carry the body over it
      let y = 9; for (let i = 1; i < P.length; i += 4) if (P[i] < y) y = P[i]; const up = floor - .06 - y;
      if (up > 0) { S.root[1] += up; for (let i = 1; i < P.length; i += 4) P[i] += up; for (const j of X) j[1] += up; }
    }
  }
  _turn(D, P, i, out) {
    const bi = this._bi, bw = this._bw; let x = 0, y = 0, z = 0, w = 0, a = 0, b = 0, c = 0, d = 0; const f = bi[i * 6] * 8;
    for (let k = i * 6, e = k + 6; k < e; k++) { let v = bw[k]; if (!v) break; const m = bi[k] * 8; if (m === 80 || m === 144) { // upper arm: roll builds up from none at the shoulder to all of it at the elbow
        const r = m === 80 ? 200 : 208, t = this._roll[i], g = (D[m] * D[r] + D[m + 1] * D[r + 1] + D[m + 2] * D[r + 2] + D[m + 3] * D[r + 3] < 0 ? -1 : 1) * (1 - t), n = this._arm; let l = 0;
        for (let q = 0; q < 8; q++) { n[q] = D[m + q] * t + D[r + q] * g; if (q < 4) l += n[q] * n[q]; } l = 1 / Math.sqrt(l); if (n[0] * D[f] + n[1] * D[f + 1] + n[2] * D[f + 2] + n[3] * D[f + 3] < 0) l = -l; v *= l;
        x += v * n[0]; y += v * n[1]; z += v * n[2]; w += v * n[3]; a += v * n[4]; b += v * n[5]; c += v * n[6]; d += v * n[7]; continue;
      }
      if (D[m] * D[f] + D[m + 1] * D[f + 1] + D[m + 2] * D[f + 2] + D[m + 3] * D[f + 3] < 0) v = -v; x += v * D[m]; y += v * D[m + 1]; z += v * D[m + 2]; w += v * D[m + 3]; a += v * D[m + 4]; b += v * D[m + 5]; c += v * D[m + 6]; d += v * D[m + 7]; }
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); x *= l; y *= l; z *= l; w *= l; a *= l; b *= l; c *= l; d *= l;
    const o = i * 4, px = P[o], py = P[o + 1], pz = P[o + 2], ux = 2 * (y * pz - z * py), uy = 2 * (z * px - x * pz), uz = 2 * (x * py - y * px);
    out[0] = px + w * ux + y * uz - z * uy + 2 * (w * a - d * x + y * c - z * b); out[1] = py + w * uy + z * ux - x * uz + 2 * (w * b - d * y + z * a - x * c); out[2] = pz + w * uz + x * uy - y * ux + 2 * (w * c - d * z + x * b - y * a);
  }

  /** Which way the face points in the current pose: [yaw, pitch]. */
  facing() { this._settle(); let x = 0, y = 0, z = 1; if (this._face0) [x, y, z] = this._face0; return [Math.atan2(x, z), Math.asin(cl(y, -1, 1))]; }
  /** Corners of the box around the finished pose, even while still gliding there. */
  poseBounds() { this._settle(); return this._box; }
  _settle() { // measure the finished pose once, then go back to where the glide was
    const key = this._mix < 1 ? this._mix : null; if (key !== null) this.mixPose(1); this.update();
    if (this._boxed !== this.version) { const P = this.arrays.position, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < P.length; i += 4) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } this._box = { lo, hi }; this._face0 = this._look; this._head = this.joints[4].slice(); this._boxed = this.version; }
    if (key !== null) this.mixPose(key);
  }

  /** A point on the posed skeleton, for cameras: 'head', 'chest', 'pelvis', ... (metres) */
  joint(name) { const j = this.joints[ORDER.indexOf(name)]; return [j[0] * this.scale, (j[1] - this._floor) * this.scale, j[2] * this.scale]; }

  // ---------------------------------------------------------------- GPU copies
  createGPUBuffers(device) {
    const U = GPUBufferUsage, A = this.arrays, b = this.gpu = {};
    for (const k of ['position', 'normal', 'groom', 'rest', 'uv', 'regionsA', 'regionsB', 'regionsC', 'regionsD']) b[k] = device.createBuffer({ label: 'werewolf ' + k, size: A[k].byteLength, usage: U.VERTEX | U.STORAGE | U.COPY_DST });
    b.index = device.createBuffer({ label: 'werewolf index', size: A.index.byteLength, usage: U.INDEX | U.STORAGE | U.COPY_DST });
    for (const k in b) device.queue.writeBuffer(b[k], 0, A[k]); this._device = device; this._uploaded = this.version; return b;
  }
  /** Push changed attributes to the GPU. Safe to call every frame. */
  upload() { if (!this.gpu || this._uploaded === this.version) return false; for (const k of ['position', 'normal', 'groom']) this._device.queue.writeBuffer(this.gpu[k], 0, this.arrays[k]); this._uploaded = this.version; return true; }
}
