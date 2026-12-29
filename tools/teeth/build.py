# Sculpts the teeth and puts them in werewolf.bin and every other base model. Run in this folder: python build.py   (needs numpy)
#
# All 42 teeth of a wolf: 3 incisors, 1 canine, 4 premolars and 2 molars on each side above, one molar more below. The outlines below were
# judged by eye from photos of snarling and yawning wolves and dogs in the Open Images set. Sizes start from measurements of wolves: the canines at
# the gum from https://pmc.ncbi.nlm.nih.gov/articles/PMC7341320, the carnassials from the table in https://en.wikipedia.org/wiki/Beringian_wolf.
# The other sizes are estimates. Lengths are millimetres of a real wolf.
#
# Running it again replaces the teeth that are there, so edit a number and run it once more. No other vertex is touched.
import json, struct, sys, os
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
HEAD_O, HEAD_S, HP = np.array([0, 2.155, .30]), 1.28, .20 # as in werewolf-model.js
HC, HN = np.cos(HP), np.sin(HP)
HEAD, JAW = 4, 5
def to_head(p): a = (p - HEAD_O) / HEAD_S; return np.stack([a[:, 0], a[:, 1] * HC + a[:, 2] * HN, -a[:, 1] * HN + a[:, 2] * HC], 1)
def from_head(q): return np.stack([q[:, 0], q[:, 1] * HC - q[:, 2] * HN, q[:, 1] * HN + q[:, 2] * HC], 1) * HEAD_S + HEAD_O

