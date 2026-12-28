// Scars and painted markings: the preset shapes, the places they can go, and the map that wraps a shape onto the skin there.
//
// A shape is a list of strokes [x, y, radius, x, y, radius] in a square from -1 to 1, x to the viewer's right and y up. It is baked into
// a small picture of distances to its edge, which the shaders sample, so the number of strokes costs nothing while drawing.
// Bands run around a limb instead: x goes from 0 at the front to 4 at the back and is mirrored for the other half.

export const MAX_MARKS = 8, FIELD_SIZE = 128, EDGE = 1.2; // EDGE: how far the picture reaches past the square, to leave room for the outside distances
const { sin, cos, PI, hypot, abs, min, max, round } = Math;
// a stroke along points p(t), t from 0 to 1, with half-width w(t)
const path = (p, w, n = 10) => Array.from({ length: n }, (_, i) => { const a = i / n, b = (i + 1) / n; return [...p(a), w(a), ...p(b), w(b)]; });
const line = (x1, y1, x2, y2, r1, r2 = r1) => [[x1, y1, r1, x2, y2, r2]];
const dot = (x, y, r) => line(x, y, x, y, r);
const arc = (x, y, r, a, b, w, n = 14) => path(t => { const q = (a + (b - a) * t) * PI / 180; return [x + r * cos(q), y + r * sin(q)]; }, typeof w === 'number' ? () => w : w, n);
const cut = (x1, y1, x2, y2, bow, w) => { const dx = x2 - x1, dy = y2 - y1; return path(t => { const s = bow * 4 * t * (1 - t); return [x1 + dx * t - dy * s, y1 + dy * t + dx * s]; }, t => w * (.12 + .88 * sin(PI * t ** .8) ** .7)); }; // bowed, thin at both ends
const zig = (pts, w) => pts.slice(1).flatMap((p, i) => line(...pts[i], ...p, w));

// In the order the page shows them. band: runs around a limb.
export const SHAPES = {
  claws: { label: 'Claw marks', scar: true, strokes: [...cut(-.42, .72, -.72, -.62, .08, .085), ...cut(-.05, .95, -.28, -.85, .08, .1), ...cut(.36, .9, .16, -.92, .08, .1), ...cut(.74, .62, .6, -.6, .08, .08)] },
  slash: { label: 'Single slash', scar: true, strokes: cut(.34, .98, -.34, -.98, -.035, .12) },
  cross: { label: 'Crossed cuts', scar: true, strokes: [...cut(.7, .8, -.7, -.75, .05, .11), ...cut(-.62, .6, .66, -.62, -.05, .1)] },
  bite: { label: 'Bite', scar: true, strokes: [...[-68, -40, -13, 13, 40, 68].flatMap((a, i) => { const q = a * PI / 180, r = i === 1 || i === 4 ? .15 : .095, s = sin(q), c = cos(q); return [...line(s * .8, c * .8 + .04, s * .68, c * .66 + .04, r, r * .6), ...line(s * .68, -c * .78 - .04, s * .58, -c * .64 - .04, r * .9, r * .5)]; })] },
  stitched: { label: 'Stitched cut', scar: true, strokes: [...cut(-.95, -.12, .95, .12, .06, .085), ...[-.66, -.33, 0, .33, .66].flatMap(x => line(x - .05, x * .13 + .3, x + .05, x * .13 - .3, .04))] },
  burn: { label: 'Burn', scar: true, strokes: [...line(-.35, .2, .3, .1, .4, .45), ...line(-.1, -.3, .35, -.35, .35, .28), ...dot(-.55, -.2, .22), ...dot(.62, .42, .17), ...dot(.1, .6, .2), ...dot(-.72, .52, .1), ...dot(.78, -.12, .12), ...dot(-.3, -.75, .1)] },

  stripes: { label: 'Stripes', strokes: [-.58, 0, .58].flatMap(y => line(-.8, y, .8, y, .16, .1)) },
  bar: { label: 'Broad stripe', strokes: line(0, .72, 0, -.72, .24) },
  hand: { label: 'Handprint', strokes: [...line(-.2, -.42, .2, -.42, .3), ...line(-.22, -.2, .24, -.16, .26), ...line(-.36, .1, -.5, .52, .1, .095), ...line(-.12, .16, -.16, .8, .105, .1), ...line(.12, .16, .16, .84, .105, .1), ...line(.35, .1, .47, .62, .095, .085), ...line(-.42, -.42, -.8, -.02, .12, .1)] },
  paw: { label: 'Paw print', strokes: [...line(-.24, -.44, .24, -.44, .26), ...line(0, -.12, 0, -.35, .24, .34), ...line(-.66, .08, -.62, .2, .16, .13), ...line(-.26, .5, -.24, .66, .17, .13), ...line(.26, .5, .24, .66, .17, .13), ...line(.66, .08, .62, .2, .16, .13)] },
  spiral: { label: 'Spiral', strokes: path(t => { const a = t * 5 * PI, r = .06 + .8 * t; return [r * cos(a), r * sin(a)]; }, t => .075 + .045 * t, 56) },
  sun: { label: 'Sun', strokes: [...arc(0, 0, .4, 0, 360, .085, 24), ...dot(0, 0, .12), ...Array.from({ length: 10 }, (_, i) => { const a = i * PI / 5; return [cos(a) * .64, sin(a) * .64, .085, cos(a) * .98, sin(a) * .98, .03]; })] },
  moon: { label: 'Crescent moon', strokes: arc(.12, 0, .68, 50, 310, t => .02 + .24 * sin(PI * t) ** 1.2, 28) },
  chevrons: { label: 'Chevrons', strokes: [.62, .1, -.42].flatMap(y => zig([[-.72, y], [0, y - .42], [.72, y]], .1)) },
  bolt: { label: 'Lightning', strokes: [...line(.3, .95, -.32, .02, .07, .13), ...line(-.32, .02, .3, .1, .12), ...line(.3, .1, -.28, -.95, .13, .03)] },
  dots: { label: 'Row of dots', strokes: [-.8, -.4, 0, .4, .8].flatMap((x, i) => dot(x, 0, .15 - abs(i - 2) * .02)) },
  rings: { label: 'Rings', band: true, strokes: [...line(-1, .52, 5, .52, .2), ...line(-1, -.42, 5, -.42, .34)] },
  zigzag: { label: 'Zigzag band', band: true, strokes: [...zig([[-1, -.45], [0, .45], [1, -.45], [2, .45], [3, -.45], [4, .45], [5, -.45]], .15), ...[1, 3].flatMap(x => dot(x, .5, .13))] },
  fangs: { label: 'Fang band', band: true, strokes: [...line(-1, .62, 5, .62, .22), ...[0, 1, 2, 3, 4].flatMap(x => line(x, .5, x, -.75, .36, .02))] },
};
export const SHAPE_IDS = Object.keys(SHAPES);

