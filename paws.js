// Turns the plain hands and feet of werewolf.bin into paws, once at load: finer triangles on palms and soles, slightly shorter fingers, raised
// pads, and short fur between them. All of it is measured on the sculpted model, left side (metres; palm toward -X, fingers down, thumb toward +Z;
// toes toward +Z). readBase in werewolf-model.js carries the result over to the other base models, scaled to the size of their hands and feet.
import { CHAINS, LONG, bakeFingers, shorten } from './pose.js';

// The palm: ellipses given by middle [z, y], half width, half height, and tilt (radians, + turns the lower end toward the thumb).
// The lobes of a pad melt into one; a crease stays between pads.
const PALM = [
  { rise: .0125, lobes: [[.127, .922, .024, .024, .4], [.092, .915, .031, .031, 0], [.054, .918, .029, .028, 0], [.019, .936, .021, .024, -.4]] }, // arch below the fingers
  { rise: .0165, lobes: [[.121, .984, .037, .046, .42]] },  // ball of the thumb
  { rise: .0130, lobes: [[.050, .986, .032, .040, -.15]] }, // heel of the hand
];
// One pad under each fingertip, index to little finger and thumb: half width, half length, how far back from the last joint, height
const TIPS = [[.0195, .026, .008, .0085], [.0205, .028, .008, .009], [.0200, .027, .008, .009], [.0180, .024, .007, .008], [.0225, .028, .006, .009]];
// The sole: middle [x, z], half width, half length, tilt (+ turns the front end toward the outside). One pad of three lobes, its point toward the toes, and one pad under each toe
const SOLE = { rise: .0135, lobes: [[.288, .034, .053, .046, 0], [.243, -.010, .044, .036, .35], [.333, -.010, .044, .036, -.35]] };
const TOES = [[.190, .125, .0245, .032, -.12], [.251, .149, .0265, .034, -.04], [.322, .147, .0265, .034, .06], [.385, .117, .0245, .032, .18]], TOE_RISE = .0125;
const FLAT = [.024, .016];                       // the round sole is first flattened to this height, this softly, so the pads end up where the sole touched the ground
const CREASE = .0022, MELT = .020, EDGE = .008; // half width of the creases; how softly lobes join; how gradually the mask runs across a pad's edge (more than one triangle)
const FUR = [.009, .013];                        // length between the pads: on the fingers, on the palm

const cl = (x, a, b) => x < a ? a : x > b ? b : x, sst = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k / 4; };
const oval = (u, v, a, b) => (1 - Math.hypot(u / a, v / b)) * Math.min(a, b);            // about the distance inside the edge
const dome = (d, r) => d <= 0 ? 0 : Math.sqrt(1 - (1 - Math.min(d / r, 1)) ** 2);       // steep at the edge, flat on top

const HAND = [12, 20], FOOT = [16, 24], on_ = (raw, i, set) => { let w = 0; for (let k = i * 6; k < i * 6 + 6; k++) if (raw.weights[k] && set.includes(raw.bones[k])) w += raw.weights[k]; return w; }, onHand = (raw, i) => on_(raw, i, HAND), onFoot = (raw, i) => on_(raw, i, FOOT);

function normals(raw, H, hand) { // for the skin of hands and feet only
  const N = new Float32Array(H.weldCount * 3), P = raw.rest, F = raw.index, g = H.groups[0];
  for (let t = g.start; t < g.start + g.count; t += 3) { if (!hand[F[t]] && !hand[F[t + 1]] && !hand[F[t + 2]]) continue; const [a, b, c] = [F[t] * 3, F[t + 1] * 3, F[t + 2] * 3], n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); for (let k = 0; k < 3; k++) { const o = raw.weld[F[t + k]] * 3; N[o] += n[0]; N[o + 1] += n[1]; N[o + 2] += n[2]; } }
  return i => { const o = raw.weld[i] * 3; return nrm([N[o], N[o + 1], N[o + 2]]); };
}

