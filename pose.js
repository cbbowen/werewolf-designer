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
//        or { prop: [x, z] } to stand the elbow on the ground that way from the shoulder, forearm flat along fore
//        or { to: [x, y, z], hold } to bring the wrist that far from the midpoint of the shoulders, in arm lengths, so both hands
//        can share one wall. With hold it is the middle of the closed fist instead, so both can share one rope
//        touch can ride on another part of the same side: on: 'shin', 'thigh' ...
//   legs { foot: [x, y, z] offset, yaw, pitch, hock: pitch of the long foot bone, slant: how far its top leans outward, knee: direction the knee points }
// Poses on the ground have rest: the parts that carry the weight. The body is lowered until their skin touches the ground, and there
//   legs { at: [x, z] of the paw from the hip in leg lengths, turn: [pitch, yaw, roll] of the whole paw, knee, pitch, hock, lie: true if the shin rests too }
//        or { kneel: direction of the thigh, yaw, pitch, hock } to stand on that knee, toes on the ground behind
//   high              height of the pelvis to start from, when that is not close to the ground
//   lean [pitch, yaw, roll], share    which way the back bends to bring planted hands and elbows down, and how pelvis, spine and chest split it
//   tail [[pitch, yaw] x 3]    as above, but pitch is raised as needed to lie along the ground
const { sin, cos, sqrt, max, min, hypot, acos, PI } = Math;
const GRIP = { // curl of the three knuckles, spread, then the thumb's three knuckles and its spread
  relaxed: [0, 0, 0, 0, 0, 0, 0, 0], claw: [-.30, .55, .60, .15, -.25, .45, .45, .35], open: [-.12, -.10, .05, .14, -.2, 0, 0, .5],
  rope: [1.0, 1.2, .75, -.10, -.5, .7, .6, -.3], around: [.30, .55, .50, -.12, .10, .35, .35, .05], fist: [1.0, 1.25, .75, 0, .55, .6, .5, -.25], flat: [-.28, -.05, .42, .17, -.25, .1, .35, .45], reach: [-.15, .35, .5, .2, -.3, .3, .4, .5],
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
    left: { up: [.55, -.70, .42], fore: [.05, -.32, .94], hand: [-.08, -.32, .94], palm: [-.45, -.80, -.3], grip: 'claw' }, right: { up: [.72, -.62, .02], fore: [.25, -.48, .84], hand: [0, -.36, .93], palm: [-.50, -.75, -.3], grip: 'claw' },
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
  lean: { label: 'Leaning', jaw: .06, root: [.02, -.02, 0], pelvis: [-.04, -.08, -.09], spine: [0, 0, -.03], chest: [.02, .04, -.02], neck: [.02, -.10, .08], head: [.02, -.22, .12], tail: [[.2, -.2], [.4, -.4], [.7, -.6]],
    left: { to: [-.04, -.57, .62], hand: [-1, -.30, -.13], palm: [-.08, -.22, -1], elbow: [.81, -1.42, .32], grip: 'around' }, right: { to: [-.02, -.36, .84], hand: [-1, -.41, -.11], palm: [-.29, -.11, -1], elbow: [.50, -1.04, .25], grip: 'around' },
    legs: { left: { foot: [-.41, 0, .44], yaw: .26, hock: .29, slant: .39, knee: [.42, .1, 1] }, right: { foot: [-.18, 0, -.28], yaw: .21, hock: .18, slant: .17 } } },
  push: { label: 'Wall push', jaw: .22, lids: -.3, root: [0, -.24, .10], pelvis: [.46, 0, 0], spine: [-.02, 0, 0], chest: [-.04, 0, 0], neck: [.04, .05, 0], head: [.16, .06, 0], tail: [[.75, .1], [.8, .2], [.7, .4]],
    left: { to: [.44, -.18, .90], hand: [.08, 1, .10], palm: [0, 0, 1], elbow: [1, -.7, -.3], grip: 'open' }, right: { to: [-.44, -.10, .90], hand: [.08, 1, .10], palm: [0, 0, 1], elbow: [1, -.7, -.3], grip: 'open' },
    legs: { left: { foot: [.06, 0, .32], yaw: .15, hock: .35, knee: [.2, .5, 1] }, right: { foot: [.04, 0, -.62], yaw: .15, hock: .60 } } },
  pull: { label: 'Rope pull', jaw: .45, lids: -.3, root: [0, -.30, -.38], pelvis: [-.42, -.30, 0], spine: [.02, -.18, 0], chest: [.10, -.20, 0], neck: [.10, .30, 0], head: [.10, .34, 0], tail: [[.9, .1], [1.1, .2], [1.2, .3]],
    left: { to: [-.31, -.10, 1.08], hold: true, hand: [-.58, -.40, .71], palm: [-.65, .76, 0], elbow: [1, -1, 0], grip: 'rope' }, right: { to: [-.31, -.20, .66], hold: true, hand: [-.58, -.40, .71], palm: [-.65, .76, 0], elbow: [.23, -.04, -.15], grip: 'rope' },
    legs: { left: { foot: [.10, 0, .46], yaw: .15, hock: -.05, knee: [.3, .4, 1] }, right: { foot: [.16, 0, -.10], yaw: .5, hock: .3, knee: [.7, .4, 1] } } },
  sit: { label: 'Sitting', rest: [0, 13, 21], jaw: .12, pelvis: [-.30, 0, 0], spine: [.14, 0, 0], chest: [.16, .04, 0], neck: [.02, .06, 0], head: [-.02, .12, .04], tail: [[1.3, .5], [1.45, .9], [1.5, 1.3]],
    arms: { on: 'shin', touch: [.27, .80, .16], off: [.02, .108, -.04], hand: [.45, -.25, .85], palm: [0, -1, -.25], elbow: [1, -.2, -.6], grip: 'relaxed' },
    legs: { left: { at: [.60, .84], yaw: .55, hock: -.1, knee: [.55, 1, .2] }, right: { at: [.64, .74], yaw: .65, hock: 0, knee: [.55, 1, .2] } } },
  recline: { label: 'Reclining', rest: [0, 13, 21], lean: [-1, 0, 0], jaw: .10, pelvis: [-.95, 0, 0], spine: [.12, 0, 0], chest: [.12, .05, 0], neck: [.34, .05, 0], head: [.30, .12, .05], tail: [[1.3, .6], [1.45, 1], [1.5, 1.4]],
    arms: { prop: [.35, -1], fore: [.35, 0, 1], hand: [.2, -.05, 1], palm: [-.15, -1, 0], grip: 'flat' },
    legs: { left: { at: [.34, .62], yaw: .3, hock: .1, knee: [.25, 1, .3] }, right: { at: [.42, 1.15], turn: [-.9, .45, 0], hock: 0, knee: [.6, 1, 0], lie: true } } },
  side: { label: 'Lying on side', rest: [0, 1, 13], lean: [0, 0, -1], jaw: .08, pelvis: [0, 0, -1.45], spine: [0, 0, .22], chest: [0, 0, .28], neck: [.05, 0, .35], head: [-.02, .10, .32], tail: [[1.35, .2], [1.45, .5], [1.5, .8]],
    left: { prop: [.6, .45], fore: [-.15, 0, 1], hand: [-.2, -.05, 1], palm: [0, -1, 0], grip: 'flat' }, right: { on: 'thigh', touch: [.27, .86, .16], off: [-.02, .09, -.02], hand: [.3, -.5, .8], palm: [0, -1, -.4], elbow: [-.1, .5, -1], grip: 'relaxed' },
    legs: { left: { at: [-1.05, .15], turn: [0, 0, -1.45], hock: .3, knee: [0, 0, 1], lie: true }, right: { at: [.42, -.34], yaw: .9, hock: .1, knee: [.1, 1, .3] } } },
  kneel: { label: 'Kneeling', rest: [22], high: .60, jaw: .14, pelvis: [.05, .06, 0], spine: [.04, 0, 0], chest: [.04, -.08, 0], neck: [-.02, .05, 0], head: [-.06, .14, 0], tail: [[.7, .3], [1.0, .6], [1.4, 1]],
    left: { on: 'shin', touch: [.27, .80, .16], off: [.0, .125, -.04], hand: [-.1, -.3, .9], palm: [0, -1, -.3], elbow: [1, 0, -.35], grip: 'relaxed' }, right: { up: [.55, -.82, -.12], fore: [.12, -.52, .85], hand: [-.05, -.45, .90], palm: [-.80, -.35, -.2], grip: 'claw' },
    legs: { left: { at: [.38, .48], yaw: .4, hock: .35, knee: [.8, .5, 1] }, right: { kneel: [.16, -1, .12], yaw: .1, pitch: 2.8, hock: 1.55, knee: [.1, -.6, 1] } } },
  haunches: { label: 'On haunches', rest: [0, 13, 21], share: [.4, .35, .25], jaw: .22, pelvis: [.12, 0, 0], spine: [.16, 0, 0], chest: [.12, 0, 0], neck: [-.12, 0, 0], head: [-.24, .10, .05], tail: [[1.3, -.5], [1.45, -.9], [1.5, -1.3]],
    arms: { ground: [-.13, .16], hand: [.1, -.14, 1], elbow: [.3, .1, -1], grip: 'flat' }, legs: { left: { at: [.48, .38], yaw: .65, hock: .5, knee: [.8, 1, .6] }, right: { at: [.48, .38], yaw: .65, hock: .5, knee: [.8, 1, .6] } } },
  belly: { label: 'Lying on belly', rest: [0, 1, 13, 21], jaw: .06, lean: [1, 0, 0], pelvis: [1.56, 0, 0], spine: [-.46, 0, 0], chest: [-.46, 0, 0], neck: [-.28, .06, 0], head: [-.30, .14, .06], tail: [[1.45, .3], [1.5, .5], [1.5, .8]],
    left: { prop: [.2, .4], fore: [-.35, 0, 1], hand: [-.4, -.05, 1], palm: [0, -1, 0], grip: 'flat' }, right: { prop: [.2, .4], fore: [-.15, 0, 1], hand: [-.1, -.05, 1], palm: [0, -1, 0], grip: 'flat' },
    legs: { left: { at: [.30, -1.12], turn: [1.5, .2, 0], pitch: .2, hock: .1, knee: [.6, -.6, .3], lie: true }, right: { at: [.34, -1.05], turn: [1.5, .3, 0], pitch: .2, hock: .1, knee: [.9, -.4, .3], lie: true } } },
};

