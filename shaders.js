import { TABLE } from './marschner.js';
import { MAX_MARKS, EDGE } from './marks.js';
// WGSL for the fur renderer. Everything shares the Globals block below.

export const COMMON = /* wgsl */`
struct Globals {
  vp: mat4x4f, invVp: mat4x4f, keyVp: mat4x4f, rimVp: mat4x4f,
  cam: vec4f,        // xyz, size of one pixel per metre of depth
  frame: vec4f,      // time, wind, frame index, sun softness (m)
  fur: vec4f,        // length, clumping, lift, curl
  fur2: vec4f,       // thickness, undercoat length, droop, mane length
  hair: vec4f,       // roughness, sheen, glow-through, width compensation
  keyDir: vec4f, keyCol: vec4f, rimDir: vec4f, rimCol: vec4f,  // dir.w unused, col premultiplied
  envTop: vec4f, envMid: vec4f, envLow: vec4f, envDir: vec4f, envGlow: vec4f, // envDir.w = glow tightness
  bg0: vec4f, bg1: vec4f, floorCol: vec4f,
  cBase: vec4f, cMark: vec4f, cPale: vec4f, cUnder: vec4f, cEye: vec4f,
  pat: vec4f,        // type, strength, scale, edge softness
  pat2: vec4f,       // seed, pale amount, variation, shadow extinction (m)
  range: vec4f,      // key shadow depth range (m), rim range, shadow strand width, -
  tint: vec4f,       // pull of the second highlight toward pigment colour, light through the ears, -, -
  gloss: vec4f,      // scale tilt (radians), second highlight, index shift and swing of oval hairs
  view: vec4f,       // lens x, lens y, undercoat strands to draw, guard strands to draw
  soft: vec4f,       // undercoat layers, density, how closely long hair follows the body, number of scars and paint marks
  box: vec4f,        // corner of the body field, size of its cells (m)
  marks: array<Mark, ${MAX_MARKS}>,
};
struct Mark { a: vec4f, b: vec4f, c: vec4f }; // shape, half size (m), 1 band + 2 scar, age | cos, sin, shift | colour, strength

fn hash11(n: u32) -> f32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return f32((x >> 22u) ^ x) / 4294967295.0; }
fn hash31(p: vec3f) -> f32 { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn noise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  let a = mix(mix(hash31(i), hash31(i + vec3f(1,0,0)), u.x), mix(hash31(i + vec3f(0,1,0)), hash31(i + vec3f(1,1,0)), u.x), u.y);
  let b = mix(mix(hash31(i + vec3f(0,0,1)), hash31(i + vec3f(1,0,1)), u.x), mix(hash31(i + vec3f(0,1,1)), hash31(i + vec3f(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm(p: vec3f) -> f32 { return noise(p) * .55 + noise(p * 2.1 + 17.) * .29 + noise(p * 4.3 + 41.) * .16; }
fn safeN(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
fn octE(n0: vec3f) -> u32 {
  let n = n0 / (abs(n0.x) + abs(n0.y) + abs(n0.z));
  let s = select(vec2f(-1.), vec2f(1.), n.xy >= vec2f(0.));
  return pack2x16snorm(select((1. - abs(n.yx)) * s, n.xy, n.z >= 0.));
}
fn octD(e: u32) -> vec3f {
  let f = unpack2x16snorm(e); var n = vec3f(f, 1. - abs(f.x) - abs(f.y));
  let t = max(-n.z, 0.); n.x += select(t, -t, n.x >= 0.); n.y += select(t, -t, n.y >= 0.);
  return normalize(n);
}
// Light arriving from the surroundings: sky-to-ground gradient plus one soft glow.
fn env(d: vec3f, rough: f32) -> vec3f {
  let up = smoothstep(-.1, .9 , d.y); let dn = (1. - smoothstep(-.7, .1, d.y));
  let k = mix(g.envDir.w, 1.2, rough);
  return mix(mix(g.envMid.rgb, g.envTop.rgb, up), g.envLow.rgb, dn)
    + g.envGlow.rgb * exp((dot(d, g.envDir.xyz) - 1.) * k) * mix(1., .35, rough);
}
// HDR values are squeezed before MSAA resolve and expanded in the final pass, which keeps bright hairs smooth.
// Strands: how wide a ribbon is, and the share of them worth drawing at a distance. Below about a pixel wide,
// fewer and wider ribbons look the same, so distant fur costs less.
const RIBBON = .0027;
// the lower quality steps already draw few, wide ribbons, so they are thinned less or not at all
fn share(dist: f32) -> f32 { return clamp(RIBBON * g.fur2.x / (dist * g.cam.w * 1.1), clamp(.45 * pow(g.hair.w / 1.13, 1.6), .45, 1.), 1.); }
fn squeeze(c0: vec3f) -> vec3f {
  // Drop NaN and infinity by their bits (compilers may drop float checks): one bad pixel would stick in the frame blend.
  let bad = (bitcast<vec3u>(c0) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  let c = select(clamp(c0, vec3f(0.), vec3f(500.)), vec3f(0.), any(bad));
  return c / (1. + max(c.r, max(c.g, c.b)));
}
`;

// Coat patterns. Runs per strand (compute) and per vertex (skin below the fur).
export const PATTERN = /* wgsl */`
struct Coat { root: vec3f, mid: vec3f, tip: vec3f };
fn pattern(rest: vec3f, n: vec3f, a: vec4f, b: vec4f, c: vec4f, d: vec4f, mark_: f32, r1: f32, r2: f32) -> Coat {
  let tuft = max(mark_, 0.); let inEar = max(-mark_, 0.); // position.w: above 0 in an added tuft, below 0 inside an ear
  // a: muzzle head neck ears | b: back belly arms legs | c: hands feet tail bare | d: chest dark - -
  let seed = g.pat2.x * vec3f(3.17, 5.71, 7.3);
  let p = vec3f(abs(rest.x), rest.y, rest.z);
  let str = g.pat.y; let sc = g.pat.z; let soft = mix(.02, .3, g.pat.w);
  let w1 = fbm(rest * 9. + seed); let w2 = fbm(rest * 26. + seed * 2.);
  let wob = (w1 - .5) * .5 + (w2 - .5) * .22 + (r1 - .5) * (.08 + soft * .5);
  let faceish = max(a.x, a.y);

  // how much this spot faces the back / the sky, on every body part
  let back = clamp(-n.z * .75 + n.y * .45, -1., 1.);
  let limbOuter = clamp(n.x * sign(rest.x) * .6 - n.z * .5 , -1., 1.);
  var dorsal = b.x * 1. + b.y * (.12 - .62 * smoothstep(.45, .95, n.z)) + a.z * (back * .85 + .3) + (b.z + b.w) * (limbOuter * .8 + .06)
             + d.x * (.3 - .5 * smoothstep(.5, .95, n.z)) + c.z * (back * .5 + .45) + a.y * (n.y * .9 + .15) + a.x * (n.y * .8 - .1) + a.w * (-n.z * .6 + .3) - (c.x + c.y) * .1;
  dorsal = mix(dorsal, .6, tuft); // added tufts take the coat of the crotch, which measures .6 here

  // pale underside: belly, inner limbs, cheeks, chin; shared by all patterns
  var pale = smoothstep(.15 - soft, .15 + soft, -dorsal + wob * .7 - .05);
  pale = max(pale, a.x * (1. - smoothstep(-.35, .1, n.y + wob * .4)));
  pale = max(pale, a.y * (1. - smoothstep(-.5, -.05, n.y - n.z * .15 + wob * .5)));
  pale = max(pale, inEar); pale *= g.pat2.y;
  dorsal = mix(dorsal, -.6, inEar);

  var base = mix(g.cBase.rgb, g.cPale.rgb, pale);
  let mark = g.cMark.rgb;
  var m = 0.; var tipM = 0.; var tipPale = 0.;
  let kind = i32(g.pat.x + .5);
  if (kind == 1) {          // saddle: a dark cape over back, shoulders, crown and tail
    let reach = mix(.55, -.35, clamp(sc * .5, 0., 1.));
    m = smoothstep(reach - soft, reach + soft, dorsal + wob);
    m = max(m, a.w * .8 * str);
  } else if (kind == 2) {   // brindle: warped, broken stripes that wrap the body and limbs
    let warp = fbm(rest * vec3f(6., 3., 6.) + seed) * 5. + fbm(rest * 15. + seed) * 1.2;
    let along = mix(rest.y + abs(rest.x) * .35, rest.z * 1.6 + rest.y * .4, clamp(faceish, 0., 1.));
    let f = mix(30., 7., clamp(sc * .5, 0., 1.)) * mix(1., 1.5, faceish);
    let s = sin((along * f + warp) * 6.2832 * .5);
    let brk = smoothstep(.33, .58, fbm(rest * vec3f(17., 7., 17.) + seed.zxy));
    m = smoothstep(.25 - soft * 2., .25 + soft * 2., s + (w2 - .5) * .7 + (r1 - .5) * .35) * brk * (1. - pale * .55);
  } else if (kind == 3) {   // grizzled: scattered silver-tipped hairs, gathered on back and mane
    let patchy = fbm(rest * mix(14., 3., clamp(sc * .5, 0., 1.)) + seed);
    let where_ = clamp(.42 + dorsal * .4 + (patchy - .5) * 1.7, .06, 1.);
    tipPale = step(r2, where_) * (.55 + .45 * r1);
  } else if (kind == 4) {   // wolf grey: pale hairs with dark tips, heavy along the back
    let reach = mix(.45, -.45, clamp(sc * .5, 0., 1.));
    let cape = smoothstep(reach - .3 - soft, reach + .35 + soft, dorsal + wob);
    tipM = clamp(cape * 1.15 - r1 * .3, 0., 1.);
    m = cape * .3 + a.w * .35;
  } else if (kind == 5) {   // patches: large irregular blotches
    let s = fbm(rest * mix(9., 2.2, clamp(sc * .5, 0., 1.)) + seed * 1.7);
    m = smoothstep(.5 - soft * .5, .5 + soft * .5, s + (w2 - .5) * .12 + (r1 - .5) * .05);
  }
  m *= 1. - inEar; tipM *= 1. - inEar;
  var o: Coat;
  var body = mix(base, mark, m * str);
  // strand to strand variation in lightness and warmth
  let v = g.pat2.z; let k = 1. + (r2 - .5) * v * 1.1 + (w1 - .5) * v * 1.2;
  body = max(body * k * mix(vec3f(1.), vec3f(1.08, 1., .88), (r1 - .5) * v), vec3f(.002));
  o.mid = body;
  o.root = mix(g.cUnder.rgb, body, .35);
  o.tip = mix(body * mix(1., 1.18, v), mark, tipM * str);
  o.tip = mix(o.tip, g.cPale.rgb, tipPale * str);
  o.mid = mix(o.mid, mix(body, mark, .5), tipPale * str * .5);
  return o;
}
`;