# ---- outlines. (along the jaw, height): forward is +, from the back edge to the front edge
CHEEK = { # outline, width out, width in, how the sides fall away (lower = fuller), lean of the ridge outward
  'P1': ([(-4, 0), (-3.4, 1.6), (-1.6, 3.0), (.5, 5.2), (1.6, 4.3), (3.2, 1.8), (4, 0)], 2.4, 2.4, .60, 0),
  'P2': ([(-7, 0), (-6.5, 2.1), (-5.2, 3.2), (-3.8, 3.3), (-1.4, 5.7), (.7, 8.8), (1.7, 8.0), (3.7, 4.4), (6.1, 1.8), (7, 0)], 2.7, 2.7, .62, 0),
  'P3': ([(-8, 0), (-7.5, 2.4), (-6.3, 3.9), (-5.0, 3.7), (-3.9, 4.7), (-1.6, 6.9), (.8, 10.2), (1.9, 9.3), (4.2, 5.0), (7.0, 2.0), (8, 0)], 3.2, 3.2, .62, 0),
  'P4': ([(-12.5, 0), (-12.3, 3.6), (-11.0, 6.6), (-8.4, 8.0), (-6.0, 8.1), (-3.9, 6.3), (-1.8, 9.8), (1.2, 14.2), (2.6, 13.4), (5.4, 8.6), (8.6, 4.8), (11.4, 2.8), (12.5, 0)], 4.8, 5.0, .62, .5),
  'M1': ([(-8, 0), (-7.6, 3.4), (-5.4, 6.0), (-3.6, 6.2), (-.6, 4.2), (2.4, 7.4), (4.0, 7.6), (6.6, 4.0), (8, 0)], 4.6, 9.0, .42, 3.0),
  'M2': ([(-4.6, 0), (-4.2, 1.8), (-2.4, 3.2), (-.4, 2.4), (1.6, 4.0), (3.6, 2.4), (4.6, 0)], 3.0, 7.0, .42, 2.0),
  'p1': ([(-2.6, 0), (-2.1, 1.8), (.2, 4.2), (1.3, 3.4), (2.6, 0)], 2.0, 2.0, .55, 0),
  'p2': ([(-6, 0), (-5.6, 2.0), (-4.2, 3.1), (-2.8, 3.8), (.5, 7.8), (1.5, 7.2), (3.6, 3.8), (5.4, 1.6), (6, 0)], 2.6, 2.6, .60, 0),
  'p3': ([(-6.8, 0), (-6.4, 2.3), (-5.2, 3.6), (-4.0, 3.9), (-2.3, 5.4), (.5, 8.6), (1.6, 7.9), (3.9, 4.0), (6.1, 1.7), (6.8, 0)], 2.9, 2.9, .60, 0),
  'p4': ([(-8, 0), (-7.6, 2.8), (-6.6, 4.3), (-5.3, 4.2), (-4.2, 6.0), (-3.2, 5.8), (-1.2, 8.0), (.8, 10.8), (2.0, 10.0), (4.4, 5.4), (7.1, 2.4), (8, 0)], 3.5, 3.5, .60, 0),
  'm1': ([(-14, 0), (-13.7, 3.2), (-12.3, 5.4), (-10.6, 5.2), (-8.6, 6.4), (-6.6, 5.8), (-4.0, 11.0), (-1.2, 15.4), (.4, 14.6), (3.6, 8.4), (6.0, 11.0), (8.2, 11.6), (11.0, 7.6), (13.2, 3.4), (14, 0)], 5.0, 5.0, .55, .8),
  'm2': ([(-5.6, 0), (-5.2, 2.6), (-3.6, 3.8), (-1.2, 3.2), (1.6, 5.2), (3.0, 5.0), (4.9, 2.4), (5.6, 0)], 3.6, 3.6, .48, .5),
  'm3': ([(-2.6, 0), (-2.2, 1.8), (-.4, 2.8), (1.4, 2.4), (2.6, 0)], 2.2, 2.2, .48, 0),
}
# incisors: three lobes, the middle one the longest. (share of half the width, share of the height)
LOBES = [(-1, 0), (-1.03, .40), (-.90, .62), (-.70, .66), (-.50, .74), (-.26, .95), (0, 1), (.28, .95), (.50, .78), (.70, .72), (.90, .66), (1.03, .42), (1, 0)]
LOW_LOBES = [(-1, 0), (-1.03, .50), (-.92, .74), (-.66, .78), (-.46, .82), (-.16, .98), (.20, 1), (.60, .98), (.88, .84), (1.03, .50), (1, 0)]
INCISOR = {'I1': (6.8, 11.5, 7.6, LOBES), 'I2': (7.6, 13.0, 8.2, LOBES), 'i1': (5.4, 9.4, 6.6, LOW_LOBES), 'i2': (6.4, 10.6, 7.2, LOW_LOBES), 'i3': (7.4, 11.6, 7.8, LOW_LOBES)}
# canines, and the corner incisor that looks like one: height, length and width at the gum, how far it leans forward, how far the tip then curves back, how far it splays out.
# The werewolf's canines are larger than life (a wolf's are about 14 long and 9 wide at the gum, and by estimate 26 high), and the lower pair is a tusk that rides outside the lip.
FANG = {'I3': (18, 9.8, 8.8, 1, 5.4, 1.5), 'C': (35, 17, 12, 2, 10.5, 5.0), 'c': (48, 17.5, 13, 15, 9, 37.0)}

# ---- where they stand on the sculpted head: distance along the snout, how far out from the inner wall of the lip ridge (metres), direction of
# the front edge (degrees from straight ahead toward the middle; None = along the row), tilt of the crown outward, share of real size along the row
UPPER = {'I1': (.2055, .0036, 86, .10), 'I2': (.2035, .0112, 70, .14), 'I3': (.1970, .0190, 42, .16), 'C': (.1810, None, 14, 0), 'P1': (.1620, None, None, .05), 'P2': (.1490, None, None, .05),
  'P3': (.1340, None, None, .05), 'P4': (.1140, None, None, .06), 'M1': (.0960, None, None, .08), 'M2': (.0845, None, None, .08)}