/** The poses as the page shows them. */
export const POSE_GROUPS = {
  Standing: ['stand', 'hips', 'lean', 'wave', 'howl', 'flex'],
  Action: ['claw', 'prowl', 'pounce', 'push', 'pull', 'fours'],
  'On the ground': ['sit', 'haunches', 'kneel', 'recline', 'side', 'belly'],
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
export function solve(name, flipped, { J, floor, hand, spread, probe, lift = [0, 0], sink, legLift = [0, 0], propLift = [0, 0], tailR = .075, arch = 0 }) {
  const P = POSES[name]; if (!P || name === 'stand') { // only the tail moves, and only when it is long enough to reach the ground
    let up = 0; const low = () => { const q = axis([1, 0, 0], up), at = v => J[6][1] + rot(q, sub(v, J[6]))[1]; return min(at(J[7]), at(J[8]), at(add(J[8], [0, -.40 * len(sub(J[8], J[7])) / .28, -.03]))); };
    while (up < 1.5 && low() < floor + .06) up += .04; if (!up) return REST; const local = [...REST.local]; local[6] = axis([1, 0, 0], up); return { ...REST, local };
  }
  const side = k => { const o = k === 'arm' ? [P.left || P.arms || LOW_ARM, P.right || P.arms || LOW_ARM] : [P.legs?.left || {}, P.legs?.right || {}]; return flipped ? o.reverse() : o; };
  const f = flipped ? -1 : 1, e = v => euler([v?.[0], (v?.[1] || 0) * f, (v?.[2] || 0) * f]), T = new Array(25), X = new Array(25), arms = side('arm'), legs = side('leg');
  const seg = (a, b) => sub(J[b], J[a]), legL = len(seg(13, 14)) + len(seg(14, 15)), k = legL / .81, down = !!P.rest, r0 = P.root || [0, 0, 0], root = [r0[0] * f * k, down ? sink ?? 0 : r0[1] * k, r0[2] * k], bend = P.lean || [1, 0, 0], share = P.share || (down ? [0, .6, .4] : [1, 0, 0]); let extra = arch;
  const place = (i, q) => { T[i] = q; const p = PAR[i]; X[i] = p < 0 ? add(J[i], root) : add(X[p], rot(T[p], seg(p, i))); };
  const torso = () => { const more = (v = [0, 0, 0], w) => e(v.map((c, i) => c + bend[i] * extra * w)); place(0, more(P.pelvis, share[0])); place(1, qm(T[0], more(P.spine, share[1]))); place(2, qm(T[1], more(P.chest, share[2]))); };
  // legs first: feet go where the pose says, and the pelvis sinks until both can reach
  const feet = [0, 1].map(s => {
    const L = legs[s], o = 13 + s * 8, sg = s ? -1 : 1, off = L.foot || [0, 0, 0], yaw = axis([0, 1, 0], (L.yaw || 0) * sg), foot = qm(yaw, axis([1, 0, 0], L.pitch || 0)), meta = qm(qm(yaw, axis([0, 0, 1], -(L.slant || 0) * sg)), axis([1, 0, 0], L.hock || 0));
    const at = add(J[o + 3], [off[0] * k * sg, off[1] * k, off[2] * k]); return { o, sg, foot, meta, at, ankle: sub(at, rot(meta, seg(o + 2, o + 3))), pole: rot(yaw, [(L.knee?.[0] ?? .22) * sg, L.knee?.[1] ?? .1, L.knee?.[2] ?? 1]) };
  });
  const reach = P.air || down ? 9 : .985; torso();
  if (down) feet.forEach((F, s) => { // paws are set out from the hips, at ground height
    const L = legs[s], { o, sg } = F, q = L.turn ? euler([L.turn[0], L.turn[1] * sg, L.turn[2] * sg]) : axis([0, 1, 0], (L.yaw || 0) * sg), H = add(X[0], rot(T[0], seg(0, o)));
    F.foot = qm(q, axis([1, 0, 0], L.pitch || 0)); F.meta = qm(q, axis([1, 0, 0], L.hock || 0)); F.pole = [L.knee[0] * sg, L.knee[1], L.knee[2]];
    if (L.kneel) { // thigh as given, shin back from the knee at the slope that brings the toes to the ground
      const l = len(seg(o + 1, o + 2)), K = F.knee = add(H, mulS(nrm([L.kneel[0] * sg, L.kneel[1], L.kneel[2]]), len(seg(o, o + 1)))), y = max(-l * .95, min(l * .95, J[o + 3][1] + legLift[s] - rot(F.meta, seg(o + 2, o + 3))[1] - K[1])), w = sqrt(l * l - y * y), t = L.yaw || 0;
      F.ankle = add(K, [-sin(t) * sg * w, y, -cos(t) * w]);
    } else F.ankle = sub([H[0] + L.at[0] * legL * sg, J[o + 3][1] + legLift[s], H[2] + L.at[1] * legL], rot(F.meta, seg(o + 2, o + 3)));
  });
  for (let n = 0; n < 60 && feet.some(F => len(sub(F.ankle, add(X[0], rot(T[0], seg(0, F.o))))) > reach * (len(seg(F.o, F.o + 1)) + len(seg(F.o + 1, F.o + 2)))); n++) { root[1] -= .012; torso(); }
  // planted hands: lean further until the shoulders are low enough
  const span = o => len(seg(o + 1, o + 2)) + len(seg(o + 2, o + 3)), palmH = .165 * (len(seg(11, 12)) / .42) * (hand.scale || 1);
  const target = s => { const A = arms[s], o = 9 + s * 8, sg = s ? -1 : 1, S = add(add(X[2], rot(T[2], seg(2, o))), rot(T[2], seg(o, o + 1))); return A.ground ? [S[0] + A.ground[0] * sg, floor + palmH + lift[s], S[2] + A.ground[1]] : null; };
  const armR = .062 * len(seg(10, 11)) / .37, elbowY = s => floor + armR + propLift[s];
  const short = s => { const o = 9 + s * 8, t = target(s); if (arms[s].prop) return add(add(X[2], rot(T[2], seg(2, o))), rot(T[2], seg(o, o + 1)))[1] - elbowY(s) > .97 * len(seg(o + 1, o + 2)); if (!t) return false; const S = add(add(X[2], rot(T[2], seg(2, o))), rot(T[2], seg(o, o + 1))); return len(sub(t, S)) > .955 * span(o); };
  for (let n = 0; n < 40 && (short(0) || short(1)); n++) { extra += .02; if (n % 2 && !down) root[1] -= .008; torso(); }
  place(3, qm(T[2], e(P.neck))); place(4, qm(T[3], e(P.head.map((v, i) => v - bend[i] * extra)))); place(5, T[4]);
  for (const F of feet) {
    const { o, sg } = F; T[o] = T[0]; const H = add(X[0], rot(T[0], seg(0, o))), a = seg(o, o + 1), b = seg(o + 1, o + 2), K = F.knee || middle(H, F.ankle, len(a), len(b), F.pole), u = sub(K, H), v = sub(F.ankle, K);
    place(o, align(a, cross(a, b), u, cross(u, v))); place(o + 1, align(b, cross(a, b), v, cross(u, v))); place(o + 2, F.meta); place(o + 3, F.foot);
  }
  for (const s of [0, 1]) {
    const A = arms[s], o = 9 + s * 8, sg = s ? -1 : 1, m = v => s ? flip(v) : v, a = seg(o + 1, o + 2), b = seg(o + 2, o + 3), hq = s ? mirror(hand.q) : hand.q;
    let u, v, dir = m(nrm(A.hand || [.05, -.14, 1])), palm = m(A.palm || [0, -1, 0]), clav = T[2]; const shoulder = () => add(add(X[2], rot(T[2], seg(2, o))), rot(clav, seg(o, o + 1)));
    const mid = mulS(add(...[0, 1].map(i => add(add(X[2], rot(T[2], seg(2, 9 + i * 8))), rot(T[2], seg(9 + i * 8, 10 + i * 8))))), .5), g = len(seg(11, 12)) / .42 * (hand.scale || 1);
    const wrist = A.to ? sub(add(mid, mulS([A.to[0] * f, A.to[1], A.to[2]], span(o))), A.hold ? add(mulS(dir, .115 * g), mulS(nrm(palm), .045 * g)) : [0, 0, 0]) : A.ground ? target(s) : A.on ? add(m(A.off), add(X[LIMB.indexOf(A.on) + o], rot(T[LIMB.indexOf(A.on) + o], sub(probe(m(A.touch)), J[LIMB.indexOf(A.on) + o])))) : A.touch ? add(X[0], rot(T[0], sub(add(probe(m(A.touch)), m(A.off)), J[0]))) : null;
    const aim = () => { if (A.prop) { // upper arm down to the ground, forearm along it
      const S = shoulder(), l = len(a), y = max(-l * .995, min(l * .3, elbowY(s) - S[1])), w = sqrt(l * l - y * y), d = nrm(m([A.prop[0], 0, A.prop[1]])); u = nrm([d[0] * w, y, d[2] * w]);
      const F = m(nrm([A.fore[0], 0, A.fore[2]])), h = max(-.9, min(.9, (floor + palmH * .55 + lift[s] - max(S[1] + y, elbowY(s))) / len(b))); v = nrm([F[0] * sqrt(1 - h * h), h, F[2] * sqrt(1 - h * h)]);
    } else if (wrist) { const S = shoulder(), E = middle(S, wrist, len(a), len(b), m(A.elbow || [.55, .1, -1])); u = nrm(sub(E, S)); v = nrm(sub(wrist, E)); } else { const w = spread * (A.up[1] < 0 ? 1 : 0); u = m(nrm([A.up[0] + w, A.up[1], A.up[2]])); v = m(nrm([A.fore[0] + w * .6, A.fore[1], A.fore[2]])); } };
    aim(); const swing = between(nrm(a), nrm(rot(conj(T[2]), u))); clav = qm(T[2], slerp(ID, swing, .20 + .16 * sst(-.35, .45, rot(conj(T[2]), u)[1]))); // the shoulder blade does about a third of a high lift
     aim(); place(o, clav);
    const h = cross(u, v); place(o + 1, align(a, cross(a, b), u, h)); let fore = align(b, cross(a, b), v, h);
    const H = align(rot(hq, [0, -1, 0]), rot(hq, [-sg, 0, 0]), dir, palm);
    // share the wrist's twist with the forearm
    const r = qm(conj(fore), H), ax = nrm(b), tw = 2 * Math.atan2(dot(r, ax), r[3]), t = tw > PI ? tw - 2 * PI : tw < -PI ? tw + 2 * PI : tw; fore = qm(fore, axis(ax, t * .5)); place(o + 2, fore); place(o + 3, H);
  }
  // the tail follows the world, and lifts if it would sink into the ground
  let up = 0; const tail = () => { P.tail.forEach(([p, y], i) => place(6 + i, qm(axis([0, 1, 0], -y * f), axis([1, 0, 0], p + up)))); return min(X[7][1], X[8][1], X[8][1] + rot(T[8], [0, -.40 * len(seg(7, 8)) / .28, -.03])[1]); };
  if (!down) for (let n = 0; n < 40 && tail() < floor + .16; n++) up += .05;
  else P.tail.forEach(([p, y], i) => { // each stretch lies on the ground or above it, without the roll of the body
    const j = 6 + i, t = i < 2 ? seg(j, j + 1) : [0, -.40 * len(seg(7, 8)) / .28, -.03], at = X[i ? j - 1 : 0], b = i ? T[j - 1] : T[0]; let q; place(j, b); const from = nrm(rot(b, t));
    for (let n = 0; n < 40; n++) { const a = p + n * .05, d = [sin(y * f) * sin(a), -cos(a), -cos(y * f) * sin(a)]; q = qm(between(from, d), b); if (X[j][1] + rot(q, t)[1] > floor + tailR || a > 2.3) break; } place(j, q); });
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
const W = [.64, 1.07, .06], big = p => p.map((v, i) => W[i] + (v - W[i]) * 1.17);
export const LONG = []; // the knuckles as sculpted, before hands.js shortens the fingers
{ const z = [.142, .097, .051, .008], dz = [.034, .012, -.012, -.036], L = [.062, .07, .066, .054], y = [.932, .918, .920, .935]; // must match sculpt/sdf.h
  for (let i = 0; i < 4; i++) { const a = [.648, y[i], z[i]], b = add(a, [.012, -L[i], dz[i] * .7]), c = add(b, [-.018, -L[i] * .8, dz[i] * .45]), t = add(c, [-.026, -L[i] * .42, dz[i] * .2]); LONG.push([a, b, c, t].map(big)); }
  LONG.push([[.625, .985, .145], [.612, .93, .185], [.60, .885, .195], [.592, .862, .193]].map(big)); }
const SHORT = [.18, .20, .19, .14, .12], FROM = [.030, .030, .030, .030, .070]; // share each finger loses, index to little and thumb, and how far past its first knuckle that starts (metres)
export function shorten(p, f) { const [a, , , t] = LONG[f], u = nrm(sub(t, a)), d = dot(sub(p, a), u) - FROM[f], e = d <= -.01 ? 0 : d < .01 ? (d + .01) ** 2 / .04 : d; return add(p, mulS(u, -SHORT[f] * e)); }
export const CHAINS = LONG.map((c, f) => c.map(p => shorten(p, f)));
const FAN = [1.5, .5, -.5, -1.5, 1], sst = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Which finger every hand vertex belongs to and how far past each knuckle it is: index, finger, side, three weights. */
export function bakeFingers(rest, count, isHand, chains = CHAINS) {
  const out = [];
  for (let i = 0; i < count; i++) {
    if (!isHand(i)) continue; const s = rest[i * 4] < 0 ? -1 : 1, p = [rest[i * 4] * s, rest[i * 4 + 1], rest[i * 4 + 2]]; let best = 9, f = 0; const off = [];
    chains.forEach((c, n) => { for (let k = 0; k < 3; k++) { const a = c[k], d = sub(c[k + 1], a), t = max(k ? 0 : -.3, min(k === 2 ? 3 : 1, dot(sub(p, a), d) / dot(d, d))), e = len(sub(p, add(a, mulS(d, t)))); off[n] = min(off[n] ?? 9, e); if (e < best) { best = e; f = n; } } });
    const c = chains[f], w = [0, 1, 2].map(k => sst(-.020 + k * .004, .020 - k * .004, dot(sub(p, c[k]), nrm(sub(c[k + 1], c[max(0, k - 1)])))));
    // the ball of the thumb swings less and less toward the palm, so the skin between them stretches instead of folding over
    if (f === 4) { const d = sub(p, c[0]), u = nrm(sub(c[1], c[0])); w[0] *= max(sst(0, .035, min(off[0], off[1], off[2], off[3]) - best), sst(.06, .10, dot(d, u))); }
    if (w[0] > .001) out.push(i, f, s, ...w);
  }
  return Float32Array.from(out);
}
// at, size: where this base model's wrist is and how large its hand is against the sculpted one
export function curlFingers(F, Q, grip, at = W, size = 1) {
  for (let n = 0; n < F.length; n += 6) {
    const i = F[n] * 3, f = F[n + 1], s = F[n + 2], g = grip[s < 0 ? 1 : 0], o = f === 4 ? 4 : 0, c = CHAINS[f]; let x = (Q[i] * s - at[0]) / size + W[0], y = (Q[i + 1] - at[1]) / size + W[1], z = (Q[i + 2] - at[2]) / size + W[2];
    for (let k = 2; k >= 0; k--) { const a = -g[o + k] * F[n + 3 + k]; if (a) { const px = c[k][0], py = c[k][1], C = cos(a), S = sin(a), dx = x - px, dy = y - py; x = px + C * dx - S * dy; y = py + S * dx + C * dy; } }
    const a = -g[o + 3] * FAN[f] * F[n + 3]; if (a) { const py = c[0][1], pz = c[0][2], C = cos(a), S = sin(a), dy = y - py, dz = z - pz; y = py + C * dy - S * dz; z = pz + S * dy + C * dz; }
    Q[i] = ((x - W[0]) * size + at[0]) * s; Q[i + 1] = (y - W[1]) * size + at[1]; Q[i + 2] = (z - W[2]) * size + at[2];
  }
}