/** Split each triangle of palms and soles in four. New vertices go at the end; returns the two old ones each lies between. */
function refine(raw, H) {
  const hand = Uint8Array.from({ length: H.vertexCount }, (_, i) => onHand(raw, i) + onFoot(raw, i) > 0 ? 1 : 0), n0 = H.vertexCount, F = raw.index, W = raw.weld, g = H.groups[0], bare = new Uint8Array(n0), cut = new Map(), key = (a, b) => a < b ? a * H.weldCount + b : b * H.weldCount + a, N = normals(raw, H, hand);
  for (let i = 0; i < n0; i++) bare[i] = !raw.part[i] && raw.regions[i * 16 + 11] > 20 && Math.max(onHand(raw, i), onFoot(raw, i)) > 100 ? 1 : 0;
  const near = new Uint8Array(H.weldCount);
  for (let t = g.start; t < g.start + g.count; t += 3) if (bare[F[t]] || bare[F[t + 1]] || bare[F[t + 2]]) for (let k = 0; k < 3; k++) { const a = W[F[t + k]], b = W[F[t + (k + 1) % 3]]; near[a] = near[b] = 1; if (!cut.has(key(a, b))) cut.set(key(a, b), H.weldCount + cut.size); }
  const pairs = [], welds = [], made = new Map(), skin = [];
  const mid = (a, b) => { const e = near[W[a]] && near[W[b]] ? cut.get(key(W[a], W[b])) : undefined; if (e === undefined) return -1; const k = a < b ? a * n0 + b : b * n0 + a; let v = made.get(k); if (v === undefined) { made.set(k, v = n0 + welds.length); pairs.push(Math.min(a, b), Math.max(a, b)); welds.push(e); } return v; };
  for (let t = g.start; t < g.start + g.count; t += 3) {
    const v = [F[t], F[t + 1], F[t + 2]], m = [0, 1, 2].map(k => mid(v[k], v[(k + 1) % 3])), c = m.filter(x => x >= 0).length;
    if (!c) skin.push(...v);
    else if (c === 3) skin.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
    else if (c === 1) { const k = m.findIndex(x => x >= 0), [a, b, d] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]]; skin.push(a, m[k], d, m[k], b, d); }
    else { const k = (m.findIndex(x => x < 0) + 1) % 3, [a, b, d] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]], p = m[k], q = m[(k + 1) % 3]; skin.push(p, b, q, a, p, q, a, q, d); }
  }
  const more = welds.length, grow = (k, w) => { const o = new raw[k].constructor((n0 + more) * w); o.set(raw[k]); for (let j = 0; j < more; j++) for (let c = 0; c < w; c++) o[(n0 + j) * w + c] = (raw[k][pairs[j * 2] * w + c] + raw[k][pairs[j * 2 + 1] * w + c]) / 2; raw[k] = o; };
  const { bones, weights } = raw; for (const [k, w] of [['rest', 3], ['uv', 2], ['regions', 16], ['groom', 3], ['furLength', 1], ['ao', 1], ['part', 1], ['weld', 1], ['bones', 6], ['weights', 6]]) grow(k, w);
  for (let j = 0; j < more; j++) {
    const v = n0 + j, a = pairs[j * 2], b = pairs[j * 2 + 1], sum = new Map(); raw.weld[v] = welds[j];
    for (const i of [a, b]) for (let k = i * 6; k < i * 6 + 6; k++) if (weights[k]) sum.set(bones[k], (sum.get(bones[k]) || 0) + weights[k]);
    const top = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 6), all = top.reduce((s, e) => s + e[1], 0); let left = 255;
    for (let k = 0; k < 6; k++) { const w = k < top.length ? Math.round(top[k][1] / all * 255) : 0; raw.bones[v * 6 + k] = w ? top[k][0] : 0; raw.weights[v * 6 + k] = w; left -= w; } raw.weights[v * 6] += left;
    // follow the curve of the surface instead of the flat triangle
    const e = [0, 1, 2].map(c => raw.rest[b * 3 + c] - raw.rest[a * 3 + c]), na = N(a), nb = N(b), da = dot(e, na), db = dot(e, nb); for (let c = 0; c < 3; c++) raw.rest[v * 3 + c] += (db * nb[c] - da * na[c]) / 8;
  }
  const extra = skin.length - g.count, index = new Uint32Array(F.length + extra); index.set(F.subarray(0, g.start)); index.set(skin, g.start); index.set(F.subarray(g.start + g.count), g.start + skin.length); raw.index = index;
  H.groups = H.groups.map((q, i) => i ? { ...q, start: q.start + (q.count ? extra : 0) } : { ...q, count: skin.length });
  H.vertexCount += more; H.weldCount += cut.size; H.indexCount = index.length; return pairs;
}