LOWER = {'i1': (.1990, .0028, 86, .16), 'i2': (.1980, .0086, 72, .18), 'i3': (.1965, .0150, 50, .20), 'c': (.1895, None, 12, 0), 'p1': (.1730, None, None, .04), 'p2': (.1625, None, None, .04),
  'p3': (.1490, None, None, .04), 'p4': (.1340, None, None, .04), 'm1': (.1140, None, None, .06), 'm2': (.0955, None, None, .04), 'm3': (.0880, None, None, .04)}
OUT = {'C': .0085, 'c': .0225} # further out on the ridge than the cheek teeth
CHEEK_OUT, LENGTH, BIG = .0040, .86, 1.18 # BIG: height and width of the cheek teeth against a wolf's, to go with the larger canines

def outline(pts, n):
    """n points along a smooth curve through pts, closer together where it turns."""
    p = np.array(pts, float); q = np.vstack([p[0] * 2 - p[1], p, p[-1] * 2 - p[-2]]); o = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1], q[i], q[i + 1], q[i + 2]
        for t in np.arange(0, 1, 1 / 24): o.append((2 * t ** 3 - 3 * t * t + 1) * b + (t ** 3 - 2 * t * t + t) * .4 * (c - a) + (3 * t * t - 2 * t ** 3) * c + (t ** 3 - t * t) * .4 * (d - b))
    o = np.array(o + [p[-1]]); o[:, 1] = np.maximum(o[:, 1], 0); d = np.diff(o, axis=0); l = np.linalg.norm(d, axis=1) + 1e-9; an = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
    w = l / l.sum() + .5 * np.r_[0, np.abs(np.diff(an))] / np.abs(np.diff(an)).sum(); s = np.r_[0, np.cumsum(w)]; s /= s[-1]
    return np.stack([np.interp(np.linspace(0, 1, n), s, o[:, k]) for k in (0, 1)], 1)

def blade(pts, wo, wi, fall, lean, n, k):
    """A crown drawn as its outline from the side, thickened to wo outside and wi inside. Returns points (along, out, height), faces, gum loop."""
    c = outline(pts, n); L = np.abs(c[:, 0]).max(); W = np.clip(1 - np.abs(c[:, 0] / L) ** 2.8, 0, 1) ** .5
    V, idx = [], np.zeros((n, 2 * k + 1), int)
    for i, (u, H) in enumerate(c):
        end = i in (0, n - 1)
        for j in range(2 * k + 1):
            if end and j != 0: idx[i, j] = idx[i, 0]; continue
            r = (j - k) / k; q = 1 - abs(r) ** 1.5; w = wo if r > 0 else wi # q: height up the side
            v = np.sign(r) * w * W[i] * (1 - q) ** fall * (1 + .10 * np.sin(np.pi * min(1, q * 2.2))) + lean * q * W[i]
            idx[i, j] = len(V); V.append((u * (1 + .05 * np.sin(np.pi * min(1, q * H / 5))), 0 if end else v, 0 if end else q * H))
    F = [t for i in range(n - 1) for j in range(2 * k) for t in ((idx[i, j], idx[i + 1, j], idx[i + 1, j + 1]), (idx[i, j], idx[i + 1, j + 1], idx[i, j + 1]))]
    loop = [idx[i, 2 * k] for i in range(n)] + [idx[i, 0] for i in range(n - 2, 0, -1)]
    return np.array(V), [t for t in F if len(set(t)) == 3], loop