// Scars and paint. marks.js flattens the skin around each mark: markUv holds, for every vertex, where it lies on that flat skin.
// shapeMap holds the distance to the edge of each shape.
const MARKS = /* wgsl */`
@group(0) @binding(12) var<storage, read> markUv: array<u32>;
@group(0) @binding(13) var shapeMap: texture_2d_array<f32>;
@group(0) @binding(14) var shapeSmp: sampler;
const AWAY = 1e3; // vertices the mark does not reach. So far off that a triangle half outside never crosses the shape
fn markPlace(k: u32, v: u32) -> vec2f { let e = markUv[k * arrayLength(&markUv) / ${MAX_MARKS}u + v]; return select(unpack2x16snorm(e), vec2f(AWAY), e == 0x80008000u); }
fn isScar(k: u32) -> bool { return g.marks[k].a.z > 1.5; }
fn isBand(k: u32) -> bool { return g.marks[k].a.z % 2. > .5; }
// Distance to the edge of mark k in metres, negative inside.
fn markEdge(k: u32, at: vec2f) -> f32 {
  let m = g.marks[k]; if (abs(at.x) > 2.) { return 1.; } var q: vec2f; var y: f32;
  if (isBand(k)) { let w = 1. - abs(1. - abs(at.x) % 2.); y = (at.y - m.b.w - m.b.z * cos(3.14159 * w)) / m.a.y; q = vec2f(w, y / ${(EDGE * 2).toFixed(2)} + .5); }
  else { let d = at - m.b.zw; let p = vec2f(d.x * m.b.x + d.y * m.b.y, d.y * m.b.x - d.x * m.b.y) / m.a.y; y = max(abs(p.x), abs(p.y)); q = p / ${(EDGE * 2).toFixed(2)} + .5; }
  if (abs(y) > ${EDGE.toFixed(2)}) { return .5 * m.a.y; }
  return (.5 - textureSampleLevel(shapeMap, shapeSmp, q, i32(m.a.x), 0.).r) * m.a.y;
}
fn jag(p: vec3f) -> f32 { return (noise(p * 150.) - .5) * .0045 + (noise(p * 420.) - .5) * .002; } // no edge on fur or skin is a clean line
fn covered(edge: f32, soft: f32) -> f32 { return smoothstep(soft, -soft, edge); }
`;
// What the undercoat and the skin add when there are marks: both read the marks for each pixel.
const MARK_PASS = Array.from({ length: MAX_MARKS / 2 }, (_, i) => `@location(${9 + i}) m${i}: vec4f, `).join('');
const MARK_FILL = `if (g.soft.w > .5) { ${Array.from({ length: MAX_MARKS / 2 }, (_, i) => `o.m${i} = vec4f(markOr(${i * 2}u, v), markOr(${i * 2 + 1}u, v));`).join(' ')} }`;
const MARK_OR = 'fn markOr(k: u32, v: u32) -> vec2f { if (f32(k) >= g.soft.w) { return vec2f(AWAY); } return markPlace(k, v); }\n';
const MARK_LIST = `var spots = array<vec2f, ${MAX_MARKS}>(${Array.from({ length: MAX_MARKS / 2 }, (_, i) => `i.m${i}.xy, i.m${i}.zw`).join(', ')});`;

// How thin the body is here, from the ears region, which rises from the foot of the ear to its tip.
const THIN = 'fn thin(ears: f32) -> f32 { return smoothstep(.35, .92, ears); }\n';
const MESH_IN = /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read> nrm: array<vec4f>;
@group(0) @binding(3) var<storage, read> grm: array<vec4f>;
struct Fixed { rest: vec3f, ra: u32, rb: u32, rc: u32, rd: u32, p1: u32 };
@group(0) @binding(4) var<storage, read> fixed_: array<Fixed>;
`;

// Distance from the skin on a coarse grid around the body, made again when the mesh changes. "splat" notes a vertex in each cell the
// skin passes through, "spread" hands the nearest vertex on to the cells around, "settle" turns those into a smooth distance
// (negative inside) and the direction away from the skin. A direction shorter than 1 marks thin parts, such as ears, where sides disagree.
export const FIELD = { x: 80, y: 112, z: 64 };
export const BODY_FIELD = /* wgsl */`
const DIM = vec3i(${FIELD.x}, ${FIELD.y}, ${FIELD.z}); const NONE = 0u;
const FULL = 0x20000u; // set in every cell that knows a vertex
override STEP: i32 = 1;
@group(0) @binding(0) var<uniform> box: vec4f;
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read> nrm: array<vec4f>;
@group(0) @binding(3) var<storage, read> skin: array<u32>; // vertices that belong to the skin
@group(0) @binding(4) var<storage, read_write> first: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> src: array<u32>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var out: texture_storage_3d<rgba16float, write>;
fn at(c: vec3i) -> u32 { return u32(c.x + DIM.x * (c.y + DIM.y * c.z)); }
fn centre(c: vec3i) -> vec3f { return box.xyz + (vec3f(c) + .5) * box.w; }
fn inside(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < DIM); }
@compute @workgroup_size(64) fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&skin)) { return; }
  let v = skin[id.x]; let p = pos[v].xyz; let c = vec3i(floor((p - box.xyz) / box.w)); if (!inside(c)) { return; }
  // nearest to the centre wins: closeness in the high bits, vertex in the low 17. An empty cell is 0.
  atomicMax(&first[at(c)], (u32(32766. - min(distance(p, centre(c)) / box.w, 1.) * 32765.) << 17u) | v);
}
@compute @workgroup_size(4, 4, 4) fn spread(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inside(c)) { return; } let x = centre(c); var best = 1e9; var who = NONE;
  for (var i = 0; i < 27; i++) {
    let q = c + (vec3i(i % 3, i / 3 % 3, i / 9) - 1) * STEP; if (!inside(q)) { continue; }
    let k = src[at(q)]; if (k == NONE) { continue; } let v = k & 0x1ffffu; let e = x - pos[v].xyz; let d = dot(e, e); if (d < best) { best = d; who = v | FULL; }
  }
  dst[at(c)] = who;
}
@compute @workgroup_size(4, 4, 4) fn settle(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (!inside(c)) { return; } let x = centre(c); let own = src[at(c)] & 0x1ffffu;
  if (src[at(c)] == NONE) { textureStore(out, c, vec4f(0., 0., 0., .2)); return; }
  let near = distance(x, pos[own].xyz); var sum = vec4f(0.); var all = 0.;
  for (var i = 0; i < 27; i++) {
    let q = c + vec3i(i % 3, i / 3 % 3, i / 9) - 1; if (!inside(q)) { continue; } if (src[at(q)] == NONE) { continue; } let v = src[at(q)] & 0x1ffffu;
    let e = x - pos[v].xyz; let n = nrm[v].xyz; let l = length(e); let h = dot(e, n); let far = smoothstep(1., 3., l / box.w); let s = select(-1., 1., h >= 0.);
    let w = exp(-(l - near) / box.w * 2.); all += w; sum += w * vec4f(normalize(mix(n, e / max(l, 1e-5) * s, far * .9)), mix(h, s * l, far));
  }
  textureStore(out, c, sum / all);
}
`;

// Grows strands from the current mesh. Entry "clumps" runs first, then "strands".
export const GROW = COMMON + THIN + MESH_IN + PATTERN + MARKS + /* wgsl */`
struct Seed { i0: u32, i1: u32, i2: u32, bary: u32, ca: u32, cb: u32 };
struct Clump { p: vec3f, len: f32, m: vec3f, r: f32, t: vec3f, pad: f32 };
@group(0) @binding(5) var<storage, read> seeds: array<Seed>;
@group(0) @binding(6) var<storage, read_write> outClumps: array<Clump>;
@group(0) @binding(6) var<storage, read> clumps: array<Clump>;
@group(0) @binding(7) var<storage, read_write> strandsOut: array<vec4u>;
@group(0) @binding(8) var field: texture_3d<f32>;
@group(0) @binding(9) var soften: sampler;
override GUARD_START: u32 = 0u;

