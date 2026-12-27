// Every pose on random builds (a sat-on tail may press into the ground): no broken numbers, feet and planted hands on the ground (long claws may dig in a little), little folding. Needs only Node.
import fs from 'fs'; import { WerewolfModel, PARAMS, DEFAULTS, POSES, POSE_GROUPS } from '../werewolf-model.js';
const b = fs.readFileSync(new URL('../werewolf.bin', import.meta.url)), m = new WerewolfModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = m.vertexCount, R = m.arrays, F = R.index, skin = m.groups[0].count;
const own = (i, set) => { let w = 0; for (let k = i * 6; k < i * 6 + 6; k++) if (set.includes(m._bi[k])) w += m._bw[k]; return w > 200; }, pick = set => { const o = []; for (let i = 0; i < n; i++) if (own(i, set)) o.push(i); return o; };
const feet = [pick([16]), pick([24])], hands = [pick([12]), pick([20])], tail = pick([6, 7, 8]), low = l => Math.min(...[l].flat().reduce((a, i) => (R.position[i * 4 + 1] < a[0] ? [R.position[i * 4 + 1]] : a), [9]));
const other = process.argv[3]; if (other) { const o = fs.readFileSync(new URL('../' + other, import.meta.url)); m.setBase(m.readBase(o.buffer.slice(o.byteOffset, o.byteOffset + o.length))); } // node tests/poses.mjs 12 bodybuilder.bin
let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, builds = [{}]; for (let k = 0; k < (+process.argv[2] || 12); k++) builds.push(Object.fromEntries(PARAMS.filter(p => p.tab === 'body').map(p => [p.id, rnd() < .5 ? p.min : p.max])));
let bad = 0; const cm = v => (v * 100).toFixed(0).padStart(4);
for (const name in POSES) {
  const got = builds.map(B => {
    m.set({ ...DEFAULTS, ...B }).setPose(name); m.update(); const P = R.position, N = R.normal; let nan = 0, fold = 0; for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i]) || !Number.isFinite(N[i])) nan++;
    for (let t = 0; t < skin; t += 3) { const [a, b, c] = [F[t] * 4, F[t + 1] * 4, F[t + 2] * 4], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...x) || 1; if ([a, b, c].reduce((q, i) => q + (x[0] * N[i] + x[1] * N[i + 1] + x[2] * N[i + 2]) / l, 0) / 3 < .15) fold++; }
    return { nan, fold, feet: feet.map(low), hands: hands.map(low), tail: low(tail) };
  }), col = f => { const v = got.map(f); return `${cm(Math.min(...v))}..${cm(Math.max(...v))}`; };
  const down = !!POSES[name].rest, ground = POSES[name].air || got.every(g => g.feet.every(v => Math.abs(v) < (down ? .09 : .06))), planted = !(name === 'fours' || Object.values(POSES[name].arms ?? {}).length && POSES[name].arms.ground) || got.every(g => g.hands.every(v => Math.abs(v) < .02)), ok = ground && planted && got.every(g => !g.nan && g.tail > (down ? -.07 : -.02) && Math.min(...g.hands) > -.12); if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(8), 'lowest point in cm: feet', col(g => Math.min(...g.feet)), col(g => Math.max(...g.feet)), ' hands', col(g => Math.min(...g.hands)), col(g => Math.max(...g.hands)), ' tail', col(g => g.tail), ' folded', got[0].fold, 'max', Math.max(...got.map(g => g.fold)));
}
{ const listed = Object.values(POSE_GROUPS).flat().sort().join(), all = Object.keys(POSES).sort().join(); if (listed !== all) { bad++; console.log('FAIL the groups do not list every pose once'); } }
process.exitCode = bad ? 1 : 0;