def fang(H, md, bl, lean, back, splay, rings=15, seg=20):
    """A canine: thick at the gum, curving back, with a rounded tip, a cutting edge behind and a fainter one at the inner front.
    Its root carries on straight down the lean of the crown, so a tusk that splays out meets the skin without a kink."""
    t = np.r_[-.30, -.20, -.10, np.linspace(0, 1, rings) ** .82]; rings = len(t); V, F = [], []
    mid = lambda s: np.array([lean * s - back * max(0, s) ** 2.2, splay * s * (1.38 - .38 * max(0, s)), H * s])
    for i, s in enumerate(t[:-1]):
        d = mid(min(1, s + .01)) - mid(s - .01); d /= np.linalg.norm(d); a = np.array([1, 0, 0]) - d * d[0]; a /= np.linalg.norm(a); b = np.cross(d, a); b *= np.sign(b[1])
        g = (1 - max(0, s) ** 1.45) ** .80 * (1 + .05 * np.sin(np.pi * np.clip(s / .3, 0, 1))) * (1 - 2 * min(0, s) ** 2)
        for j in range(seg):
            f = 2 * np.pi * j / seg; near = lambda c, w: np.exp(-((f - c + np.pi) % (2 * np.pi) - np.pi) ** 2 / w ** 2); on = np.clip(s * 5, 0, 1)
            r = 1 + on * (.085 * near(np.pi, .24) + .06 * near(-.75, .22) - .030 * near(np.pi - .62, .24) - .030 * near(-1.35, .24)); flat = 1 + .14 * min(0, np.sin(f))
            V.append(mid(s) + a * np.cos(f) * r * g * md / 2 + b * np.sin(f) * r * g * bl / 2 * flat)
    n = rings - 1; tip = len(V); V.append(mid(1))
    for i in range(n - 1):
        for j in range(seg): A, B = i * seg + j, i * seg + (j + 1) % seg; F += [(A, B, B + seg), (A, B + seg, A + seg)]
    F += [((n - 1) * seg + j, (n - 1) * seg + (j + 1) % seg, tip) for j in range(seg)]
    return np.array(V), F, list(range(3 * seg, 4 * seg))

def tooth(name):
    """Crown and a root or skirt that goes down into the gum. Returns points in mm, faces, height share of each point, and how far it reaches out and in at the gum."""
    if name in FANG: V, F, loop = fang(*FANG[name]); H = FANG[name][0]
    elif name in INCISOR: w, H, thick, lobes = INCISOR[name]; V, F, loop = blade([(x * w / 2, y * H) for x, y in lobes], thick / 2, thick / 2, .62, 0, 13, 3); V[:, 1] -= .10 * V[:, 2]
    else: V, F, loop = blade(*CHEEK[name], *((25, 4) if name in ('P4', 'm1') else (17, 4) if name in ('M1', 'M2', 'P3', 'p4') else (13, 3))); V *= [LENGTH, BIG, BIG]; H = V[:, 2].max()
    n, m = len(V), len(loop); P = V[loop]; F = list(F); V = list(V); tall = [v[2] / H for v in V]
    c = P.mean(0); nx = np.roll(P, -1, 0) - np.roll(P, 1, 0); o = np.stack([nx[:, 1], -nx[:, 0]], 1); o /= np.linalg.norm(o, axis=1)[:, None] + 1e-9; o *= np.sign((o * (P - c)[:, :2]).sum(1).sum())
    def strip(rings, first=None):
        prev = first
        for e, y in rings:
            cur = [len(V) + j for j in range(m)]
            for j in range(m): V.append(np.array([P[j, 0] + o[j, 0] * e, P[j, 1] + o[j, 1] * e, y])); tall.append(0)
            if prev: F.extend(t for j in range(m) for t in ((prev[j], cur[j], cur[(j + 1) % m]), (prev[j], cur[(j + 1) % m], prev[(j + 1) % m])))
            prev = cur
    if name not in FANG: strip([(-.2, -4), (-1.2, -8)], loop)
    return np.array(V), np.array(F), np.array(tall), (P[:, 1].max(), -P[:, 1].min())

def orient(V, F):
    """Turn the faces outward."""
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    return F[:, ::-1] if (np.cross(b - a, c - a) * (a - V.mean(0))).sum() < 0 else F