struct Root { p: vec3f, n: vec3f, ao: f32, dir: vec3f, len: f32, rest: vec3f, a: vec4f, b: vec4f, c: vec4f, d: vec4f, tuft: f32 };
fn root(s: Seed) -> Root {
  let u = unpack2x16unorm(s.bary); let w = vec3f(1. - u.x - u.y, u.x, u.y);
  let n = nrm[s.i0] * w.x + nrm[s.i1] * w.y + nrm[s.i2] * w.z;
  let q = grm[s.i0] * w.x + grm[s.i1] * w.y + grm[s.i2] * w.z;
  let f0 = fixed_[s.i0]; let f1 = fixed_[s.i1]; let f2 = fixed_[s.i2];
  var r: Root;
  let p = pos[s.i0] * w.x + pos[s.i1] * w.y + pos[s.i2] * w.z; r.p = p.xyz; r.tuft = p.w;
  r.n = safeN(n.xyz); r.ao = n.w;
  r.dir = safeN(q.xyz - r.n * dot(q.xyz, r.n) + vec3f(0., -1e-4, 0.));
  r.rest = f0.rest * w.x + f1.rest * w.y + f2.rest * w.z;
  r.a = unpack4x8unorm(f0.ra) * w.x + unpack4x8unorm(f1.ra) * w.y + unpack4x8unorm(f2.ra) * w.z;
  r.b = unpack4x8unorm(f0.rb) * w.x + unpack4x8unorm(f1.rb) * w.y + unpack4x8unorm(f2.rb) * w.z;
  r.c = unpack4x8unorm(f0.rc) * w.x + unpack4x8unorm(f1.rc) * w.y + unpack4x8unorm(f2.rc) * w.z;
  r.d = unpack4x8unorm(f0.rd) * w.x + unpack4x8unorm(f1.rd) * w.y + unpack4x8unorm(f2.rd) * w.z;
  r.len = q.w * g.fur.x * mix(1., g.fur2.w, r.a.z);
  return r;
}
struct Curve { m: vec3f, t: vec3f };
fn around(p: vec3f) -> vec4f { return textureSampleLevel(field, soften, (p - g.box.xyz) / (g.box.w * vec3f(textureDimensions(field))), 0.); }
fn turn(v: vec3f, a: vec3f, b: vec3f) -> vec3f { let w = cross(a, b); return v + cross(w, v) + cross(w, cross(w, v)) / max(1. + dot(a, b), .3); }
// A hair is groomed as if the skin around its root were flat. This lays long hair on the real body: along its length it keeps
// the height it would have over flat skin, so it bends down over an edge and is pushed out of whatever rises in front of it.
// Where the body falls away, the tip also hangs.
fn gap(h: f32, want: f32) -> f32 { return max(h - want, 0.) + min(h - want * .55, 0.); } // hair that meets the body rests a little closer to it
fn drape(r: Root, c0: Curve, len: f32, stray: f32) -> Curve {
  var c = c0; let k = g.soft.z * smoothstep(.015, .05, len); if (k <= 0.) { return c; }
  let bias = clamp(around(r.p).w, -.02, .02); let hm = dot(c.m, r.n); let ht = dot(c.t, r.n); let loose = 1. + 1.3 * stray * stray; // some hairs and locks stand off more, which keeps the outline shaggy
  let f = around(r.p + c.m); let sure = length(f.xyz); let up = f.xyz / max(sure, 1e-4);
  let m = c.m - up * clamp(gap(f.w - bias, hm), -.3 * len, .3 * len) * sure * k;
  let lm = length(c.m); let rest = c.t - c.m; let lt = length(rest); c.m = safeN(m) * lm;
  var t = c.m + turn(rest, r.n, safeN(mix(r.n, up, sure * k)));
  for (var i = 0; i < 3; i++) {
    let q = around(r.p + t); let s = length(q.xyz); let h = q.w - bias; let room = select(gap(h, ht), max(h - ht * loose, 0.), h > ht);
    t += q.xyz / max(s, 1e-4) * clamp(-room, -.4 * len, .4 * len) * s * k * select(1., .7, room > 0.);
    t.y -= clamp(room, 0., g.fur2.z * len * .5) * k;
    t = c.m + safeN(t - c.m) * lt;
  }
  c.t = t; return c;
}
fn bend(r: Root, len: f32, r1: f32, r2: f32, spread: f32) -> Curve {
  let side = cross(r.n, r.dir);
  let d = safeN(r.dir + side * (r1 - .5) * spread + r.n * (r2 - .5) * spread * .4);
  let lift = g.fur.z + .3 * max(-r.tuft, 0.); // the tuft in an ear stands up from it
  let a0 = safeN(mix(d, r.n, clamp(lift * 1.25 + .16, 0., .97)));
  let a1 = safeN(mix(d, r.n, clamp(lift * .55 - .02, 0., .97)));
  var c: Curve;
  c.m = a0 * len * .45;
  c.t = c.m + a1 * len * .55;
  // gravity, limited so hair rests on the skin instead of passing through it
  c.t.y -= g.fur2.z * len * .55; c.m.y -= g.fur2.z * len * .1;
  let h = dot(c.t, r.n); c.t += r.n * max(.13 * len - h, 0.);
  c.t = safeN(c.t) * min(length(c.t), len * .97);
  return drape(r, c, len, r1);
}

@compute @workgroup_size(64) fn clumpPass(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&seeds)) { return; }
  let r = root(seeds[id.x]); let h1 = hash11(id.x * 3u + 1u); let h2 = hash11(id.x * 3u + 2u);
  let len = r.len * mix(.68, 1.18, h1);
  let c = bend(r, len, h1, h2, .75);
  outClumps[id.x] = Clump(r.p, len, r.p + c.m, h2, r.p + c.t, 0.);
}

// Turns a step along the skin (metres, in the pose) into a step on a mark's flat skin, by way of the triangle the hair grows on.
struct Tri { e1: vec3f, e2: vec3f, g: vec3f };
fn tri(s: Seed) -> Tri { let p = pos[s.i0].xyz; let a = pos[s.i1].xyz - p; let b = pos[s.i2].xyz - p; let x = dot(a, a); let y = dot(a, b); let z = dot(b, b); return Tri(a, b, vec3f(z, y, x) / max(x * z - y * y, 1e-14)); }
fn stepOn(t: Tri, d: vec3f, u0: vec2f, u1: vec2f, u2: vec2f) -> vec2f { let a = dot(d, t.e1); let b = dot(d, t.e2); return (u1 - u0) * (t.g.x * a - t.g.y * b) + (u2 - u0) * (t.g.z * b - t.g.y * a); }

@compute @workgroup_size(64) fn strandPass(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let id = gid.x + gid.y * nw.x * 64u;
  if (id >= arrayLength(&seeds)) { return; }
  let s = seeds[id]; let r = root(s);
  let r1 = hash11(id * 4u); let r2 = hash11(id * 4u + 1u); let r3 = hash11(id * 4u + 2u);
  let guard = id >= GUARD_START;
  var len = r.len * mix(.72, 1.1, r3 * r3 * .6 + .4 * r2);
  if (!guard) { len = r.len * g.fur2.y * mix(.7, 1.1, r3); }
  if (r.c.w > .15 + .7 * r3) { len = 0.; }
  // scars: no hair on the scar itself, and hair that would lie across it is cut short, so it shows however long the fur is
  let marks = u32(g.soft.w); var spot: array<vec2f, ${MAX_MARKS}>; var u0: array<vec2f, ${MAX_MARKS}>; var u1: array<vec2f, ${MAX_MARKS}>; var u2: array<vec2f, ${MAX_MARKS}>; var tr: Tri;
  let ragged = jag(r.rest) + (r1 - .5) * .003;
  if (marks > 0u) {
    tr = tri(s); let w = unpack2x16unorm(s.bary);
    for (var k = 0u; k < marks; k++) {
      u0[k] = markPlace(k, s.i0); u1[k] = markPlace(k, s.i1); u2[k] = markPlace(k, s.i2); spot[k] = u0[k] * (1. - w.x - w.y) + u1[k] * w.x + u2[k] * w.y;
      if (!isScar(k) || len <= 0. || abs(spot[k].x) > 2. || fract(r2 * 31.7) > g.marks[k].c.w) { continue; }
      let way = stepOn(tr, r.dir, u0[k], u1[k], u2[k]); var t = 0.; let far = len; let here = markEdge(k, spot[k]) + ragged;
      for (var i = 0; i < 7 && t < far; i++) { let e = markEdge(k, spot[k] + way * t) + ragged; if (e < 0.) { break; } t += max(e, .003); }
      len = min(len * mix(.5, 1., smoothstep(0., .035, here)), select(t * 1.1 + .004 * r3, 0., here < 0.));
    }
  }
  var c = bend(r, max(len, 1e-4), r1, r2, select(.7, .42, guard));
  var pm = r.p + c.m; var pt = r.p + c.t;
  // two levels of clumping: small wisps gather first, then wisps gather into locks
  for (var k = 0u; k < 2u; k++) {
    let ci = select(s.ca, s.cb, k == 0u);
    if (ci == 0xffffffffu || len <= 0.) { continue; }
    let cl = clumps[ci]; let q = clamp(len / max(cl.len, 1e-4), 0., 1.);
    let a = mix(cl.p, cl.m, q); let b = mix(cl.m, cl.t, q); let tgt = mix(a, b, q);
    let hq = q * .5; let mid = mix(mix(cl.p, cl.m, hq), mix(cl.m, cl.t, hq), hq);
    let fly = select(1., .25, fract(r1 * 13.7 + f32(k) * .37) < .16);
    let amt = fly * g.fur.y * smoothstep(.006, .06, r.len) * select(mix(.35, .95, cl.r), mix(.7, 1., cl.r), k == 0u) * select(.8, 1., guard);
    pt = mix(pt, tgt, amt * q); pm = mix(pm, mid, amt * .42 * q);
  }
  // paint sits on the outside of the fur: each part of a hair takes the colour of the spot it lies over, and the root stays mostly clean
  var paint: array<vec4f, 3>;
  for (var k = 0u; k < marks && len > 0.; k++) {
    if (abs(spot[k].x) > 2.) { continue; } let m = g.marks[k];
    let a = markEdge(k, spot[k]); let b = markEdge(k, spot[k] + stepOn(tr, pm - r.p, u0[k], u1[k], u2[k])); let c = markEdge(k, spot[k] + stepOn(tr, pt - r.p, u0[k], u1[k], u2[k]));
    if (isScar(k)) { if (min(b, c) + ragged < -.001 && fract(r2 * 31.7) < m.c.w) { len = 0.; } continue; }
    let dry = clamp(m.c.w * 1.6 - .75 * r2 - .5 * noise(r.rest * 60.) * (1. - m.c.w), 0., 1.); // thin paint misses hairs and wears off in spots
    let on = vec3f(covered(a + ragged, .003) * .55, covered(b + ragged, .003), covered(c + ragged, .003)) * dry;
    for (var i = 0; i < 3; i++) { let w = on[i]; paint[i] = vec4f(mix(paint[i].rgb, m.c.rgb, w / max(w + paint[i].a * (1. - w), 1e-4)), w + paint[i].a * (1. - w)); }
  }
  let col = pattern(r.rest, r.n, r.a, r.b, r.c, r.d, r.tuft, r1, r2);
  let tone = mix(.62, 1.22, hash11(id * 4u + 3u)); let relH = clamp(len / max(r.len, 1e-4), 0., 1.);
  let under = select(1., 0., guard);
  let cr = mix(col.root, g.cUnder.rgb, under * .6);
  let cm = mix(col.mid, g.cUnder.rgb, under * .45);
  let ct = mix(col.tip, mix(col.mid, g.cUnder.rgb, .3), under);
  // short hair is finer
  let wid = clamp(sqrt(q0(r) / .075), .34, 1.25) * mix(.75, 1.2, r2) * select(1.35, 1., guard);
  let o = id * 4u;
  strandsOut[o] = vec4u(bitcast<vec3u>(r.p), packc(mix(cr, paint[0].rgb, paint[0].a)));
  strandsOut[o + 1u] = vec4u(bitcast<vec3u>(pm), packc(mix(cm, paint[1].rgb, paint[1].a) * tone));
  strandsOut[o + 2u] = vec4u(bitcast<vec3u>(pt), packc(mix(ct, paint[2].rgb, paint[2].a) * tone));
  strandsOut[o + 3u] = vec4u(octE(r.n), pack4x8unorm(vec4f(r.ao, relH, r1, thin(r.a.w))), bitcast<u32>(len), bitcast<u32>(wid));
}
// Coat colour at every vertex, for the undercoat layers.
@compute @workgroup_size(64) fn skinPass(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x; if (v >= arrayLength(&fixed_)) { return; }
  let f = fixed_[v]; let k = pattern(f.rest, nrm[v].xyz, unpack4x8unorm(f.ra), unpack4x8unorm(f.rb), unpack4x8unorm(f.rc), unpack4x8unorm(f.rd), pos[v].w, .5, .5);
  strandsOut[v] = vec4u(packc(k.root), packc(k.mid), 0u, 0u);
}
fn q0(r: Root) -> f32 { return max(r.len / max(g.fur.x, .2), .002); }
fn packc(c: vec3f) -> u32 { return pack4x8unorm(vec4f(sqrt(clamp(c, vec3f(0.), vec3f(1.))), 1.)); }
`;

const STRAND_FETCH = /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> strands: array<vec4u>;
override SEGS: u32 = 5u;
struct Pt { p: vec3f, T: vec3f, t: f32, len: f32, wid: f32, n: vec3f, misc: vec4f, o: u32, id: u32, side: f32 };
fn slot(vid: u32, inst: u32) -> u32 { return inst * 32u + vid / ((SEGS + 1u) * 2u); }
fn point(vid: u32, id: u32) -> Pt {
  let vps = (SEGS + 1u) * 2u;
  var q: Pt; q.id = id; q.o = id * 4u;
  let v = vid % vps; q.t = f32(v >> 1u) / f32(SEGS); q.side = f32(v & 1u) * 2. - 1.;
  let d = strands[q.o + 3u];
  let a = bitcast<vec3f>(strands[q.o].xyz); let b = bitcast<vec3f>(strands[q.o + 1u].xyz); let c = bitcast<vec3f>(strands[q.o + 2u].xyz);
  q.n = octD(d.x); q.misc = unpack4x8unorm(d.y); q.len = bitcast<f32>(d.z); q.wid = bitcast<f32>(d.w);
  let t = q.t; let ab = mix(a, b, t); let bc = mix(b, c, t);
  q.p = mix(ab, bc, t); q.T = safeN(bc - ab);
  // curl: a small helix that widens toward the tip
  let s1 = safeN(cross(q.T, q.n)); let s2 = cross(q.T, s1);
  let ph = q.misc.z * 6.283 + t * (4. + g.fur.w * 14.);
  let amp = q.len * (.012 + g.fur.w * .13) * t;
  q.p += (s1 * cos(ph) + s2 * sin(ph)) * amp;
  q.T = safeN(q.T + (s2 * cos(ph) - s1 * sin(ph)) * (.05 + g.fur.w * .75) * t);
  // wind: travelling gusts, strongest at the tips
  if (g.frame.y > 0.) {
    let gust = noise(vec3f(a.xy * 2.2, a.z * 2.2 + g.frame.x * 1.3)) + .5 * noise(a * 7. + g.frame.x * 2.6);
    let w = (vec3f(.8, .06, -.35) * (gust - .45) + s1 * .22 * sin(g.frame.x * 5. + q.misc.z * 40.)) * g.frame.y;
    q.p += (w - q.n * min(dot(w, q.n), 0.)) * q.len * t * t;
  }
  return q;
}
`;

