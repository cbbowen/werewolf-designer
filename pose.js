// Poses: a second skinning pass on top of the body sliders. The sliders decide how big every part is;
// a pose only turns bones, so feet stay planted and hands reach the ground on any build.
//
// Angles are radians. Directions are for a creature facing +Z, written for its left side (+X outward);
// the right side uses the same numbers mirrored. Positive pitch tips forward.
//   root [x, y, z]    pelvis offset from standing, metres on the default build
//   pelvis, spine, chest, neck, head [pitch, yaw, roll], each relative to the part below it
//   tail [[pitch, yaw] x 3]    measured in the world, positive lifts the tail
//   arms { up, fore: directions of upper arm and forearm; hand, palm: where the fingers point and the palm faces; grip }
//        or { ground: [x, z] } to plant the palm that far from the shoulder, or { touch: [x, y, z], off } to rest it on the body
//   legs { foot: [x, y, z] offset, yaw, pitch, hock: pitch of the long foot bone, knee: direction the knee points }
const { sin, cos, sqrt, max, min, hypot, acos, PI } = Math;
const GRIP = { // curl of the three knuckles, spread, then the thumb's three knuckles and its spread
  relaxed: [0, 0, 0, 0, 0, 0, 0, 0], claw: [-.30, .55, .60, .15, -.25, .45, .45, .35], open: [-.12, -.10, .05, .14, -.2, 0, 0, .5],
  fist: [1.0, 1.25, .75, 0, .55, .6, .5, -.25], flat: [-.28, -.05, .42, .17, -.25, .1, .35, .45], reach: [-.15, .35, .5, .2, -.3, .3, .4, .5],
};
const LOW_ARM = { up: [.46, -.86, -.20], fore: [.22, -.86, .46], hand: [.02, -.93, .36], palm: [-.92, 0, .30], grip: 'claw' };
export const POSES = {
  stand: { label: 'Standing' },
  claw: { label: 'Raised claw', jaw: .62, root: [-.03, -.07, .02], pelvis: [.05, -.12, 0], spine: [.02, -.12, .04], chest: [.02, -.20, .06], neck: [-.04, .18, 0], head: [-.10, .24, -.06], tail: [[.35, .25], [.45, .45], [.75, .6]],
    right: { up: [.80, .42, .20], fore: [.18, .90, .42], hand: [-.05, .84, .54], palm: [0, -.5, .86], grip: 'claw' }, left: { up: [.62, -.74, .06], fore: [.18, -.42, .88], hand: [-.10, -.1, 1], palm: [-.35, .90, .1], grip: 'claw' },
    legs: { left: { foot: [.10, 0, .24], yaw: .25 }, right: { foot: [.08, 0, -.20], yaw: .35 } } },
  howl: { label: 'Howl', jaw: .52, lids: -.7, root: [0, -.05, .06], pelvis: [-.10, 0, 0], spine: [-.12, 0, 0], chest: [-.16, 0, 0], neck: [-.34, 0, 0], head: [-.62, 0, 0], tail: [[-.10, 0], [.05, .1], [.25, .2]],
    arms: { up: [.55, -.76, -.34], fore: [.42, -.78, .40], hand: [.25, -.80, .50], palm: [-.35, .2, .9], grip: 'claw' }, legs: { left: { foot: [.09, 0, .10], yaw: .22 }, right: { foot: [.09, 0, -.06], yaw: .22 } } },
  prowl: { label: 'Prowl', jaw: .34, root: [0, -.30, -.10], pelvis: [.42, .08, 0], spine: [.16, .06, 0], chest: [.12, .08, 0], neck: [-.22, -.06, 0], head: [-.38, -.14, 0], tail: [[.75, 0], [.65, -.2], [.55, -.4]],
    left: { up: [.55, -.70, .42], fore: [.05, -.42, .90], hand: [-.08, -.42, .90], palm: [-.45, -.80, -.3], grip: 'claw' }, right: { up: [.72, -.62, .02], fore: [.25, -.66, .70], hand: [0, -.50, .86], palm: [-.50, -.75, -.3], grip: 'claw' },
    legs: { left: { foot: [.10, 0, .34], yaw: .15, hock: .10 }, right: { foot: [.12, 0, -.30], yaw: .3, hock: .25 } } },
  fours: { label: 'On all fours', jaw: .10, root: [0, -.30, -.42], pelvis: [1.02, 0, 0], spine: [.10, 0, 0], chest: [.06, 0, 0], neck: [-.42, 0, 0], head: [-.52, .12, 0], tail: [[.65, 0], [.45, .1], [.40, .2]],
    left: { ground: [.02, .20], grip: 'flat' }, right: { ground: [.02, -.02], grip: 'flat' }, legs: { left: { foot: [.05, 0, -.46], yaw: .1, hock: .1 }, right: { foot: [.05, 0, -.20], yaw: .1, hock: .1 } } },
  flex: { label: 'Flex', jaw: .30, root: [0, -.03, 0], pelvis: [-.04, 0, 0], spine: [-.04, 0, 0], chest: [-.06, 0, 0], neck: [.02, .22, 0], head: [.02, .38, .06], tail: [[.5, .2], [.8, .4], [1.2, .5]],
    arms: { up: [.96, .22, .10], fore: [-.30, .93, .20], hand: [-.75, .50, .30], palm: [-.45, -.85, 0], grip: 'fist' }, legs: { left: { foot: [.12, 0, .08], yaw: .4 }, right: { foot: [.12, 0, -.02], yaw: .4 } } },
  pounce: { label: 'Pounce', air: true, jaw: .70, root: [0, .42, .10], pelvis: [.62, 0, 0], spine: [.05, .05, 0], chest: [-.05, .06, 0], neck: [-.28, -.04, 0], head: [-.36, -.06, 0], tail: [[1.05, 0], [1.15, .1], [1.0, .2]],
    left: { up: [.72, -.50, .48], fore: [.24, -.12, .96], hand: [-.05, -.10, 1], palm: [0, -.95, .3], grip: 'reach' }, right: { up: [.80, .48, .36], fore: [.22, .66, .72], hand: [0, .25, .97], palm: [0, -.80, .6], grip: 'reach' },
    legs: { left: { foot: [.08, .52, .24], yaw: .1, pitch: .65, hock: .55 }, right: { foot: [.08, .40, -.62], yaw: .1, pitch: 1.35, hock: .95 } } },
  wave: { label: 'Friendly wave', jaw: .30, root: [.03, -.02, 0], pelvis: [0, 0, -.03], spine: [0, 0, .03], chest: [0, 0, .04], neck: [0, 0, .08], head: [-.04, -.06, .22], tail: [[.6, .3], [.9, .7], [1.3, .9]],
    right: { up: [.88, -.10, .30], fore: [.34, .90, .24], hand: [.10, .98, .12], palm: [-.1, 0, 1], grip: 'open' }, left: { up: [.42, -.88, -.10], fore: [.16, -.90, .40], hand: [.05, -.95, .28], palm: [-1, 0, .1], grip: 'relaxed' }, legs: { left: { foot: [.03, 0, .05], yaw: .15 }, right: { foot: [.04, 0, 0], yaw: .3 } } },
  hips: { label: 'Hands on hips', jaw: .10, root: [0, 0, 0], pelvis: [-.03, 0, 0], spine: [-.04, 0, 0], chest: [-.08, 0, 0], neck: [.02, .08, 0], head: [-.02, .20, 0], tail: [[.15, .1], [.3, .2], [.6, .3]],
    arms: { touch: [.20, 1.25, -.10], off: [.105, .06, -.05], hand: [-.10, -.62, .78], palm: [-.97, -.05, -.12], elbow: [1, -.1, -.55], grip: 'relaxed' }, legs: { left: { foot: [.12, 0, .04], yaw: .3 }, right: { foot: [.12, 0, .04], yaw: .3 } } },
};