# the gum: a low ridge along each row, from the last molar round the front to the other side. (share of the half width, height in mm, how pink)
RIDGE = [(1.08, -10, 0), (1.12, -3.4, 0), (1.02, -.9, .4), (.78, .7, 1), (.35, 1.2, 1), (-.35, 1.2, 1), (-.78, .7, 1), (-1.02, -.9, .4), (-1.12, -3.4, 0), (-1.08, -14, 0)]
def gum(row, at, scale, low):
    names = list(row); s = 1 if low else -1; half = np.array([at[k] for k in names]); wide = np.array([TEETH[k][3] for k in names]); wide = np.minimum(wide * .001 * scale, .0062) + .0012
    for f, by in (('C', .0015), ('c', .0130)): # the ridge passes the canine on the inside rather than turning out to it
        if f in names: i = names.index(f); half[i, 0] -= by * scale; wide[i] = np.minimum(wide[i], .0062)
    ends = half[-1] + (half[-1] - half[-2]) * .8; half = np.vstack([half, ends]); wide = np.vstack([wide, wide[-1]])
    p = np.vstack([half[::-1], half * [-1, 1, 1]]); w = np.vstack([wide[::-1], wide]); u = np.arange(len(p)); t = np.linspace(0, len(p) - 1, (len(p) - 1) * 4 + 1); i = np.minimum(t.astype(int), len(p) - 2); f = t - i
    q = np.vstack([p[:1] * 2 - p[1:2], p, p[-1:] * 2 - p[-2:-1]]); a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]; f = f[:, None]; m1, m2 = .4 * (c - a), .4 * (d - b)
    c_ = (2 * f ** 3 - 3 * f * f + 1) * b + (f ** 3 - 2 * f * f + f) * m1 + (3 * f * f - 2 * f ** 3) * c + (f ** 3 - f * f) * m2; ws = np.stack([np.interp(t, u, w[:, k]) for k in (0, 1)], 1); rise = np.sin(np.pi * f[:, 0]) ** 2 * .8 # a little higher between two teeth
    g = np.gradient(c_, axis=0)
    for _ in range(3): g[1:-1] = (g[:-2] + 2 * g[1:-1] + g[2:]) / 4
    o = np.stack([-g[:, 2], g[:, 0] * 0, g[:, 0]], 1); o /= np.linalg.norm(o, axis=1)[:, None]; mid = np.array([0, 0, half[:, 2].min()]); o *= np.sign((o * (c_ - mid)).sum()); V, col = [], []
    fade = np.clip(np.minimum(np.arange(len(t)), np.arange(len(t))[::-1]) / 3, 0, 1)
    for k in range(len(t)):
        for r, y, pink in RIDGE: V.append(c_[k] + o[k] * r * ws[k, 0 if r > 0 else 1] + np.array([0, s * .001 * scale * (y + rise[k] * pink - 4 * (1 - fade[k])), 0])); col.append(pink * fade[k])
    n = len(RIDGE); F = np.array([t_ for k in range(len(t) - 1) for j in range(n - 1) for t_ in ((k * n + j, (k + 1) * n + j, (k + 1) * n + j + 1), (k * n + j, (k + 1) * n + j + 1, k * n + j + 1))]); V = np.array(V)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; top = np.cross(b - a, c - a)[:, 1].sum() * s
    return V, F if top > 0 else F[:, ::-1], np.array(col)

# ---- files
def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[:4])[0]; return json.loads(b[4:4 + n]), b[4 + n:]
def write(path, h, blob):
    j = json.dumps(h).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<I', len(j)) + j + blob)