export const SHADOW = COMMON + STRAND_FETCH + /* wgsl */`
override RIM: bool = false;
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> @builtin(position) vec4f {
  let q = point(vid, slot(vid, inst)); let L = select(g.keyDir.xyz, g.rimDir.xyz, RIM);
  if (q.len < .0005) { return vec4f(2., 2., 2., 1.); }
  let side = safeN(cross(q.T, L)) * q.side * .5 * .0011 * q.wid * g.range.z * g.fur2.x * (1. - q.t * .7);
  let w = vec4f(q.p + side, 1.); return select(g.keyVp * w, g.rimVp * w, RIM);
}
`;
export const SHADOW_BODY = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
override RIM: bool = false;
@vertex fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { let w = vec4f(pos[v].xyz, 1.); return select(g.keyVp * w, g.rimVp * w, RIM); }
`;

export const DEPTH = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return g.vp * vec4f(pos[v].xyz, 1.); }
`;

const LIGHT = /* wgsl */`
@group(0) @binding(8) var keyMap: texture_depth_2d;
@group(0) @binding(9) var rimMap: texture_depth_2d;
// Fraction of light that gets through the fur in front of p. Uses depth travelled behind the first
// surface the light meets, so it fades softly like a volume instead of switching on and off.
// y is the share of the lamp not blocked by something solid, such as an arm: deeper than any fur.
fn through(p: vec3f, map: texture_depth_2d, vp: mat4x4f, range: f32, soft: f32, h: f32, taps: i32) -> vec2f {
  let c = vp * vec4f(p, 1.); let size = f32(textureDimensions(map).x);
  let uv = (c.xy * vec2f(.5, -.5) + .5) * size;
  var s = vec2f(0.);
  let rad = 1.2 + soft * size / range;
  for (var i = 0; i < taps; i++) {
    let a = h * 6.2832 + f32(i) * 2.39996; let r = sqrt((f32(i) + fract(h * 7.31)) / f32(taps)) * rad;
    let q = vec2i(uv + vec2f(cos(a), sin(a)) * r);
    if (any(q < vec2i(0)) || any(q >= vec2i(i32(size)))) { s += vec2f(1.); continue; }
    let first = textureLoad(map, q, 0); if (first >= 1.) { s += vec2f(1.); continue; }
    let d = (c.z - first) * range;
    let t = max(d - .002, 0.) / g.pat2.w; let solid = t * t * .04; s += vec2f(exp(-t), 1. / (1. + solid * solid));
  }
  return s / f32(taps);
}
// Light that crosses an ear. Skin and cartilage scatter it until its direction is lost, and blood soaks up all but the reds, so the
// side away from a lamp glows. "through" is asked again from beyond the ear, so a head or hand in the way still casts its shadow.
const BLOOD = vec3f(1., .235, .095);
const EAR = .03; // from one side of an ear to clear of the fur on the other (m)
fn crossing(p: vec3f, n: vec3f, view: vec3f, thin: f32, L: vec3f, lamp: vec3f, map: texture_depth_2d, vp: mat4x4f, range: f32, h: f32) -> vec3f {
  let away = smoothstep(.15, -.75, dot(n, L)); if (thin * away <= .01) { return vec3f(0.); }
  let toward = .75 + .9 * pow(clamp(-dot(view, L), 0., 1.), 3.); // some light keeps going straight on
  return lamp * pow(BLOOD, vec3f(1.45 - .75 * thin)) * (.6 * g.tint.y * thin * away * toward * through(p + L * EAR, map, vp, range, .006, h, 3).y);
}
fn earGlow(p: vec3f, n: vec3f, view: vec3f, thin: f32, h: f32) -> vec3f {
  if (thin <= .01 || g.tint.y <= 0.) { return vec3f(0.); }
  return crossing(p, n, view, thin, g.keyDir.xyz, g.keyCol.rgb, keyMap, g.keyVp, g.range.x, h) + crossing(p, n, view, thin, g.rimDir.xyz, g.rimCol.rgb, rimMap, g.rimVp, g.range.y, h);
}
// Hair in the glow. Light meets several hairs on its way out, so dark fur, as on the back of most ears, hides most of it.
fn inGlow(col: vec3f) -> vec3f { return col * min(1., 1.5 * sqrt(dot(col, vec3f(.3, .59, .11)))); }
// "through" treats an ear as if it were fur and lets white light in. This keeps only what comes around the ear's edge.
fn earShade(tr: f32, n: vec3f, L: vec3f, thin: f32) -> f32 { return tr * mix(1., smoothstep(.45, .95, tr), thin * smoothstep(.1, -.4, dot(n, L))); }
`;