// ---------------------------------------------------------------- vectors and quaternions [x, y, z, w]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mulS = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => hypot(a[0], a[1], a[2]), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const ID = [0, 0, 0, 1], conj = q => [-q[0], -q[1], -q[2], q[3]], nq = q => { const l = hypot(...q); return q.map(v => v / l); };
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q, v) => { const t = mulS(cross(q, v), 2); return add(add(v, mulS(t, q[3])), cross(q, t)); };
const axis = (a, t) => [a[0] * sin(t / 2), a[1] * sin(t / 2), a[2] * sin(t / 2), cos(t / 2)];
const euler = ([x = 0, y = 0, z = 0] = []) => qm(qm(axis([0, 1, 0], y), axis([1, 0, 0], x)), axis([0, 0, 1], z));
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d *= s; if (d > .9995) return nq(a.map((v, i) => v + (b[i] * s - v) * t)); const o = acos(d), k = 1 / sin(o); return a.map((v, i) => v * sin((1 - t) * o) * k + b[i] * s * sin(t * o) * k); };
const between = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b); return w < 1e-5 ? [0, 0, 1, 0] : nq([...c, w]); };
const mirror = q => [q[0], -q[1], -q[2], q[3]], flip = v => [-v[0], v[1], v[2]];
// rotation taking direction a (and the part of h square to it) onto direction b (and k)
function align(a, h, b, k) {
  a = nrm(a); b = nrm(b); const q = between(a, b), u = nrm(sub(rot(q, h), mulS(b, dot(rot(q, h), b)))), v = nrm(sub(k, mulS(b, dot(k, b))));
  return nq(qm(axis(b, Math.atan2(dot(cross(u, v), b), dot(u, v))), q));
}
// middle joint of a two-bone limb from a to c, bending toward the pole
function middle(a, c, l1, l2, pole) { const d = sub(c, a), D = min(len(d), (l1 + l2) * .998), n = nrm(d), k = max(-1, min(1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))), p = nrm(sub(pole, mulS(n, dot(pole, n)))); return add(a, add(mulS(n, l1 * k), mulS(p, l1 * sqrt(max(0, 1 - k * k))))); }