// Distance to the edge of a shape, negative inside.
export function distance(shape, x, y) {
  let d = 9; for (const [ax, ay, ar, bx, by, br] of shape.strokes) { const ux = bx - ax, uy = by - ay, l = ux * ux + uy * uy, t = l ? max(0, min(1, ((x - ax) * ux + (y - ay) * uy) / l)) : 0; d = min(d, hypot(x - ax - ux * t, y - ay - uy * t) - ar - (br - ar) * t); }
  return d;
}
// The picture for one shape, rows from the bottom up: 0 is half a unit outside, 255 half a unit inside.
export function bakeShape(id) {
  const N = FIELD_SIZE, out = new Uint8Array(N * N), s = SHAPES[id];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + .5) / N, v = ((j + .5) / N * 2 - 1) * EDGE; out[j * N + i] = round(255 * max(0, min(1, .5 - distance(s, s.band ? u * 4 : (u * 2 - 1) * EDGE, v)))); }
  return out;
}
// The same strokes as an SVG path, for the buttons.
export function icon(id) {
  const s = SHAPES[id], q = v => +v.toFixed(3), k = s.band ? .5 : 1, X = x => s.band ? x * .5 - 1 : x; // a band shows the half of it that faces you
  return s.strokes.map(([ax, ay, ar, bx, by, br]) => {
    const x1 = X(ax), y1 = -ay * k, r1 = ar * k, x2 = X(bx), y2 = -by * k, r2 = br * k, l = hypot(x2 - x1, y2 - y1), ring = (x, y, r) => `M${q(x - r)} ${q(y)}a${q(r)} ${q(r)} 0 1 1 ${q(2 * r)} 0a${q(r)} ${q(r)} 0 1 1 ${q(-2 * r)} 0z`;
    if (l < 1e-6) return ring(x1, y1, r1); const nx = -(y2 - y1) / l, ny = (x2 - x1) / l;
    return ring(x1, y1, r1) + ring(x2, y2, r2) + `M${q(x1 - nx * r1)} ${q(y1 - ny * r1)}L${q(x2 - nx * r2)} ${q(y2 - ny * r2)}L${q(x2 + nx * r2)} ${q(y2 + ny * r2)}L${q(x1 + nx * r1)} ${q(y1 + ny * r1)}z`;
  }).join('');
}