// Hair shading after Marschner et al. 2003: each hair is a rough glass cylinder covered in tilted scales.
//   R    reflects off the surface: the first highlight, in the colour of the lamp
//   TT   passes straight through: the glow of a backlit edge
//   TRT  bounces off the inside of the far wall: the second highlight, in the colour of the hair
// The scales tilt toward the tip, which slides R toward the root and TRT toward the tip, so the two part.
// Around the hair, TT and TRT come from the table in marschner.js. A wrap term adds scattering inside the fur.
const HAIR = /* wgsl */`
@group(0) @binding(10) var scatterMap: texture_2d<f32>;
@group(0) @binding(11) var scatterSmp: sampler;
fn gauss(b: f32, x: f32) -> f32 { return exp(-.5 * x * x / (b * b)) / (2.5066 * b); }
fn fres(c: f32) -> f32 { let f = 1. - clamp(c, 0., 1.); let f2 = f * f; return .0465 + .9535 * f2 * f2 * f; }
// x: angle around the hair, y: effective refraction index. Half a texel in from each edge.
fn around(phi: f32, index: f32) -> vec4f {
  let uv = vec2f(phi / 3.14159, (index - ${TABLE.low.toFixed(3)}) / ${(TABLE.high - TABLE.low).toFixed(3)});
  return textureSampleLevel(scatterMap, scatterSmp, (clamp(uv, vec2f(0.), vec2f(1.)) * (vec2f(${TABLE.width}., ${TABLE.height}.) - 1.) + .5) / vec2f(${TABLE.width}., ${TABLE.height}.), 0.);
}
struct Fibre { T: vec3f, V: vec3f, Vp: vec3f, sv: f32, av: f32, axis: vec3f, sigma: vec3f, deep: vec3f, twice: vec3f, rough: f32 };
struct Lobes { c: vec3f, left: vec3f }; // light sent to the viewer, and the share of the lamp left to scatter softly
// What stays the same for every lamp. roll turns the hair's oval cross-section about its own axis.
fn fibre(V: vec3f, T: vec3f, n: vec3f, col: vec3f, rough: f32, roll: f32) -> Fibre {
  var f: Fibre; f.T = T; f.V = V; f.sv = clamp(dot(T, V), -1., 1.); f.av = asin(f.sv); f.Vp = safeN(V - f.sv * T);
  let a = safeN(cross(T, n)); f.axis = a * cos(roll) + cross(T, a) * sin(roll);
  // What the hair absorbs per radius of path. TRT crosses the hair twice, so it shows the pigment most. A grey coat has
  // no hue of its own to show, but its hairs are dark because of eumelanin, which lets red through best (Chiang 2016).
  f.sigma = -log(col) * .125; f.rough = rough;
  f.deep = mix(f.sigma, dot(f.sigma, vec3f(.3, .59, .11)) * vec3f(.42, .97, 1.95), g.tint.x); f.twice = exp(-f.deep * 8.); return f;
}
// A hair never sends out more light than it gets, whatever the settings. "one" and "two" are the shares of
// a lamp's light that the highlights take, measured by summing them over all directions; they grow as light runs along the hair.
// What passes through can only use the rest, so turning a highlight up takes light from the glow instead of adding any.
fn hairLobes(f: Fibre, L: vec3f) -> Lobes {
  let sl = clamp(dot(f.T, L), -1., 1.); let al = asin(sl);
  let cd = max(cos(.5 * (f.av - al)), .2);               // cosine of the difference angle
  let cl = sqrt(max(1. - sl * sl, .0001));
  let one = .07 / (cl * sqrt(sqrt(cl))) * g.hair.y; let two = .056 / cl * g.hair.y * g.gloss.y * f.twice;
  let fit = min(vec3f(1.), .95 / max(one + two, vec3f(1e-4))); let left = max(1. - (one + two) * fit, vec3f(0.));
  let Lp = safeN(L - sl * f.T); let cphi = clamp(dot(Lp, f.Vp), -1., 1.); let phi = acos(cphi);
  let s = f.av + al;                                      // twice the half angle; positive leans toward the tip
  let b = f.rough * f.rough; let tilt = g.gloss.x * 2.;   // widths and shifts below are doubled to match s
  // R, TT and TRT shift by -1, +1/2 and +3/2 tilts, and are 1, 1/2 and 2 widths wide (table 1 of the paper)
  let mR = gauss(b, s + tilt); let mTT = gauss(b * .5 + .08, s - tilt * .5); let mTRT = gauss(b * 2., s - tilt * 1.5);
  let index = sqrt(1.55 * 1.55 - 1. + cd * cd) / cd;      // Bravais index: 1.55 seen from a slant
  let ch = sqrt(.5 + .5 * cphi);
  var o = fit * mR * .25 * ch * fres(sqrt(clamp(.5 + .5 * dot(f.V, L), 0., 1.))) * g.hair.y;
  // "Light through hair" below 1 dims the glow. Above 1 it makes the hair clearer, which cannot pass 100%.
  let tt = around(phi, index);
  o += mTT * tt.x * exp(-f.sigma * tt.z / max(g.hair.z, 1.)) * min(vec3f(min(g.hair.z, 1.)), left / (.88 + .14 * sl * sl));
  // an oval hair acts like one whose index changes as it turns, which moves the glints from hair to hair
  let h = dot(safeN(Lp + f.Vp + f.axis * 1e-4), f.axis); let c2 = 2. * h * h - 1.;
  let trt = around(phi, index + g.gloss.z + g.gloss.w * c2);
  o += fit * mTRT * trt.y * exp(-f.deep * trt.w) * g.hair.y * g.gloss.y;
  let usual = 1. - .07 / (cl * sqrt(sqrt(cl))) - .056 / cl * f.twice; // the simulation already has highlights of normal strength
  return Lobes(o * cl / (cd * cd), min(left / max(usual, vec3f(.05)), vec3f(1.)));
}
// Light that has already bounced between hairs, which a one-hair model leaves out. It is what makes pale fur pale: hairs a
// little below the surface get light from every side and end up brighter than the ones on top. Fitted to a photon simulation
// of deep fur made of these same hairs (tools/light): coat colour, lamp height mu and depth t (in mean free paths) in, light
// out, within about 5% of the brightest value for pale coats. In the simulation, thick fur under even light returns the coat colour.
struct Pale { fade: vec3f, strength: vec3f, near: vec3f }; // what does not depend on the lamp
fn paleOf(col: vec3f, part: f32) -> Pale {
  let c = clamp(col, vec3f(.01), vec3f(1.)); let x = -log(c); let q = sqrt(c);
  return Pale(.244 + .069 * x + .03 * x * x, .611 * part * q * sqrt(q), 4.043 - .439 * c);
}
fn wander(p: Pale, nl: f32, tr: f32, open: f32) -> vec3f {
  let mu = clamp((nl + .22) / 1.22, 0., 1.); if (mu <= 0. || open < .002) { return vec3f(0.); } // the edge of the lit side is soft
  let t = -log(clamp(tr / open, 1e-9, 1.)) * max(mu, .08); let e = exp(-p.fade * t);
  return p.strength * (mu * open) * max((1. + 1.739 * mu) * e - (p.near * mu - 1.375) * exp(-1.152 * t), vec3f(0.));
}
fn paleness(col: vec3f) -> f32 { return smoothstep(.12, .55, dot(col, vec3f(.3, .59, .11))); }
// Both lamps together. It changes slowly along a hair, so it is worked out per vertex. a, b: what "through" gave for each lamp.
fn wanderBoth(col: vec3f, n: vec3f, a: vec2f, b: vec2f) -> vec3f {
  let part = paleness(col); if (part <= .01) { return vec3f(0.); } let p = paleOf(col, part);
  return wander(p, dot(n, g.keyDir.xyz), a.x, a.y) * g.keyCol.rgb + wander(p, dot(n, g.rimDir.xyz), b.x, b.y) * g.rimCol.rgb * .6;
}
// The same light in darker coats, where it matters less: a simple term judged by eye.
const SOFT = .68;
// fk: which way the hair seems to face. hue: log2 of the colour over its brightness
fn hairScatter(L: vec3f, T: vec3f, fk: vec3f, col: vec3f, hue: vec3f, tr: f32) -> vec3f {
  let sl = dot(T, L); let kaj = sqrt(max(1. - sl * sl, 0.));
  let wrap = clamp((dot(fk, L) + .45) / 2.1, 0., 1.);
  let tint = exp2(hue * (1. - tr) * .2);
  return min(col * tint, vec3f(1.)) * mix(wrap, kaj * wrap * 1.5, .4);
}
`;