class Skin:
    """The lip ridges of one base model, as height over (across, along) in head space."""
    def __init__(self, q, F, jaw):
        self.q, self.F, self.jaw, self.cuts = q, F[(np.abs(q[F]).max(1)[:, 0] < .09) & (q[F].min(1)[:, 2] > .05) & (q[F].max(1)[:, 1] < .01)], jaw, {}
    def cut(self, z, low):
        key = (round(z, 6), low)
        if key not in self.cuts: self.cuts[key] = self._cut(z, low)
        return self.cuts[key]
    def _cut(self, z, low):
        T = self.F[(self.jaw[self.F].mean(1) >= .5) == low]; p = self.q[T]; d = p[:, :, 2] - z; m = (d.min(1) < 0) & (d.max(1) >= 0); S = []
        for t, e in zip(p[m], d[m]):
            s = [t[i] + (t[(i + 1) % 3] - t[i]) * e[i] / (e[i] - e[(i + 1) % 3]) for i in range(3) if (e[i] < 0) != (e[(i + 1) % 3] < 0)]
            if len(s) == 2: S.append(s)
        return np.array(S)
    def height(self, x, z, low):
        o = []
        for s in (1, -1):
            for a, b in self.cut(z, low):
                if (a[0] - s * x) * (b[0] - s * x) < 0:
                    y = a[1] + (s * x - a[0]) / (b[0] - a[0]) * (b[1] - a[1])
                    if (-.115 < y < -.045) if low else (-.085 < y < -.012): o.append((s, y))
        r = [(max if low else min)([y for t, y in o if t == s], default=np.nan) for s in (1, -1)]; return np.nanmean(r) if not np.all(np.isnan(r)) else np.nan
    def wall(self, z, low):
        """How far out the inner wall of the ridge is, halfway up."""
        xs = np.arange(.004, .046, .002); y = np.array([self.height(x, z, low) for x in xs]) * (1 if low else -1); ok = ~np.isnan(y)
        if ok.sum() < 4: return np.nan
        k = np.nanargmax(y); top, floor = y[k], np.nanmin(y[:k + 1]); lim = floor + .6 * (top - floor); i = int(np.argmax(y >= lim)); return xs[i]

def place(skin, fit, scale):
    """Stand every tooth on this head. Returns {name: (V in head space, tag)}."""
    out = {}
    for low, row in ((False, UPPER), (True, LOWER)):
        a, b = fit[low]; zs = np.array([a * v[0] + b for k, v in row.items() if k[0] in 'PMpmCc']); zz = np.linspace(zs.min(), zs.max(), 14)
        w = np.array([skin.wall(z, low) for z in zz]); ok = ~np.isnan(w); f = np.poly1d(np.polyfit(zz[ok], w[ok], 2)); df = f.deriv()
        names = list(row); hs, at = [], {}
        for k in names:
            z = a * row[k][0] + b; x = row[k][1]; x = x * scale if x is not None else f(z) + (OUT.get(k, CHEEK_OUT)) * scale
            y = [skin.height(x + i * .002, z + j * .002, low) for i in (-1, 0, 1) for j in (-1, 0, 1)]; y = np.array(y) * (1 if low else -1); hs.append((x, (np.nanmedian(y) * .4 + np.nanmax(y) * .6) * (1 if low else -1) if not np.all(np.isnan(y)) else np.nan, z))
        hs = np.array(hs); bad = np.isnan(hs[:, 1]); hs[bad, 1] = np.interp(hs[bad, 2][::-1], hs[~bad, 2][::-1], hs[~bad, 1][::-1])[::-1] if bad.any() else hs[bad, 1]
        for k, (x, y, z) in zip(names, hs):
            V = TEETH[k][0]; ang = row[k][2]; s = -1 if low else 1; tilt = row[k][3]
            if ang is None: t = np.array([df(z), 0, 1.]) # the row widens toward the back
            else: t = np.array([-np.sin(np.radians(ang)), 0, np.cos(np.radians(ang))])
            t /= np.linalg.norm(t); o = np.array([t[2], 0, -t[0]]); up = np.array([0, -s, 0.]); up = up + o * tilt; up /= np.linalg.norm(up)
            at[k] = np.array([x, y, z]); c = at[k] - [0, .005 * scale if k == 'c' else 0, 0] # the tusk stands on the outer slope, so it goes in deeper
            q = V * .001 * scale; out[k] = (c + q[:, :1] * t + q[:, 1:2] * o + q[:, 2:] * up, c)
        out['lower gum' if low else 'upper gum'] = gum(row, at, scale, low)
    return out