const CENTRE = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'tail1', 'tail2', 'tail3'], LIMB = ['clavicle', 'upperArm', 'forearm', 'hand', 'thigh', 'shin', 'metatarsus', 'foot'];
const PAR = [-1, 0, 1, 2, 3, 4, 0, 6, 7, ...[0, 8].flatMap(o => [2, 9 + o, 10 + o, 11 + o, 0, 13 + o, 14 + o, 15 + o])];
export const REST = { local: PAR.map(() => ID), root: [0, 0, 0], grip: [GRIP.relaxed, GRIP.relaxed], jaw: 0, lids: 0 };

/**
 * Solve a pose on a body. J holds the 25 joints after the sliders, floor is the ground height, hand the rotation the
 * sliders gave the left hand, spread how far bulky arms must stay out, probe(p) finds where a rest point of the skin is now.
 */
export function solve(name, flipped, { J, floor, hand, spread, probe, lift = [0, 0] }) {
  const P = POSES[name]; if (!P || name === 'stand') { // only the tail moves, and only when it is long enough to reach the ground
    let up = 0; const low = () => { const q = axis([1, 0, 0], up), at = v => J[6][1] + rot(q, sub(v, J[6]))[1]; return min(at(J[7]), at(J[8]), at(add(J[8], [0, -.40 * len(sub(J[8], J[7])) / .28, -.03]))); };
    while (up < 1.5 && low() < floor + .06) up += .04; if (!up) return REST; const local = [...REST.local]; local[6] = axis([1, 0, 0], up); return { ...REST, local };
  }
  const side = k => { const o = k === 'arm' ? [P.left || P.arms || LOW_ARM, P.right || P.arms || LOW_ARM] : [P.legs?.left || {}, P.legs?.right || {}]; return flipped ? o.reverse() : o; };
  const f = flipped ? -1 : 1, e = v => euler([v?.[0], (v?.[1] || 0) * f, (v?.[2] || 0) * f]), T = new Array(25), X = new Array(25), arms = side('arm'), legs = side('leg');
  const seg = (a, b) => sub(J[b], J[a]), legL = len(seg(13, 14)) + len(seg(14, 15)), k = legL / .81, root = [P.root[0] * f * k, P.root[1] * k, P.root[2] * k]; let extra = 0;
  const place = (i, q) => { T[i] = q; const p = PAR[i]; X[i] = p < 0 ? add(J[i], root) : add(X[p], rot(T[p], seg(p, i))); };
  const torso = () => { place(0, e([P.pelvis[0] + extra, P.pelvis[1], P.pelvis[2]])); place(1, qm(T[0], e(P.spine))); place(2, qm(T[1], e(P.chest))); };
  // legs first: feet go where the pose says, and the pelvis sinks until both can reach
  const feet = [0, 1].map(s => {
    const L = legs[s], o = 13 + s * 8, sg = s ? -1 : 1, off = L.foot || [0, 0, 0], yaw = axis([0, 1, 0], (L.yaw || 0) * sg), foot = qm(yaw, axis([1, 0, 0], L.pitch || 0)), meta = qm(yaw, axis([1, 0, 0], L.hock || 0));
    const at = add(J[o + 3], [off[0] * k * sg, off[1] * k, off[2] * k]); return { o, sg, foot, meta, at, ankle: sub(at, rot(meta, seg(o + 2, o + 3))), pole: rot(yaw, [(L.knee?.[0] ?? .22) * sg, L.knee?.[1] ?? .1, L.knee?.[2] ?? 1]) };
  });
  const reach = P.air ? 9 : .985; torso();
  for (let n = 0; n < 60 && feet.some(F => len(sub(F.ankle, add(X[0], rot(T[0], seg(0, F.o))))) > reach * (len(seg(F.o, F.o + 1)) + len(seg(F.o + 1, F.o + 2)))); n++) { root[1] -= .012; torso(); }
  // planted hands: lean further until the shoulders are low enough
  const span = o => len(seg(o + 1, o + 2)) + len(seg(o + 2, o + 3)), palmH = .165 * (len(seg(11, 12)) / .42) * (hand.scale || 1);
  const target = s => { const A = arms[s], o = 9 + s * 8, sg = s ? -1 : 1, S = add(add(X[2], rot(T[2], seg(2, o))), rot(T[2], seg(o, o + 1))); return A.ground ? [S[0] + A.ground[0] * sg, floor + palmH + lift[s], S[2] + A.ground[1]] : null; };
  const short = s => { const o = 9 + s * 8, t = target(s); if (!t) return false; const S = add(add(X[2], rot(T[2], seg(2, o))), rot(T[2], seg(o, o + 1))); return len(sub(t, S)) > .955 * span(o); };
  for (let n = 0; n < 40 && (short(0) || short(1)); n++) { extra += .02; if (n % 2) root[1] -= .008; torso(); }
  place(3, qm(T[2], e(P.neck))); place(4, qm(T[3], e([P.head[0] - extra, P.head[1], P.head[2]]))); place(5, T[4]);
  for (const F of feet) {
    const { o, sg } = F; T[o] = T[0]; const H = add(X[0], rot(T[0], seg(0, o))), a = seg(o, o + 1), b = seg(o + 1, o + 2), K = middle(H, F.ankle, len(a), len(b), F.pole), u = sub(K, H), v = sub(F.ankle, K);
    place(o, align(a, cross(a, b), u, cross(u, v))); place(o + 1, align(b, cross(a, b), v, cross(u, v))); place(o + 2, F.meta); place(o + 3, F.foot);
  }
  for (const s of [0, 1]) {
    const A = arms[s], o = 9 + s * 8, sg = s ? -1 : 1, m = v => s ? flip(v) : v, a = seg(o + 1, o + 2), b = seg(o + 2, o + 3), hq = s ? mirror(hand.q) : hand.q;
    let u, v, dir = m(nrm(A.hand || [.05, -.14, 1])), palm = m(A.palm || [0, -1, 0]), clav = T[2]; const shoulder = () => add(add(X[2], rot(T[2], seg(2, o))), rot(clav, seg(o, o + 1)));
    const wrist = A.ground ? target(s) : A.touch ? add(X[0], rot(T[0], sub(add(probe(m(A.touch)), m(A.off)), J[0]))) : null;
    const aim = () => { if (wrist) { const S = shoulder(), E = middle(S, wrist, len(a), len(b), m(A.elbow || [.55, .1, -1])); u = nrm(sub(E, S)); v = nrm(sub(wrist, E)); } else { const w = spread * (A.up[1] < 0 ? 1 : 0); u = m(nrm([A.up[0] + w, A.up[1], A.up[2]])); v = m(nrm([A.fore[0] + w * .6, A.fore[1], A.fore[2]])); } };
    aim(); const swing = between(nrm(a), nrm(rot(conj(T[2]), u))); clav = qm(T[2], slerp(ID, swing, .20 + .16 * sst(-.35, .45, rot(conj(T[2]), u)[1]))); // the shoulder blade does about a third of a high lift
     aim(); place(o, clav);
    const h = cross(u, v); place(o + 1, align(a, cross(a, b), u, h)); let fore = align(b, cross(a, b), v, h);
    const H = align(rot(hq, [0, -1, 0]), rot(hq, [-sg, 0, 0]), dir, palm);
    // share the wrist's twist with the forearm
    const r = qm(conj(fore), H), ax = nrm(b), tw = 2 * Math.atan2(dot(r, ax), r[3]), t = tw > PI ? tw - 2 * PI : tw < -PI ? tw + 2 * PI : tw; fore = qm(fore, axis(ax, t * .5)); place(o + 2, fore); place(o + 3, H);
  }
  // the tail follows the world, and lifts if it would sink into the ground
  let up = 0; const tail = () => { P.tail.forEach(([p, y], i) => place(6 + i, qm(axis([0, 1, 0], -y * f), axis([1, 0, 0], p + up)))); return min(X[7][1], X[8][1], X[8][1] + rot(T[8], [0, -.40 * len(seg(7, 8)) / .28, -.03])[1]); };
  for (let n = 0; n < 40 && tail() < floor + .16; n++) up += .05;
  const g = arms.map(A => GRIP[A.grip || 'relaxed']);
  return { local: T.map((q, i) => PAR[i] < 0 ? q : qm(conj(T[PAR[i]]), q)), root: sub(X[0], J[0]), grip: g, jaw: P.jaw || 0, lids: P.lids || 0 };
}