/** Works on the arrays of werewolf.bin and its header in place. Returns a function that does the same to the places of another base model. */
export function makePaws(raw, H) {
  const n0 = H.vertexCount, pairs = refine(raw, H), n = H.vertexCount, flat = raw.rest.slice(), P = raw.rest, R = raw.regions;
  const list = [], feet = [], hand = new Uint8Array(n); for (let i = 0; i < n; i++) { const w = onHand(raw, i); if (w) hand[i] = 1; if (w > 60) { hand[i] = 2; list.push(i); } else if (onFoot(raw, i)) { hand[i] = 1; if (!raw.part[i]) feet.push(i); } }
  const at = i => [Math.abs(P[i * 3]), P[i * 3 + 1], P[i * 3 + 2]], put = (i, p) => { const s = P[i * 3] < 0 ? -1 : 1; P[i * 3] = p[0] * s; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2]; };

  // shorter fingers. Claws keep their size and move with the fingertip
  const four = new Float32Array(n * 4), fill = () => { for (const i of list) for (let k = 0; k < 3; k++) four[i * 4 + k] = P[i * 3 + k]; }; fill(); const long = bakeFingers(four, n, i => hand[i] > 1, LONG), tags = H.partTags.map(t => [...t]);
  const moved = new Map(); for (let k = 0; k < long.length; k += 6) { const i = long[k], p = raw.part[i]; if (!p) put(i, shorten(at(i), long[k + 1])); else moved.set(p, long[k + 1]); }
  for (const [p, f] of moved) { const t = tags[p], a = [Math.abs(t[0]), t[1], t[2]], b = shorten(a, f), d = sub(b, a); H.partTags[p] = [t[0] < 0 ? -b[0] : b[0], b[1], b[2]]; for (const i of list) if (raw.part[i] === p) put(i, at(i).map((c, k) => c + d[k])); }

  // which finger each vertex is on, then the pads
  fill(); const on = new Map(), F = bakeFingers(four, n, i => hand[i] > 1); for (let k = 0; k < F.length; k += 6) on.set(F[k], [F[k + 1], F[k + 3]]);
  const N = normals(raw, H, hand), face = i => { const v = N(i); return P[i * 3] < 0 ? [-v[0], v[1], v[2]] : v; }, skin = list.filter(i => !raw.part[i]);
  const tips = CHAINS.map((c, f) => { // each tip pad faces the way the bare skin under the last joint did
    const e = nrm(sub(c[3], c[2])), sum = [0, 0, 0]; for (const i of skin) if (on.get(i)?.[0] === f && R[i * 16 + 11] > 200 && dot(sub(at(i), c[2]), e) > 0) face(i).forEach((v, k) => { sum[k] += v; });
    const o = dot(sum, e), up = nrm(sum.map((v, k) => v - e[k] * o)); return { e, up, side: cross(e, up), mid: c[3].map((v, k) => v - e[k] * TIPS[f][2]) };
  });
  const out = [];
  for (const i of skin) {
    const p = at(i), v = face(i), was = R[i * 16 + 11] / 255; if (was < .02) continue; const [f, w] = on.get(i) || [0, 0];
    // the palm. Where two pads would overlap, the crease runs halfway between them
    const all = PALM.map(({ lobes }) => lobes.map(([z, y, a, b, r]) => { const c = Math.cos(r), s = Math.sin(r), Z = p[2] - z, Y = p[1] - y; return oval(c * Z + s * Y, c * Y - s * Z, a, b); }).reduce((a, b) => join(a, b, MELT))), side = (-v[0] - .1) * .03;
    let d = Math.min(all.reduce((a, b) => join(a, b, .024)), side), h = 0, ao = 1;
    PALM.forEach((q, k) => { const other = Math.max(...all.filter((_, j) => j !== k)); h = Math.max(h, q.rise * dome(Math.min(all[k], side, (all[k] - other) / 2 - CREASE), .017)); });
    if (d > 0) ao = .5 + .5 * sst(0, .5, h / .012);
    let dir = nrm([-.1, -1, 0]);
    if (w > 0) { const t = tips[f], q = sub(p, t.mid), T = TIPS[f], e = Math.min(oval(dot(q, t.side), dot(q, t.e), T[0], T[1]), (dot(v, t.up) - .05) * .03); dir = nrm(dir.map((c, k) => c + (t.e[k] - c) * w)); if (w > .5 && e > d) { d = e; h = T[3] * dome(d, .013); ao = 1; } }
    dress(i, v, d, p.map((c, k) => c + v[k] * h), ao, FUR[1] + (FUR[0] - FUR[1]) * w, dir);
  }
  for (const i of feet) {
    const p = at(i), v = face(i), was = R[i * 16 + 11] / 255, q = [p[0], join(p[1], FLAT[0], FLAT[1]), p[2]]; if (was < .02) { if (q[1] !== p[1]) out.push([i, q]); continue; }
    const under = (-v[1] - .15) * .03, at2 = ([x, z, a, b, r]) => { const c = Math.cos(r), s = Math.sin(r), X = p[0] - x, Z = p[2] - z; return oval(c * X - s * Z, s * X + c * Z, a, b); };
    const lobes = SOLE.lobes.map(at2), sole = Math.min(lobes.reduce((a, b) => join(a, b, .028)), under), toe = Math.min(Math.max(...TOES.map(at2)), under);
    const h = sole > toe ? SOLE.rise * (.7 * dome(sole, .016) + .3 * dome(Math.min(Math.max(...lobes), under), .024)) : TOE_RISE * dome(toe, .015), down = nrm([v[0], v[1] - 1, v[2]]);
    dress(i, v, Math.max(sole, toe), q.map((c, k) => c + down[k] * h), 1, FUR[1], [0, -.1, 1]);
  }
  function dress(i, v, d, to, ao, fur, dir) { // where the vertex goes, and what covers it
    const pad = cl(.5 + d / EDGE, 0, 1); out.push([i, to]);
    R[i * 16 + 15] = Math.round(pad * 255); R[i * 16 + 11] = Math.round(sst(.15, .6, pad) * 255); R[i * 16 + 13] = 255; raw.ao[i] *= ao;
    raw.furLength[i] = Math.max(raw.furLength[i], Math.round(1000 * fur));
    const l = dot(dir, v), s = P[i * 3] < 0 ? -1 : 1, g = nrm(dir.map((c, k) => c - v[k] * l)); for (let k = 0; k < 3; k++) raw.groom[i * 3 + k] = Math.round(g[k] * (k ? 1 : s) * 32767);
  }
  for (const [i, p] of out) put(i, p);

  const shift = []; for (const i of [...list, ...feet]) for (let k = 0; k < 3; k++) if (P[i * 3 + k] !== flat[i * 3 + k]) { shift.push(i); break; }
  for (let i = n0; i < n; i++) for (let k = 0; k < 3; k++) flat[i * 3 + k] = (flat[pairs[(i - n0) * 2] * 3 + k] + flat[pairs[(i - n0) * 2 + 1] * 3 + k]) / 2;
  const moves = [...new Set([...shift, ...Array.from({ length: n - n0 }, (_, j) => n0 + j)])];
  const foot = new Set(feet), spread = (X, w) => { let m = 0, s = 0; const l = feet.filter(i => i < n0 && X[i * w] > 0); for (const i of l) m += X[i * w + 2]; m /= l.length; for (const i of l) s += (X[i * w + 2] - m) ** 2; return Math.sqrt(s / l.length); }, long0 = spread(flat, 3);
  return (rest, size) => { // rest: x y z 0 for every vertex, with the first n0 filled in
    for (let i = n0; i < n; i++) for (let k = 0; k < 3; k++) rest[i * 4 + k] = (rest[pairs[(i - n0) * 2] * 4 + k] + rest[pairs[(i - n0) * 2 + 1] * 4 + k]) / 2;
    const s = spread(rest, 4) / long0; for (const i of moves) for (let k = 0; k < 3; k++) rest[i * 4 + k] += (P[i * 3 + k] - flat[i * 3 + k]) * (foot.has(i) ? s : size);
  };
}
