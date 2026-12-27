// How a single hair scatters light around its axis, tabulated from Marschner et al. 2003,
// "Light Scattering from Human Hair Fibers", sections 4 and 5.2. The shader looks this up per light.
//
// Light that enters a hair and leaves on the far side is the TT path; light that bounces once off the inside
// of the far wall and comes back is TRT, which makes the second, coloured highlight and its glints.
// The surface reflection (R) has a closed form and stays in the shader.
//
// Columns: angle around the hair between light and viewer, 0 to 180 degrees.
// Rows: effective refraction index, LOW to HIGH. It rises as light runs more along the hair (Bravais index), and
//       the shader shifts it for hairs that are not round.
// Values: TT strength, TRT strength, and the mean path length through the hair of each, in hair radii.
export const TABLE = { width: 64, height: 32, low: 1.15, high: 3.15 };
const ETA = 1.55;

// Fresnel reflection for the s and p polarisations, which see different effective indices in a tilted hair
function fresnel(n1, n2, sin) {
  const cos = Math.sqrt(Math.max(0, 1 - sin * sin)), t = 1 - (sin / n1) ** 2;
  if (t <= 0) return 1;
  const s = (cos - n1 * Math.sqrt(t)) / (cos + n1 * Math.sqrt(t)), u = 1 - (sin / n2) ** 2;
  if (u <= 0) return 1;
  const p = (n2 * cos - Math.sqrt(u)) / (n2 * cos + Math.sqrt(u));
  return Math.min(1, (s * s + p * p) / 2);
}

// blur: standard deviation in degrees, the paper's "azimuthal width of caustic" (10 to 25). It spreads the
// infinitely bright folds of a perfect cylinder, as surface roughness does, without adding or losing light.
export function scatterTable({ blur = 11, steps = 1500 } = {}) {
  const { width: W, height: H, low, high } = TABLE, out = new Float32Array(W * H * 4), FINE = 720, w = blur / 180 * FINE;
  const span = Math.ceil(w * 3), kernel = Array.from({ length: 2 * span + 1 }, (_, i) => Math.exp(-.5 * ((i - span) / w) ** 2)), total = kernel.reduce((a, b) => a + b);
  for (let y = 0; y < H; y++) {
    const n1 = low + (high - low) * y / (H - 1);
    // the tilt that gives this index for ordinary hair, and from it the index of the other polarisation
    const sin2 = Math.max(0, (n1 * n1 - ETA * ETA) / (n1 * n1 - 1)), n2 = n1 > ETA ? ETA * ETA / n1 : n1;
    const lengthen = 1 / Math.sqrt(1 - sin2 / (ETA * ETA));
    const bins = [new Float64Array(FINE), new Float64Array(FINE), new Float64Array(FINE), new Float64Array(FINE)];
    for (let i = 0; i < steps; i++) {
      const h = (i + .5) / steps, gi = Math.asin(h), gt = Math.asin(h / n1), F = fresnel(n1, n2, h); // both halves mirror each other
      const path = 2 * (1 + Math.cos(2 * gt)) * lengthen;
      for (const p of [1, 2]) {
        let phi = Math.abs(2 * p * gt - 2 * gi + p * Math.PI) % (2 * Math.PI); if (phi > Math.PI) phi = 2 * Math.PI - phi;
        const b = Math.min(FINE - 1, Math.floor(phi / Math.PI * FINE)), a = (1 - F) ** 2 * F ** (p - 1);
        bins[p - 1][b] += a; bins[p + 1][b] += a * p * path;
      }
    }
    // half of the light on the hair's width lands on h in 0..1 and is shared between +phi and -phi
    const scale = .5 / steps * FINE / Math.PI;
    for (let x = 0; x < W; x++) {
      const c = Math.round(x / (W - 1) * (FINE - 1)), v = [0, 0, 0, 0];
      for (let k = -span; k <= span; k++) { let b = c + k; if (b < 0) b = -b - 1; if (b >= FINE) b = 2 * FINE - 1 - b; for (let j = 0; j < 4; j++) v[j] += bins[j][b] * kernel[k + span] / total; }
      out.set([v[0] * scale, v[1] * scale, v[0] > 1e-9 ? v[2] / v[0] : 4, v[1] > 1e-9 ? v[3] / v[1] : 8], (y * W + x) * 4);
    }
  }
  return out;
}

// 32-bit floats to the 16-bit floats that every WebGPU device can filter. Input is zero or positive.
export function toHalf(a) {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  return Uint16Array.from(a, v => { f[0] = v; const e = (u[0] >>> 23) - 112; return e <= 0 ? 0 : e >= 31 ? 0x7bff : e << 10 | u[0] >>> 13 & 1023; });
}