solve.grips = (name, flipped) => { const P = POSES[name], g = [P.left || P.arms || LOW_ARM, P.right || P.arms || LOW_ARM].map(A => GRIP[A.grip || 'relaxed']); return flipped ? g.reverse() : g; };

export function blend(a, b, t) {
  if (t >= 1) return b; if (t <= 0) return a; const m = (x, y) => x + (y - x) * t, v = (x, y) => x.map((c, i) => m(c, y[i]));
  return { local: a.local.map((q, i) => slerp(q, b.local[i], t)), root: v(a.root, b.root), grip: a.grip.map((g, i) => v(g, b.grip[i])), jaw: m(a.jaw, b.jaw), lids: m(a.lids, b.lids) };
}

/**
 * Rigid transform of every bone as a dual quaternion (8 numbers each), plus the posed joints.
 * Slots 25 and 26 are the upper arms without their roll: the root of the deltoid stays put on the shoulder while the elbow end turns.
 */
export function bones(S, J) {
  const T = [], X = [], D = new Float64Array(27 * 8);
  const put = (i, q, x, j) => { const t = sub(x, rot(q, j)), d = qm([t[0], t[1], t[2], 0], q); for (let k = 0; k < 4; k++) { D[i * 8 + k] = q[k]; D[i * 8 + 4 + k] = d[k] * .5; } };
  for (let i = 0; i < 25; i++) {
    const p = PAR[i]; T[i] = p < 0 ? S.local[i] : qm(T[p], S.local[i]); X[i] = p < 0 ? add(J[i], S.root) : add(X[p], rot(T[p], sub(J[i], J[p])));
    put(i, T[i], X[i], J[i]);
  }
  for (const s of [0, 1]) { const o = 10 + s * 8, q = S.local[o], a = nrm(sub(J[o + 1], J[o])), r = dot(q, a), roll = hypot(r, q[3]) < 1e-6 ? ID : nq([...mulS(a, r), q[3]]); put(25 + s, qm(T[o - 1], qm(q, conj(roll))), X[o], J[o]); }
  return { D, X };
}
export const quatOf = m => { // row-major 3x3 rotation
  const t = m[0] + m[4] + m[8]; if (t > 0) { const s = sqrt(t + 1) * 2; return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  const i = m[0] > m[4] && m[0] > m[8] ? 0 : m[4] > m[8] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = sqrt(1 + m[i * 4] - m[j * 4] - m[k * 4]) * 2, q = [0, 0, 0, 0]; q[i] = s / 4; q[j] = (m[j * 3 + i] + m[i * 3 + j]) / s; q[k] = (m[k * 3 + i] + m[i * 3 + k]) / s; q[3] = (m[k * 3 + j] - m[j * 3 + k]) / s; return q;
};

// ---------------------------------------------------------------- fingers: there are no finger bones, so each finger bends as a curve at its three knuckles
const W = [.64, 1.07, .06], big = p => p.map((v, i) => W[i] + (v - W[i]) * 1.17), CHAINS = [];
{ const z = [.142, .097, .051, .008], dz = [.034, .012, -.012, -.036], L = [.062, .07, .066, .054], y = [.932, .918, .920, .935]; // must match sculpt/sdf.h
  for (let i = 0; i < 4; i++) { const a = [.648, y[i], z[i]], b = add(a, [.012, -L[i], dz[i] * .7]), c = add(b, [-.018, -L[i] * .8, dz[i] * .45]), t = add(c, [-.026, -L[i] * .42, dz[i] * .2]); CHAINS.push([a, b, c, t].map(big)); }
  CHAINS.push([[.625, .985, .145], [.612, .93, .185], [.60, .885, .195], [.592, .862, .193]].map(big)); }
const FAN = [1.5, .5, -.5, -1.5, 1], sst = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Which finger every hand vertex belongs to and how far past each knuckle it is: index, finger, side, three weights. */
export function bakeFingers(rest, count, isHand) {
  const out = [];
  for (let i = 0; i < count; i++) {
    if (!isHand(i)) continue; const s = rest[i * 4] < 0 ? -1 : 1, p = [rest[i * 4] * s, rest[i * 4 + 1], rest[i * 4 + 2]]; let best = 9, f = 0;
    CHAINS.forEach((c, n) => { for (let k = 0; k < 3; k++) { const a = c[k], d = sub(c[k + 1], a), t = max(k ? 0 : -.3, min(k === 2 ? 3 : 1, dot(sub(p, a), d) / dot(d, d))), e = len(sub(p, add(a, mulS(d, t)))); if (e < best) { best = e; f = n; } } });
    const c = CHAINS[f], w = [0, 1, 2].map(k => sst(-.020 + k * .004, .020 - k * .004, dot(sub(p, c[k]), nrm(sub(c[k + 1], c[max(0, k - 1)])))));
    if (w[0] > .001) out.push(i, f, s, ...w);
  }
  return Float32Array.from(out);
}
export function curlFingers(F, Q, grip) {
  for (let n = 0; n < F.length; n += 6) {
    const i = F[n] * 3, f = F[n + 1], s = F[n + 2], g = grip[s < 0 ? 1 : 0], o = f === 4 ? 4 : 0, c = CHAINS[f]; let x = Q[i] * s, y = Q[i + 1], z = Q[i + 2];
    for (let k = 2; k >= 0; k--) { const a = -g[o + k] * F[n + 3 + k]; if (a) { const px = c[k][0], py = c[k][1], C = cos(a), S = sin(a), dx = x - px, dy = y - py; x = px + C * dx - S * dy; y = py + S * dx + C * dy; } }
    const a = -g[o + 3] * FAN[f] * F[n + 3]; if (a) { const py = c[0][1], pz = c[0][2], C = cos(a), S = sin(a), dy = y - py, dz = z - pz; y = py + C * dy - S * dz; z = pz + S * dy + C * dz; }
    Q[i] = x * s; Q[i + 1] = y; Q[i + 2] = z;
  }
}