// Places, on the sculpted model in metres (the other base models share its vertices). at: a point near the skin. up: which way the shape
// stands there. r: half the size of a shape at x1. flat: project straight onto
// the skin along this direction, for spots with a hole such as the eye. A place without `middle` exists on both sides; at is then the creature's left.
// For bands: the limb's bones, the two joints it runs between, how far along it lies, and its radius.
export const PLACES = {
  eye: { label: 'Over the eye', at: [.058, 2.165, .40], r: .075, face: true, flat: [.15, 0, 1] }, brow: { label: 'Forehead', at: [0, 2.245, .385], r: .068, face: true, middle: true }, cheek: { label: 'Cheek', at: [.115, 2.12, .32], r: .062, face: true }, muzzle: { label: 'Muzzle', at: [0, 2.16, .52], r: .05, face: true, middle: true },
  breast: { label: 'Breastbone', at: [0, 1.66, .25], r: .15, middle: true }, chest: { label: 'Chest', at: [.17, 1.68, .24], r: .14 }, belly: { label: 'Belly', at: [0, 1.36, .22], r: .13, middle: true }, ribs: { label: 'Ribs', at: [.30, 1.50, .02], r: .13 },
  shoulder: { label: 'Shoulder', at: [.50, 1.80, .02], r: .115 }, upperArm: { label: 'Upper arm', at: [.58, 1.62, -.05], r: .10, band: { bones: [9, 10, 11], from: 'upperArm', to: 'forearm', t: .62, r: .09 } }, forearm: { label: 'Forearm', at: [.70, 1.27, .0], r: .095, band: { bones: [10, 11, 12], from: 'forearm', to: 'hand', t: .5, r: .08 } },
  back: { label: 'Upper back', at: [0, 1.75, -.3], r: .2, middle: true }, blade: { label: 'Shoulder blade', at: [.22, 1.74, -.28], r: .15 }, loins: { label: 'Lower back', at: [0, 1.32, -.24], r: .14, middle: true },
  thigh: { label: 'Thigh', at: [.32, .92, .1], r: .13, band: { bones: [0, 13, 14], from: 'thigh', to: 'shin', t: .55, r: .13 } }, shin: { label: 'Lower leg', at: [.34, .55, .02], r: .09, band: { bones: [13, 14, 15], from: 'shin', to: 'metatarsus', t: .4, r: .08 } }, tail: { label: 'Tail', middle: true, band: { bones: [6, 7, 8], from: 'tail2', to: 'tail3', t: .3, r: .08 } },
};
export const placesFor = shape => Object.keys(PLACES).filter(p => SHAPES[shape].band ? PLACES[p].band : PLACES[p].at);
export const PAINTS = { White: '#e9e4d8', Ochre: '#c4862a', Red: '#a3231a', Blue: '#2456a8', Green: '#3f7a4c', Black: '#0d0c0d' };
const START = { claws: 'chest', slash: 'eye', cross: 'shoulder', bite: 'shoulder', stitched: 'ribs', burn: 'thigh', stripes: 'cheek', bar: 'eye', hand: 'chest', paw: 'blade', spiral: 'shoulder', sun: 'back', moon: 'shoulder', chevrons: 'breast', bolt: 'upperArm', dots: 'muzzle', rings: 'upperArm', zigzag: 'forearm', fangs: 'upperArm' };
// slider: [key, label for paint, label for scars, min, max, default]
export const RANGES = { size: [.4, 1.8, 1], turn: [-180, 180, 0], x: [-1, 1, 0], y: [-1, 1, 0], strength: [.1, 1, .9], age: [0, 1, .6] };
export const newMark = shape => ({ shape, place: START[shape], side: 'left', color: shape === 'hand' || shape === 'bar' ? PAINTS.Red : PAINTS.White, ...Object.fromEntries(Object.entries(RANGES).map(([k, r]) => [k, r[2]])), ...(shape === 'burn' ? { strength: .8 } : {}) });
// Marks read from a saved design: anything unknown is dropped, numbers are kept in range.
export function cleanMarks(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(m => m && Object.hasOwn(SHAPES, m.shape)).slice(0, MAX_MARKS).map(m => {
    const o = newMark(m.shape); if (placesFor(m.shape).includes(m.place)) o.place = m.place; if (['left', 'right', 'both'].includes(m.side)) o.side = m.side; if (/^#[0-9a-f]{6}$/i.test(m.color)) o.color = m.color;
    for (const [k, [lo, hi]] of Object.entries(RANGES)) if (Number.isFinite(m[k])) o[k] = +max(lo, min(hi, m[k])).toFixed(3); return o;
  });
}

const NONE = 0x80008000, pack = (u, v) => ((round(max(-1, min(1, u)) * 32767) & 0xffff) | round(max(-1, min(1, v)) * 32767) << 16) >>> 0;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return a.map(v => v / l); };