// Picks the strands worth drawing: in the picture, and not behind the body. Runs when the camera or the fur changes.
// "sift" lists them, "tally" turns the counts into draw calls. Strands are drawn 32 at a time, so lists are padded.
export const CULL = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<storage, read> strands: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> seen: array<u32>;
struct Args { count: atomic<u32>, n: u32, a: array<u32, 5>, pad: u32 };
@group(0) @binding(3) var<storage, read_write> args: array<Args, 2>;
@group(0) @binding(4) var bodyDepth: texture_depth_2d;
override GUARD_START: u32 = 0u;
fn hidden(p: vec3f, slack: f32) -> bool {
  let toCam = g.cam.xyz - p; let q = g.vp * vec4f(p + toCam / length(toCam) * slack, 1.);
  if (q.w < .05) { return false; }
  let u = q.xy / q.w * vec2f(.5, -.5) + .5; if (any(u < vec2f(0.)) || any(u > vec2f(1.))) { return false; }
  let size = vec2f(textureDimensions(bodyDepth)); let c = vec2i(u * size - .5); let top = vec2i(size) - 1;
  var far = 0.; // the farthest of the four nearest samples, so edges stay on the safe side
  for (var k = 0; k < 4; k++) { far = max(far, textureLoad(bodyDepth, clamp(c + vec2i(k & 1, k >> 1), vec2i(0), top), 0)); }
  return q.z / q.w > far;
}
@compute @workgroup_size(64) fn sift(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let id = gid.x + gid.y * nw.x * 64u; if (id * 4u >= arrayLength(&strands)) { return; }
  let guard = id >= GUARD_START; let rank = select(id, id - GUARD_START, guard);
  if (f32(rank) >= select(g.view.z, g.view.w, guard)) { return; }
  let len = bitcast<f32>(strands[id * 4u + 3u].z); let a = bitcast<vec3f>(strands[id * 4u].xyz);
  if (len < .0005 || hash11(id * 5u + 3u) > share(length(g.cam.xyz - a))) { return; } let m = bitcast<vec3f>(strands[id * 4u + 1u].xyz); let t = bitcast<vec3f>(strands[id * 4u + 2u].xyz);
  // wind and curl move the tip, so everything gets a margin that grows with them
  let loose = len * (.15 + .15 * g.fur.w + g.frame.y * .8) + .004;
  let mid = (a + t) * .5; let q = g.vp * vec4f(mid, 1.); let reach = (length(t - a) * .5 + loose) * g.view.xy;
  if (q.w < -len || any(abs(q.xy) > vec2f(q.w) + reach)) { return; }
  if (hidden(a, .012) && hidden(m, loose) && hidden(t, loose)) { return; }
  let s = u32(guard); let at = atomicAdd(&args[s].count, 1u); seen[select(0u, GUARD_START, guard) + at] = id;
}
@compute @workgroup_size(1) fn tally() {
  for (var s = 0u; s < 2u; s++) {
    let n = atomicLoad(&args[s].count); let full = (n + 31u) / 32u;
    for (var k = n; k < full * 32u; k++) { seen[s * GUARD_START + k] = 0xffffffffu; }
    args[s].a[1] = full; args[s].n = n;
  }
}
`;

const LIT = /* wgsl */`
const FAINT = .006; // the share of a lamp below which its direct light is not worth working out
struct Lit { key: f32, rim: f32, occ: f32, high: f32, glow: vec3f };
// One hair under both lamps and the surroundings. shine: 0 leaves only the soft light, for the undercoat.
fn shade(col: vec3f, T: vec3f, V: vec3f, n: vec3f, l: Lit, roll: f32, shine: bool) -> vec3f {
  let lum = dot(col, vec3f(.3, .59, .11)); let pale = smoothstep(.12, .55, lum); var rest = vec3f(1.);
  let deep = mix(.8, .38, clamp(dot(col, vec3f(.33)) * 1.6, 0., 1.)); // pale fur lets more light wander inside
  let Nf = safeN(V - T * dot(T, V)); let fk = safeN(mix(Nf, n, .62)); let hue = log2(clamp(col / max(lum, .001), vec3f(.05), vec3f(4.)));
  var c = vec3f(0.); var fib: Fibre; let direct = shine && max(l.key, l.rim) > FAINT; if (direct) { fib = fibre(V, T, n, col, g.hair.x, roll); }
  for (var k = 0; k < 2; k++) {
    let key = k == 0; let L = select(g.rimDir.xyz, g.keyDir.xyz, key); let tr = select(l.rim, l.key, key); if (tr < FAINT) { continue; }
    var s = vec3f(0.); // Lamp strengths leave out pi here, so the lobes are multiplied by it
    if (pale < .99) { s += (1. - pale) * SOFT * hairScatter(L, T, fk, col, hue, tr) * pow(tr, deep) * select(mix(.35, .8, l.high), mix(.45, 1., l.high), key); }
    if (shine) { let h = hairLobes(fib, L); rest = min(rest, h.left); s = s * h.left + h.c * tr * 3.14159 * select(.6, mix(.5, 1., l.occ), key); }
    else { let sl = dot(T, L); s += pale * .12 * col * sqrt(max(1. - sl * sl, 0.)) * tr * select(.6, 1., key); }
    c += s * select(g.rimCol.rgb, g.keyCol.rgb, key);
  }
  c += l.glow * rest;
  let N = safeN(mix(Nf, n, .65));
  var gleam = 0.; if (shine) { gleam = min((fres(dot(N, V)) * .5 + .012) * g.hair.y * l.occ * l.occ * l.high, 1.); }
  c += env(N, 1.) * col * exp2(log2(max(l.occ, 1e-4)) * (1.25 - .5 * col)) * (1. - gleam);
  if (shine) { c += env(reflect(-V, safeN(mix(Nf, n, .35))), .55) * gleam; }
  return c;
}
// Where the four samples of a pixel sit, measured from its centre (fixed by the WebGPU standard)
const SPOTS = array<vec2f, 4>(vec2f(-.125, -.375), vec2f(.375, -.125), vec2f(-.375, .125), vec2f(.125, .375));
`;

// Every strand is a ribbon that carries a wisp of FINE separate hairs, so the fur shows several times more hair than
// it has geometry. Gaps between the hairs are cut out per sample, which antialiases them like real edges.
export const STRAND = COMMON + STRAND_FETCH + LIGHT + HAIR + LIT + /* wgsl */`
const FINE = 5.;
@group(0) @binding(2) var<storage, read> seen: array<u32>;
override FIRST: u32 = 0u;
// Centroid sampling matters: at a pixel centre outside a thin hair, plain interpolation runs past the
// hair's own range, and a slightly negative light value turns pow() into NaN on many graphics cards.
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(perspective, centroid) w: vec3f, @location(1) @interpolate(perspective, centroid) T: vec3f, @location(2) @interpolate(perspective, centroid) n: vec3f,
  @location(3) @interpolate(perspective, centroid) col: vec3f, @location(4) @interpolate(perspective, centroid) lit: vec4f, @location(5) @interpolate(flat) seed: u32, @location(6) @interpolate(perspective, centroid) cov: f32,
  @location(7) at: vec2f, @location(8) @interpolate(perspective, centroid) glow: vec3f }; // across the ribbon -1..1 and along it 0..1; not centroid, since samples are offset from the centre
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> V {
  let id = seen[FIRST + slot(vid, inst)]; var o: V;
  if (id == 0xffffffffu) { o.pos = vec4f(2., 2., 2., 1.); return o; }
  let q = point(vid, id);
  let toCam = g.cam.xyz - q.p; let dist = length(toCam); let view = toCam / dist;
  let taper = mix(.55, 1., smoothstep(0., .3, q.t)) * (1. - .55 * q.t * q.t);
  let w = RIBBON * q.wid * g.fur2.x * g.hair.w * taper / share(dist);
  let px = dist * g.cam.w * .75; let ww = max(w, px);
  o.cov = min(w / px, 1.); o.at = vec2f(q.side, q.t);
  o.w = q.p + safeN(cross(q.T, view)) * q.side * ww * .5;
  o.pos = g.vp * vec4f(o.w, 1.); o.T = q.T; o.n = q.n;
  let c0 = unpack4x8unorm(strands[q.o].w).rgb; let c1 = unpack4x8unorm(strands[q.o + 1u].w).rgb; let c2 = unpack4x8unorm(strands[q.o + 2u].w).rgb;
  let c = mix(mix(c0, c1, smoothstep(0., .5, q.t)), c2, smoothstep(.52, .86, q.t)); o.col = c * c;
  let h = fract(q.misc.z * 17.3 + f32(q.id & 255u) * .618 + g.frame.z * .381966);
  let height = q.t * q.misc.y;
  var sun = through(q.p, keyMap, g.keyVp, g.range.x, g.frame.w, h, 4); var rim = through(q.p, rimMap, g.rimVp, g.range.y, .004, h, 3); let ear = q.misc.w;
  if (ear > .01) { sun.x = earShade(sun.x, q.n, g.keyDir.xyz, ear); rim.x = earShade(rim.x, q.n, g.rimDir.xyz, ear); }
  o.glow = wanderBoth(o.col, o.n, sun, rim) + inGlow(o.col) * earGlow(q.p, q.n, view, ear, h) * exp(-q.len * q.t / .03) * mix(.35, 1., q.t);
  o.lit = vec4f(sun.x, rim.x,
    q.misc.x * mix(.1, 1., pow(height, 1.15)), height);
  o.seed = q.id;
  return o;
}
fn cell(at: vec2f) -> f32 { return clamp(floor((at.x * .5 + .5) * FINE), 0., FINE - 1.); }
fn onHair(at: vec2f, seed: u32) -> bool {
  let c = cell(at); let k = seed * 16u + u32(c); let r = hash11(k); let e = fract(r * 57.3);
  let x = (at.x * .5 + .5) * FINE - c - .5 - (r - .5) * .5 * (1. - at.y * .5);
  return at.y < mix(.66, 1.02, e) && abs(x) < mix(.34, .5, fract(r * 13.7)) * (1. - .8 * pow(max(at.y, 0.) / mix(.66, 1.02, e), 2.5));
}
struct F { @location(0) c: vec4f, @builtin(sample_mask) m: u32 };
@fragment fn fs(i: V) -> F {
  var o: F; let dx = dpdx(i.at); let dy = dpdy(i.at);
  o.m = 0u; let s = u32(i.pos.x) * 1973u + u32(i.pos.y) * 9277u + i.seed * 26699u + u32(g.frame.z) * 7919u;
  for (var k = 0u; k < 4u; k++) {
    let d = SPOTS[k]; // ribbons thinner than a pixel are thinned by chance on top
    if (onHair(i.at + dx * d.x + dy * d.y, i.seed) && (i.cov > .98 || hash11(s + k * 101u) < i.cov)) { o.m |= 1u << k; }
  }
  if (o.m == 0u) { discard; }
  let V = safeN(g.cam.xyz - i.w); let at = clamp(i.at, vec2f(-1., 0.), vec2f(1.));
  // each hair gets its own lean, tone and roll; differences fade once hairs are too small to tell apart
  let k = i.seed * 16u + u32(cell(at)); let r = hash11(k + 7u) - .5; let near = 1. / (1. + .35 * FINE * abs(dx.x) + .35 * FINE * abs(dy.x));
  let T0 = safeN(i.T); let S = safeN(cross(T0, V)); let T = safeN(T0 + S * r * .24 * near);
  let n = safeN(safeN(i.n) + S * at.x * .45);
  let tone = 1. + (fract(r * 91.7) - .5) * .7 * near; let col = max(i.col * tone, vec3f(.003));
  // some hairs of a wisp lie behind the others: less light reaches them, most of all near the root
  let sunk = 1. - (.25 + .35 * near) * hash11(k + 3u) * (1. - .7 * at.y);
  let lit = clamp(i.lit * vec4f(sunk, sunk, sunk, 1.), vec4f(0.), vec4f(1.));
  o.c = vec4f(squeeze(shade(col, T, V, n, Lit(lit.x, lit.y, lit.z, lit.w, max(i.glow, vec3f(0.)) * tone), hash11(k + 5u) * 6.2832, true)), 1.);
  return o;
}
`;

// The undercoat: a stack of see-through copies of the skin, each a little higher and leaning with the fur. Fine columns of
// noise, fixed to the skin, line up from layer to layer and read as dense down between the strands.
export const down = marked => COMMON + MESH_IN + THIN + LIGHT + HAIR + LIT + (marked ? MARKS + MARK_OR : '') + /* wgsl */`
@group(0) @binding(5) var<storage, read> coat: array<vec4u>;
struct V { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) T: vec3f, @location(2) n: vec3f, @location(3) col: vec3f, @location(4) lit: vec4f, @location(5) rest: vec3f, @location(6) high: f32, @location(7) bare: f32, @location(8) glow: vec3f, ${marked ? MARK_PASS + `@location(${9 + MAX_MARKS / 2}) over: vec3f` : ''} };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) layer: u32) -> V {
  let f = fixed_[v]; let N = nrm[v]; let q = grm[v]; let ra = unpack4x8unorm(f.ra); let rc = unpack4x8unorm(f.rc); var o: V;
  let h = 1. - (f32(layer) + .3) / max(g.soft.x, 1.);   // outermost first, so it hides the ones below
  let len = q.w * g.fur.x * mix(1., g.fur2.w, ra.z) * g.fur2.y; let up = len * (.2 + g.fur.z * .5);
  o.w = pos[v].xyz + N.xyz * up * h + q.xyz * len * .6 * h * h; o.T = safeN(N.xyz * up + q.xyz * len * 1.2 * h + vec3f(0., 1e-5, 0.));
  o.pos = g.vp * vec4f(o.w, 1.); o.n = N.xyz; o.rest = f.rest; o.high = h; o.bare = max(rc.w, 1. - smoothstep(.001, .006, len));
  let root = unpack4x8unorm(coat[v].x).rgb; let mid = unpack4x8unorm(coat[v].y).rgb;
  o.col = mix(mix(root * root, g.cUnder.rgb, .5) * .8, mid * mid, .5 * h);
  let r = fract(f32(v & 1023u) * .618 + g.frame.z * .381966);
  var sun = through(o.w, keyMap, g.keyVp, g.range.x, g.frame.w, r, 2); var rim = through(o.w, rimMap, g.rimVp, g.range.y, .004, r, 2); let ear = thin(ra.w);
  if (ear > .01) { sun.x = earShade(sun.x, o.n, g.keyDir.xyz, ear); rim.x = earShade(rim.x, o.n, g.rimDir.xyz, ear); }
  o.glow = wanderBoth(o.col, o.n, sun, rim) + inGlow(o.col) * earGlow(o.w, o.n, safeN(g.cam.xyz - o.w), ear, r) * exp(-len * h / .03);
  o.lit = vec4f(sun.x, rim.x, N.w * mix(.06, .36, h * h), h * .4);
  ${marked ? MARK_FILL + ' o.over = q.xyz * len * .6 * h * h;' : ''}
  return o;
}
struct F { @location(0) c: vec4f, @builtin(sample_mask) m: u32 };
@fragment fn fs(i: V) -> F {
  var o: F; let size = fwidth(i.rest); let blur = smoothstep(.5, 1.4, max(size.x, max(size.y, size.z)) * 1000.);
  let tuft = mix(.55, 1.05, noise(i.rest * 210.)); let q = i.high / tuft;
  var bare = i.bare; var col = i.col;
${marked ? `  // how the flat skin of each mark runs across the picture tells which spot this layer has been combed over
  let wx = dpdx(i.w); let wy = dpdy(i.w); ${MARK_LIST} let ga = dot(wx, wx); let gb = dot(wx, wy); let gc = dot(wy, wy); let gd = max(ga * gc - gb * gb, 1e-20); let ox = dot(i.over, wx); let oy = dot(i.over, wy);
  let go = vec2f(gc * ox - gb * oy, ga * oy - gb * ox) / gd; var gx: array<vec2f, ${MAX_MARKS}>; for (var k = 0; k < ${MAX_MARKS}; k++) { gx[k] = dpdx(spots[k]) * go.x + dpdy(spots[k]) * go.y; }
  let rough = jag(i.rest);
  for (var k = 0u; k < u32(g.soft.w); k++) {
    if (abs(spots[k].x) > 2.) { continue; } let m = g.marks[k]; let e = markEdge(k, spots[k]) + rough; let at = spots[k] + clamp(gx[k], vec2f(-.1), vec2f(.1)); let e2 = markEdge(k, at) + rough;
    if (isScar(k)) { bare += covered(min(e, e2) - .001, .002) * m.c.w * 1.2 + (1. - smoothstep(0., .02, e2)) * i.high * m.c.w * .5; } else { col = mix(col, m.c.rgb, covered(e2, .003) * m.c.w * (.35 + .5 * i.high)); }
  }` : ''}
  let need = .2 + .62 * q * q + bare + (1. - min(g.soft.y * 1.6, 1.)) * .4; // how strong the noise must be here to be hair
  let v = noise(i.rest * 1000.); let edge = clamp((v - need) * 5. + .5, 0., 1.); let cov = mix(edge, clamp(1.25 - 1.35 * need, 0., 1.), blur);
  o.m = 0u; let s = u32(i.pos.x) * 1973u + u32(i.pos.y) * 9277u + u32(i.high * 97.) * 26699u + u32(g.frame.z) * 7919u;
  for (var k = 0u; k < 4u; k++) { if (hash11(s + k * 101u) < cov) { o.m |= 1u << k; } }
  if (o.m == 0u) { discard; }
  let lit = clamp(i.lit, vec4f(0.), vec4f(1.)); let V = safeN(g.cam.xyz - i.w);
  o.c = vec4f(squeeze(shade(max(col * mix(.75 + .5 * v, 1., blur), vec3f(.003)), safeN(i.T), V, safeN(i.n), Lit(lit.x, lit.y, lit.z, lit.w, max(i.glow, vec3f(0.))), 0., false)), 1.);
  return o;
}
`;

// Skin below the fur, plus eyes, nose, claws, teeth, mouth (chosen by instance index).
export const body = marked => COMMON + MESH_IN + PATTERN + THIN + LIGHT + (marked ? MARKS + MARK_OR : '') + /* wgsl */`
struct V { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) col: vec3f, @location(3) bare: f32, @location(4) ao: f32, @location(5) @interpolate(flat) kind: u32, @location(6) rest: vec3f, @location(7) dark: f32, @location(8) nose: f32, @location(15) ear: f32, ${marked ? MARK_PASS : ''} };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) kind: u32) -> V {
  let f = fixed_[v]; let N = nrm[v]; var o: V;
  o.w = pos[v].xyz; o.pos = g.vp * vec4f(o.w, 1.); o.n = N.xyz; o.ao = N.w; o.kind = kind; o.rest = f.rest;
  let c = unpack4x8unorm(f.rc); o.bare = c.w; let dk = unpack4x8unorm(f.rd); o.dark = dk.y; o.nose = dk.w; o.ear = thin(unpack4x8unorm(f.ra).w);
  let k = pattern(f.rest, N.xyz, unpack4x8unorm(f.ra), unpack4x8unorm(f.rb), c, dk, pos[v].w, .5, .5);
  o.col = mix(k.root, k.mid, .4);
  ${marked ? MARK_FILL : ''}
  return o;
}
fn ggx(nh: f32, a: f32) -> f32 { let d = nh * nh * (a * a - 1.) + 1.; return a * a / (3.14159 * d * d); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  var n = safeN(i.n); let V = safeN(g.cam.xyz - i.w);
  var alb = vec3f(.022, .018, .017); var rough = .48; var glow = vec3f(0.); var spec = .04; var fuzz = 0.;
  ${marked ? `${MARK_LIST} let wx = dpdx(i.w); let wy = dpdy(i.w); var bumps: array<vec2f, ${MAX_MARKS}>; var edges: array<f32, ${MAX_MARKS}>; let ragged = jag(i.rest);
  for (var k = 0; k < ${MAX_MARKS}; k++) { var e = 1.; if (k < i32(g.soft.w)) { e = markEdge(u32(k), spots[k]) + ragged; } edges[k] = e; let h = smoothstep(.0015, -.006, e); bumps[k] = vec2f(dpdx(h), dpdy(h)); }` : ''}
  if (i.kind == 0u) {
    fuzz = 1. - i.bare; alb = mix(mix(vec3f(.075, .036, .033), alb, max(i.dark, step(i.bare, .3))), i.col * .3, fuzz); rough = mix(.45, .9, fuzz);
    let bump = noise(i.rest * 420.) - .5; n = safeN(n + (bump * .3) * vec3f(noise(i.rest * 300.) - .5, bump, noise(i.rest * 260.) - .5));
    // the nose and the paw pads: the edge is a smooth line through the interpolated distance, not the mesh triangles
    let pad = smoothstep(.47, .53, i.nose);
    if (pad > 0.) {
      let paw = i.rest.y < 1.6; // the pads of hands and feet use the same channel: greyer, drier, with a coarser grain, and worn smooth in spots
      let q = i.rest * select(760., 520., paw); let peb = vec3f(noise(q), noise(q + 9.), noise(q + 21.)) + .5 * vec3f(noise(q * 2.1), noise(q * 2.1 + 9.), noise(q * 2.1 + 21.)) - .75;
      n = safeN(mix(n, safeN(i.n) + peb * select(.16, .4, paw), pad));
      let worn = noise(i.rest * 70.); alb = mix(alb, select(vec3f(.008, .0072, .0078), mix(vec3f(.010, .0085, .0085), vec3f(.020, .0165, .016), worn), paw), pad); rough = mix(rough, select(.4, mix(.62, .48, worn), paw), pad); fuzz *= 1. - pad;
    }
${marked ? `    for (var k = 0u; k < u32(g.soft.w); k++) {
      if (edges[k] > .02) { continue; } let m = g.marks[k];
      if (!isScar(k)) { alb = mix(alb, m.c.rgb * mix(.8, .45, fuzz), covered(edges[k], .0015) * m.c.w * (.75 + .25 * noise(i.rest * 90.))); continue; }
      // scar tissue: a raised, slightly shiny ridge, red while fresh and pale once old, with sore skin at its edge
      let on = covered(edges[k], .0012); let old = m.a.w; let streak = noise(i.rest * vec3f(260., 60., 260.)); let deep_ = smoothstep(0., -.005, edges[k]);
      let blot = noise(i.rest * 75.);
      let tissue = mix(mix(vec3f(.11, .022, .018), vec3f(.17, .018, .015), deep_), mix(vec3f(.12, .06, .05), mix(vec3f(.23, .125, .105), vec3f(.31, .21, .185), blot), deep_), old) * (.65 + .55 * streak) * mix(1., .75 + .25 * deep_, i.ao) * mix(1., .45 + 1.1 * noise(i.rest * 34. + 7.), smoothstep(-.012, -.03, edges[k])); // wide scars are blotchy
      alb = mix(alb, tissue, on); fuzz *= 1. - on; rough = mix(rough, mix(.33, .42, old), on);
      let a = cross(wy, n); let b = cross(n, wx); let det = dot(wx, a); n = safeN(abs(det) * n - sign(det) * mix(-.0016, .0028, smoothstep(.1, .5, old)) * (bumps[k].x * a + bumps[k].y * b));
    }` : ''}
  } else if (i.kind == 1u) {
    let side = sign(i.rest.x); let d = dot(n, safeN(vec3f(side * .42, .02, 1.))); let r = acos(clamp(d, -1., 1.));
    let iris = (1. - smoothstep(.7, .78, r)); let fib = .7 + .5 * noise(vec3f(atan2(n.y, n.x) * 9., r * 4., side));
    alb = mix(vec3f(.16, .12, .1), g.cEye.rgb * fib * mix(1.25, .45, smoothstep(.3, .72, r)), iris);
    alb *= smoothstep(.27, .33, r); alb *= mix(1., .1, smoothstep(.72, .8, r) * (1. - smoothstep(.86, 1.2, r))); rough = .06; glow = g.cEye.rgb * iris * smoothstep(.27, .4, r) * .06;
  } else if (i.kind == 2u) { alb = vec3f(.012, .011, .012); rough = .3 + .16 * noise(i.rest * 500.); n = safeN(n + (vec3f(noise(i.rest * 520.), noise(i.rest * 520. + 9.), noise(i.rest * 520. + 21.)) - .5) * .4); }
  else if (i.kind == 3u) { alb = vec3f(.035, .03, .027); rough = .33; }
  else if (i.kind == 4u) { // enamel: ivory with a yellower neck, faint growth lines and a paler tip. nose is the height up the crown
    let up = i.nose; let grain = noise(i.rest * vec3f(900., 130., 900.)); let stain = noise(i.rest * 210.);
    alb = mix(vec3f(.40, .28, .135), vec3f(.66, .59, .45), smoothstep(-.05, .5, up + (stain - .5) * .25)) * (.9 + .16 * grain); rough = .2 + .12 * grain;
  }
  else if (i.kind == 5u) {
    alb = vec3f(.16, .035, .035); rough = .3;
    // the gums carry 1 in nose. They are pink with black patches along the teeth, and turn into the dark skin of the lips away from them
    if (i.nose > .5) { alb = mix(alb * .15 + vec3f(.019, .0155, .0145), mix(vec3f(.022, .015, .016), vec3f(.066, .023, .023), smoothstep(.38, .62, noise(i.rest * 120.))), smoothstep(.3, .9, i.dark)); rough = mix(.45, .28, i.dark); }
  }
  let h = hash31(vec3f(i.pos.xy, g.frame.z));
  let tk = through(i.w + n * .003, keyMap, g.keyVp, g.range.x, g.frame.w + .003, h, 5).x; let tr = through(i.w + n * .003, rimMap, g.rimVp, g.range.y, .005, h, 4).x;
  let deep = mix(1., .16, fuzz); // skin sits in the shade of the fur above it
  var c = alb * env(n, 1.) * i.ao * deep;
  let nv = clamp(dot(n, V), .02, 1.); let F = spec + (1. - spec) * pow(1. - nv, 5.) * (1. - rough);
  c += env(reflect(-V, n), rough) * F * i.ao * (1. - fuzz);
  for (var k = 0; k < 2; k++) {
    let L = select(g.rimDir.xyz, g.keyDir.xyz, k == 0); let lc = select(g.rimCol.rgb * tr, g.keyCol.rgb * tk, k == 0);
    let nl = max(dot(n, L), 0.); let H = safeN(L + V);
    c += lc * nl * (alb * mix(1., .5, fuzz) + ggx(clamp(dot(n, H), 0., 1.), max(rough * rough, .012)) * (spec + .96 * pow(1. - clamp(dot(H, V), 0., 1.), 5.)) * .25 / max(nl * .5 + nv * .5, .1) * (1. - fuzz));
  }
  if (i.kind == 0u && i.ear > .01) { // the skin of the ear itself, with a few darker veins
    let vein = abs(noise(i.rest * vec3f(95., 40., 95.)) - .5); c += earGlow(i.w, n, V, i.ear, h) * .3 * inGlow(sqrt(i.col)) * mix(.5, 1., smoothstep(.01, .06, vein));
  }
  return vec4f(squeeze(c + glow), 1.);
}
`;

// Backdrop and floor in one full-screen pass.
export const STAGE = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> g: Globals;
` + LIGHT + /* wgsl */`
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = vec2f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1.); return V(vec4f(p, 1., 1.), p); }
struct F { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fs(i: V) -> F {
  let far = g.invVp * vec4f(i.uv, 1., 1.); let d = normalize(far.xyz / far.w - g.cam.xyz);
  let el = d.y; var c = mix(g.bg0.rgb, g.bg1.rgb, smoothstep(-.18, .62, el));
  let az = safeN(vec3f(d.x, 0., d.z)); let bk = -safeN(vec3f(g.cam.x, 0., g.cam.z));
  c *= .55 + .75 * exp(-(1. - dot(az, bk)) * 5. - (el - .02) * (el - .02) * 6.);
  var o: F; o.z = 1.;
  if (d.y < -.0005) {
    let t = -g.cam.y / d.y; let p = g.cam.xyz + d * t; let r = length(p.xz);
    if (t > 0. && r < 14.) {
      let h = hash31(vec3f(i.pos.xy, g.frame.z));
      let s = through(p + vec3f(0., .002, 0.), keyMap, g.keyVp, g.range.x, .05, h, 12).x; let s2 = through(p + vec3f(0., .002, 0.), rimMap, g.rimVp, g.range.y, .05, h, 8).x;
      let feet = exp(-dot(vec2f(abs(p.x) - .27, p.z - .06), vec2f(abs(p.x) - .27, p.z - .06)) * 26.) * .62 + exp(-r * r * 2.2) * .4;
      let grain = .93 + .14 * noise(p * 60.);
      let lit = g.floorCol.rgb * grain * (g.keyCol.rgb * max(g.keyDir.y, 0.) * s * .8 + g.rimCol.rgb * max(g.rimDir.y, 0.) * s2 * .35 + env(vec3f(0., 1., 0.), 1.) * (1. - clamp(feet, 0., .9)));
      c = mix(lit, c, smoothstep(1.2, 5.5, r));
      let cp = g.vp * vec4f(p, 1.); o.z = clamp(cp.z / cp.w, 0., 1.);
    }
  }
  o.c = vec4f(squeeze(c), 0.); return o; // no alpha: the exposure meter looks at the creature only
}
`;