if __name__ == '__main__':
    path = os.path.join(ROOT, 'werewolf.bin'); h, blob = read(path); A = {}
    for k, a in h['arrays'].items(): A[k] = np.frombuffer(blob, a['type'], a['length'], a['offset']).copy()
    n = h['vertexCount']; wide = {k: len(v) // n for k, v in A.items() if k != 'index'}
    for k, w in wide.items(): A[k] = A[k].reshape(n, w) if w > 1 else A[k]
    grp = np.array(h['partGroups']); old = (grp[A['part']] == 4) | np.isin(A['part'], h.get('gums', [])); keep = ~old; new_id = np.cumsum(keep) - 1; m = int(keep.sum())
    F = {g['name']: A['index'][g['start']:g['start'] + g['count']].reshape(-1, 3).astype(int) for g in h['groups']}
    jaw = ((A['bones'] == JAW) * A['weights'].astype(float)).sum(1) / 255; TEETH = {}
    for k in list(UPPER) + list(LOWER):
        V, T, tall, side = tooth(k); TEETH[k] = (V, orient(V, T), tall, side)
    shapes = {'werewolf.bin': None}
    for f in sorted(os.listdir(ROOT)):
        if f.endswith('.bin') and f != 'werewolf.bin':
            try: H, B = read(os.path.join(ROOT, f))
            except Exception: continue
            if H.get('format') == 'werewolf-shape': shapes[f] = (H, B)
    canon = A['rest'].astype(float); near = keep & (A['part'] == 0); qc = to_head(canon); mouth = near & (np.abs(qc[:, 0]) < .05) & (qc[:, 2] > .08) & (qc[:, 2] < .21) & (qc[:, 1] < -.02) & (qc[:, 1] > -.115)
    done = {}
    for f, s in shapes.items():
        if s is None: rest = canon
        else: H, B = s; lo, hi = np.array(H['lo']), np.array(H['hi']); assert H['vertexCount'] == n, f; rest = lo + np.frombuffer(B, '<u2', n * 3).reshape(n, 3) / 65535 * (hi - lo)
        q = to_head(rest); fit = {}
        for low in (False, True): k = mouth & ((jaw >= .5) == low); fit[low] = np.polyfit(qc[k, 2], q[k, 2], 1) # how this head stretches the row
        done[f] = (rest, place(Skin(q, F['skin'], jaw), fit, float(np.clip(np.mean([fit[False][0], fit[True][0]]), .8, 1.2)))); print(f, {('lower' if k else 'upper'): v.round(3).tolist() for k, v in fit.items()})
    # the new vertices, after all others
    names = list(UPPER) + list(LOWER); parts = [(k, sd) for k in names for sd in (1, -1)]; rest_ids = np.array([i for i in range(len(grp)) if grp[i] != 4 and i not in h.get('gums', [])])
    renum = np.zeros(len(grp), int); renum[rest_ids] = np.arange(len(rest_ids)); base = len(rest_ids); tags = [h['partTags'][i] for i in rest_ids]; groups = [int(grp[i]) for i in rest_ids]
    ex = {k: [] for k in A}; idx = []; at = m; fangs = {'upper': [], 'lower': []}; W0 = np.unique(A['weld'][keep]); wn = np.zeros(int(A['weld'].max()) + 1, int); wn[W0] = np.arange(len(W0)); welds = len(W0); pos = {f: [] for f in done}
    def add(c, bone, part, up, pink, ao, w0): # what every new vertex carries besides its place
        reg = np.zeros((c, 16), 'u1'); reg[:, 0] = reg[:, 11] = 255; reg[:, 13] = np.round(pink * 255); reg[:, 15] = np.round(np.clip(up, 0, 1) * 255); bones, wt = np.zeros((c, 6), 'u1'), np.zeros((c, 6), 'u1'); bones[:, 0] = bone; wt[:, 0] = 255
        for key, v in (('uv', np.zeros((c, 2), '<u2')), ('bones', bones), ('weights', wt), ('regions', reg), ('groom', np.tile(np.array([0, 0, 32767], '<i2'), (c, 1))), ('furLength', np.zeros(c, 'u1')),
                       ('ao', np.round(255 * ao).astype('u1')), ('part', np.full(c, part, 'u1')), ('weld', (np.arange(c) + w0).astype('<u4'))): ex[key].append(v)
    for i, (k, sd) in enumerate(parts):
        V, T, tall, _ = TEETH[k]; c = len(V)
        for f, (_, pl) in done.items():
            pos[f].append(from_head(pl[k][0] * [sd, 1, 1]))
            if f == 'werewolf.bin': tags.append([round(float(v), 5) for v in from_head((pl[k][1] * [sd, 1, 1])[None])[0]])
        groups.append(4)
        p = pos['werewolf.bin'][-1]; idx.append(orient(p, T) + at)
        add(c, JAW if k in LOWER else HEAD, base + i, tall, np.zeros(c), .50 + .42 * np.sqrt(np.clip(tall, 0, 1)), welds); at += c
        welds += c
        if k in 'Cc': fangs['lower' if k == 'c' else 'upper'].append(base + i)
    gums = []
    for k in ('upper gum', 'lower gum'):
        V, T, pink = done['werewolf.bin'][1][k]; c = len(V); [pos[f].append(from_head(pl[k][0])) for f, (_, pl) in done.items()]; q = pos['werewolf.bin'][-1]; F['mouth'] = np.concatenate([F['mouth'], T + at]) if gums else np.concatenate([new_id[F['mouth'][keep[F['mouth']].all(1)]], T + at])
        gums.append(len(groups)); add(c, JAW if k == 'lower gum' else HEAD, len(groups), np.full(c, 1.), pink, .45 + .35 * pink, welds); groups.append(5); tags.append([0, 0, 0]); at += c; welds += c
    A['part'] = renum[A['part']].astype('u1'); A['weld'] = wn[A['weld']].astype('<u4'); out = {k: np.concatenate([A[k][keep], *ex[k]]) for k in A if k not in ('index', 'rest')}
    out['rest'] = np.concatenate([A['rest'][keep], *pos['werewolf.bin']]).astype('<f4'); F = {k: (np.concatenate(idx) if k == 'teeth' else v if k == 'mouth' else new_id[v]) for k, v in F.items()}
    I, start = [], 0; gs = []
    for g in h['groups']: v = F[g['name']]; gs.append(dict(name=g['name'], start=start if len(v) else 0, count=int(v.size))); I.append(v.ravel()); start += int(v.size)
    out['index'] = np.concatenate(I).astype('<u4'); N = len(out['rest']); h.update(vertexCount=N, weldCount=int(welds), indexCount=int(out['index'].size), groups=gs, partTags=tags, partGroups=groups, fangs=fangs, gums=gums)
    off, blobs, arr = 0, [], {}
    for k in h['arrays']: d = out[k].tobytes(); arr[k] = dict(type=h['arrays'][k]['type'], offset=off, length=int(out[k].size)); d += b'\0' * (-len(d) % 4); off += len(d); blobs.append(d)
    h['arrays'] = arr; write(path, h, b''.join(blobs)); print('werewolf.bin', n, '->', N, 'vertices, teeth triangles', len(F['teeth']))
    for f, s in shapes.items():
        if s is None: continue
        H, _ = s; r = np.concatenate([done[f][0][keep], *pos[f]]); lo, hi = np.array(H['lo']), np.array(H['hi']); H['vertexCount'] = N
        write(os.path.join(ROOT, f), H, np.clip(np.round((r - lo) / (hi - lo) * 65535), 0, 65535).astype('<u2').tobytes())