// Flattens the skin around a place, so that shapes bend with the body and never reach through it to the other side.
export class MarkMaps {
  constructor(model) { this.m = model; this.maps = new Map(); }

  // neighbours, normals and places of the skin, with vertices split by the texture atlas joined again
  #skin() {
    if (this.P) return; const { _canon: R, weld: W, part, vertexCount: n } = this.m, F = this.m.arrays.index, g = this.m.groups.find(g => g.name === 'skin'), N = this.m.header.weldCount, P = this.P = new Float32Array(N * 3), Q = this.N = new Float32Array(N * 3), deg = new Uint32Array(N + 1); this.first = new Int32Array(N).fill(-1);
    for (let i = 0; i < n; i++) if (!part[i]) { const w = W[i]; if (this.first[w] < 0) { this.first[w] = i; for (let k = 0; k < 3; k++) P[w * 3 + k] = R[i * 4 + k]; } }
    const at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], end = g.start + g.count;
    for (let t = g.start; t < end; t += 3) { const a = W[F[t]], b = W[F[t + 1]], c = W[F[t + 2]], A = at(a), q = cross(sub(at(b), A), sub(at(c), A)); for (const v of [a, b, c]) { deg[v + 1] += 2; for (let k = 0; k < 3; k++) Q[v * 3 + k] += q[k]; } }
    for (let i = 0; i < N; i++) deg[i + 1] += deg[i]; const fill = deg.slice(), L = this.links = new Uint32Array(deg[N]); this.start = deg;
    for (let t = g.start; t < end; t += 3) for (let k = 0; k < 3; k++) { const a = W[F[t + k]]; L[fill[a]++] = W[F[t + (k + 1) % 3]]; L[fill[a]++] = W[F[t + (k + 2) % 3]]; }
    for (let r = 0; r < 4; r++) { const S = Q.slice(); for (let i = 0; i < N; i++) { const l = hypot(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) S[i * 3 + k] /= l; } Q.set(S); if (r < 3) for (let i = 0; i < N; i++) for (let e = deg[i]; e < deg[i + 1]; e++) for (let k = 0; k < 3; k++) Q[i * 3 + k] += S[L[e] * 3 + k] * .5; }
  }
  #nearest(p) { let b = 9, k = 0; const { P, first } = this; for (let i = 0; i < first.length; i++) if (first[i] >= 0) { const d = hypot(P[i * 3] - p[0], P[i * 3 + 1] - p[1], P[i * 3 + 2] - p[2]); if (d < b) { b = d; k = i; } } return k; }

  // which way the skin faces around a place, whatever the groove or bump right in the middle of it does
  #facing(seed, p) { const { P, N, first } = this, o = [0, 0, 0], c = [0, 1, 2].map(k => N[seed * 3 + k]); for (let i = 0; i < first.length; i++) if (first[i] >= 0 && hypot(P[i * 3] - P[seed * 3], P[i * 3 + 1] - P[seed * 3 + 1], P[i * 3 + 2] - P[seed * 3 + 2]) < p.r * .5) { const n = [0, 1, 2].map(k => N[i * 3 + k]); if (dt(n, c) > 0) for (let k = 0; k < 3; k++) o[k] += n[k]; } if (p.middle) o[0] = 0; return unit(o); }

  /** The vertex in the middle of a place, for turning the camera to it. */
  vertex(mark) { this.#skin(); const p = PLACES[mark.place]; if (!p.at || SHAPES[mark.shape].band) return -1; return this.first[this.#nearest(mark.side === 'right' && !p.middle ? [-p.at[0], p.at[1], p.at[2]] : p.at)]; }

  /** For every vertex, where it lies on the flattened skin: two 16-bit numbers, in metres. For a band: share of the way around, and metres along. */
  get(shape, place, side) {
    const p = PLACES[place], band = !!SHAPES[shape].band, both = p.middle ? 'left' : side, key = [band, place, both].join(); let out = this.maps.get(key); if (out) return { key, map: out };
    this.#skin(); const { m } = this, best = new Float32Array(this.first.length).fill(9), uv = new Uint32Array(this.first.length).fill(NONE);
    for (const s of both === 'both' ? [1, -1] : both === 'right' ? [-1] : [1]) band ? 0 : this.#flatten(p, s, best, uv);
    out = new Uint32Array(m.vertexCount).fill(NONE);
    if (band) for (const s of both === 'both' ? [1, -1] : both === 'right' ? [-1] : [1]) this.#around(p, s, out);
    else for (let i = 0; i < out.length; i++) if (!m.part[i]) out[i] = uv[m.weld[i]];
    this.maps.set(key, out); return { key, map: out };
  }

  // Walks outward from the middle, nearest vertices first, and lays each step flat: an approximate exponential map (Schmidt et al. 2006).
  #flatten(p, s, best, out) {
    const { P, N, links, start } = this, C = [p.at[0] * s, p.at[1], p.at[2]], seed = this.#nearest(C), n0 = p.flat ? unit([p.flat[0] * s, p.flat[1], p.flat[2]]) : this.#facing(seed, p), reach = min(.6, p.r * 3.4);
    const up = unit(sub(p.up ?? [0, 1, 0], n0.map(v => v * dt(p.up ?? [0, 1, 0], n0)))), right = cross(up, n0).map(v => v * s), at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; // the right side is the mirror image
    const far = new Map([[seed, 0]]), done = new Map(), heap = [[0, seed]];
    const push = e => { let i = heap.push(e) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
    const pop = () => { const o = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return o; };
    const o0 = sub(at(seed), C);
    while (heap.length) {
      const [d, i] = pop(); if (done.has(i)) continue; let u = 0, v = 0, all = 0; const X = at(i);
      if (i === seed) { u = dt(o0, right); v = dt(o0, up); all = 1; }
      else for (let e = start[i]; e < start[i + 1]; e++) {
        const r = done.get(links[e]); if (!r) continue; const j = links[e], nr = [N[j * 3], N[j * 3 + 1], N[j * 3 + 2]], step = sub(X, at(j)), l = hypot(...step) || 1e-6, h = dt(step, nr);
        let f = step.map((x, k) => x - nr[k] * h); const w = cross(nr, n0), c = dt(nr, n0), wf = cross(w, f), k = dt(w, f) / max(.2, 1 + c); f = f.map((x, q) => x * c + wf[q] + w[q] * k); // turn the step into the plane of the middle
        const g = l / (hypot(...f) || 1), y = 1 / l; u += (r[0] + dt(f, right) * g) * y; v += (r[1] + dt(f, up) * g) * y; all += y;
      }
      if (p.flat) { const q = sub(X, C); u = dt(q, right); v = dt(q, up); all = dt([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], n0) > .1 ? 1 : 1e-9; }
      u /= all; v /= all; done.set(i, [u, v]); if (d < best[i]) { best[i] = d; out[i] = pack(u, v); }
      for (let e = start[i]; e < start[i + 1]; e++) { const j = links[e]; if (done.has(j)) continue; const q = d + hypot(...sub(at(j), X)); if (q < reach && q < (far.get(j) ?? 9)) { far.set(j, q); push([q, j]); } }
    }
  }
  #around(p, s, out) {
    const { _canon: R, _bi: bi, part, vertexCount: n } = this.m, J = this.m._own.joints, b = p.band, flip = v => [v[0] * s, v[1], v[2]], A = flip(J[b.from]), B = flip(J[b.to]), ax = unit(sub(A, B)), mid = A.map((v, k) => v + (B[k] - v) * b.t), front = unit(sub([0, 0, 1], ax.map(v => v * ax[2]))), side = cross(ax, front);
    const bones = b.bones.map(k => s < 0 && k >= 9 ? k + 8 : k);
    for (let i = 0; i < n; i++) if (!part[i] && bones.includes(bi[i * 6]) && (p.middle || R[i * 4] * s > .04)) { const d = [R[i * 4] - mid[0], R[i * 4 + 1] - mid[1], R[i * 4 + 2] - mid[2]], v = dt(d, ax); if (abs(v) < .3) out[i] = pack(abs(Math.atan2(dt(d, side), dt(d, front))) / PI, v); }
  }

  /** What the renderer needs to draw a list of marks. */
  draw(marks) {
    return marks.map(m => { const s = SHAPES[m.shape], p = PLACES[m.place], a = m.turn * PI / 180, r = s.band ? p.band.r * .62 : p.r, { key, map } = this.get(m.shape, m.place, m.side);
      return { key, map, layer: SHAPE_IDS.indexOf(m.shape), scar: !!s.scar, band: !!s.band, size: r * m.size, cos: s.band ? 1 : cos(a), sin: s.band ? 0 : sin(a), shift: s.band ? [sin(a) * p.band.r * .9, m.y * p.band.r * 1.6] : [m.x * p.r, m.y * p.r], color: m.color, strength: m.strength, age: m.age }; });
  }
}