// Auto-exposure. "measure" sorts the brightness of the creature into steps of a quarter stop, "settle" picks an exposure that
// puts its bright parts just below white, and moves there smoothly. Dark coats and night light are lifted a little at most,
// so black fur stays black and moonlight stays dim.
export const METER = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> k: array<vec4f, 2>; // [1]: share of auto-exposure, step toward the goal, goal, lift
@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>, 64>;
@group(0) @binding(3) var<storage, read_write> state: vec4f; // exposure, 1 once it has been set, bright level, -
const BRIGHT = .9;    // how much of the creature is darker than the level that is metered
// goal: where that level should land before the tone curve. lift: the most a dark picture is brightened.
@compute @workgroup_size(8, 8) fn measure(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(src); let s = textureLoad(src, vec2u((vec2f(id.xy) + .5) / 128. * vec2f(size)), 0);
  if (s.a < .9) { return; } let p = max(s.r, max(s.g, s.b)); let v = p / max(1. - p, .002);
  atomicAdd(&bins[u32(clamp(log2(max(v, 1e-4)) * 4. + 40., 0., 63.))], 1u);
}
@compute @workgroup_size(1) fn settle() {
  var n: array<f32, 64>; var all = 0.; for (var i = 0; i < 64; i++) { n[i] = f32(atomicExchange(&bins[i], 0u)); all += n[i]; }
  if (all < 30.) { if (state.y == 0.) { state.x = 1.; } return; } // the creature is out of the picture
  var i = 0; var sum = 0.; while (i < 63 && sum + n[i] < all * BRIGHT) { sum += n[i]; i++; }
  let level = exp2((f32(i) + (all * BRIGHT - sum) / max(n[i], 1.) - 40.) / 4.); let want = k[1].z / level;
  let goal = pow(want / pow(1. + pow(want / k[1].w, 4.), .25), k[1].x);
  state = vec4f(select(goal, state.x * pow(goal / state.x, k[1].y), state.y > 0.), 1., level, 0.);
}
`;

export const POST = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> k: array<vec4f, 2>; // [0]: exposure, vignette, brightest level the screen shows (1 = normal white), 1 for Tony McMapface
@group(0) @binding(2) var<storage, read> auto_: vec4f;
@group(0) @binding(3) var lut: texture_3d<f32>;
@group(0) @binding(4) var smooth_: sampler;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = vec2f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1.); return V(vec4f(p, 0., 1.), p); }
@fragment fn copy(i: V) -> @location(0) vec4f { return textureLoad(src, vec2i(i.pos.xy), 0); }
// Filmic curve that keeps picked coat colours close to what was chosen (after Khronos PBR Neutral, without its toe, which oversaturated dark fur).
// top: the brightest level the screen shows. Above 1 the highlights keep more of their real strength; everything below .76 stays the same.
fn tone(c0: vec3f, top: f32) -> vec3f {
  var c = c0; let room = top - .76;
  let p = max(c.r, max(c.g, c.b)); if (p < .76) { return c; }
  let np = top - room * room / (p + room - .76); c *= np / p;
  return mix(c, vec3f(np), 1. - 1. / (.15 * (p - np) + 1.));
}
// Tony McMapface by Tomasz Stachowiak: eases bright colours toward white the way the eye sees them. Dark colours pass almost unchanged,
// so scaling by the screen's brightest level gives the same curve with a higher white.
fn tony(c: vec3f, top: f32) -> vec3f { let s = c / top; return textureSampleLevel(lut, smooth_, s / (s + 1.) * (47. / 48.) + .5 / 48., 0.).rgb * top; }
@fragment fn show(i: V) -> @location(0) vec4f {
  let s = textureLoad(src, vec2i(i.pos.xy), 0).rgb; var c = s / max(1. - max(s.r, max(s.g, s.b)), .002);
  c *= k[0].x * auto_.x * (1. - k[0].y * dot(i.uv, i.uv) * .28); if (k[0].w > .5) { c = tony(max(c, vec3f(0.)), k[0].z); } else { c = max(tone(c, k[0].z), vec3f(0.)); }
  c = select(1.055 * pow(c, vec3f(1. / 2.4)) - .055, c * 12.92, c < vec3f(.0031308));
  let n = fract(sin(dot(i.pos.xy, vec2f(12.9898, 78.233))) * 43758.5453) - .5;
  return vec4f(c + n / 255., 1.);
}
`;
