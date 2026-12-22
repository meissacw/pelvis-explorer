"""Realism sample: left ovary + fallopian tube in two looks (illustration, dissection).

blender -b pipeline/build/30_model.blend --python pipeline/prototypes/realism_sample.py -- <out_dir> [scale]

Ovary shape and tube path come from the project model. Surface detail (follicles, folds, fimbriae,
mesosalpinx, vessels, fat) is procedural: it is a look study, not measured anatomy.
Every part is a UV grid, so textures are computed directly per texel, with no Cycles bake.
Units: mm. Output axes: X = patient right, Y = up, Z = posterior (towards the viewer).
"""
import bpy, sys, os, json, struct, heapq, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
K = float(args[1]) if len(args) > 1 else 1.0  # texture scale, 0.5 for quick previews
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
F = np.float32
log = lambda *a: print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)


# ---------- maths helpers ----------
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def paint(c, col, m):
    return c + (np.array(col, F) - c) * m[..., None]


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
         + iz.astype(np.uint32) * np.uint32(2147483647) + np.uint32(seed * 1274126177 & 0xffffffff))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h = (h ^ (h >> np.uint32(16))) * np.uint32(2246822519)
    return h ^ (h >> np.uint32(13))


def noise(P, f, seed=0):
    """Value noise, quintic fade, about -1..1."""
    q = P * F(f) + F(500.37)
    i = np.floor(q).astype(np.int32); w = (q - i).astype(F)
    w = w * w * w * (w * (w * 6 - 15) + 10)
    r = 0
    for dx in (0, 1):
        wx = w[..., 0] if dx else 1 - w[..., 0]
        for dy in (0, 1):
            wy = w[..., 1] if dy else 1 - w[..., 1]
            for dz in (0, 1):
                wz = w[..., 2] if dz else 1 - w[..., 2]
                r = r + wx * wy * wz * (_hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed) * F(2 / 4294967295))
    return (r - 1).astype(F)


def fbm(P, f, o=4, seed=0):
    s = 0; a = 1; t = 0
    for k in range(o):
        s = s + a * noise(P, f * 2.03 ** k, seed + k * 17); t += a; a *= .5
    return s / t * 1.6


def worley(P, f, seed=0):
    q = P * F(f) + F(500.11)
    i = np.floor(q).astype(np.int32); w = (q - i).astype(F)
    f1 = np.full(P.shape[:-1], 9, F); f2 = f1.copy()
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                h = _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
                jx = (h & np.uint32(1023)).astype(F) / 1023; jy = ((h >> np.uint32(10)) & np.uint32(1023)).astype(F) / 1023
                jz = ((h >> np.uint32(20)) & np.uint32(1023)).astype(F) / 1023
                d = (dx + jx - w[..., 0]) ** 2 + (dy + jy - w[..., 1]) ** 2 + (dz + jz - w[..., 2]) ** 2
                f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return np.sqrt(f1), np.sqrt(f2)


def warp(P, f, a, seed=0):
    return P + a * np.stack([noise(P, f, seed + 91 * k) for k in range(3)], -1)


def blur1(a, s, axis, wrap):
    if s < .3: return a
    n = a.shape[axis]; pad = 0 if wrap else min(n - 1, int(4 * s) + 1)
    a = np.moveaxis(a, axis, 0)
    if pad: a = np.concatenate([2 * a[:1] - a[pad:0:-1], a, 2 * a[-1:] - a[-2:-pad - 2:-1]])
    fr = np.fft.rfftfreq(a.shape[0])
    g = np.exp(-2 * (np.pi * fr * s) ** 2).reshape([-1] + [1] * (a.ndim - 1))
    r = np.fft.irfft(np.fft.rfft(a, axis=0) * g, a.shape[0], axis=0).astype(F)
    return np.moveaxis(r[pad:pad + n] if pad else r, 0, axis)


def blur(a, su, sv, wrapv=True):
    return blur1(blur1(a, su, 0, False), sv, 1, wrapv)


def sample(g, u, v, wrapv):
    """Bilinear. u,v in 0..1; wrapped v uses n columns for one turn, unwrapped uses n-1 intervals."""
    nu, nv = g.shape[:2]
    x = np.clip(u, 0, 1) * (nu - 1); i = np.minimum(x.astype(int), nu - 2); fx = (x - i)
    if wrapv:
        y = (v % 1) * nv; j = np.floor(y).astype(int); fy = y - j; j0 = j % nv; j1 = (j + 1) % nv
    else:
        y = np.clip(v, 0, 1) * (nv - 1); j0 = np.minimum(y.astype(int), nv - 2); fy = y - j0; j1 = j0 + 1
    if g.ndim == 3: fx = fx[..., None]; fy = fy[..., None]
    return ((g[i, j0] * (1 - fy) + g[i, j1] * fy) * (1 - fx) + (g[i + 1, j0] * (1 - fy) + g[i + 1, j1] * fy) * fx).astype(F)


def grid_uv(nu, nv, wrapv):
    u = np.linspace(0, 1, nu); v = np.arange(nv) / nv if wrapv else np.linspace(0, 1, nv)
    return np.meshgrid(u, v, indexing='ij')


def resize(g, nu, nv, wrapv):
    return sample(g, *grid_uv(nu, nv, wrapv), wrapv)


def deriv(P, wrapv):
    du = np.gradient(P, axis=0)
    dv = (np.roll(P, -1, 1) - np.roll(P, 1, 1)) / 2 if wrapv else np.gradient(P, axis=1)
    return du, dv


def normals(P, wrapv, flip):
    du, dv = deriv(P, wrapv)
    n = np.cross(du, dv)
    return norm(-n if flip else n)


# ---------- vessels: shortest-path trees over a noisy cost field ----------
def tree(P, wrapv, roots, targets, seed, wander=2.2, f=.35, n=(200, 140)):
    g = resize(P, *n, wrapv).astype(np.float64); nu, nv = n
    c = np.exp(wander * fbm(g.astype(F), f, 3, seed)).astype(np.float64)
    best = np.full(n, 1e18); prev = {}
    hq = []
    for (u, v) in roots:
        a = (int(u * (nu - 1)), int(v * (nv - 1)) % nv); best[a] = 0; heapq.heappush(hq, (0., a))
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
    G = g.tolist(); C = c.tolist()
    while hq:
        d, a = heapq.heappop(hq)
        if d > best[a]: continue
        pa = G[a[0]][a[1]]; ca = C[a[0]][a[1]]
        for i, j in nb:
            x, y = a[0] + i, a[1] + j
            if not 0 <= x < nu: continue
            if wrapv: y %= nv
            elif not 0 <= y < nv: continue
            pb = G[x][y]
            e = d + (ca + C[x][y]) * ((pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2 + (pa[2] - pb[2]) ** 2) ** .5
            if e < best[x, y]:
                best[x, y] = e; prev[(x, y)] = a; heapq.heappush(hq, (e, (x, y)))
    cnt = {}; paths = []
    for (u, v) in targets:
        a = (int(u * (nu - 1)), int(v * (nv - 1)) % nv); p = [a]
        while a in prev: a = prev[a]; p.append(a)
        for q in p: cnt[q] = cnt.get(q, 0) + 1
        paths.append(p)
    out = []; done = set()
    for p in sorted(paths, key=len, reverse=True):
        k = next((i for i, q in enumerate(p) if q in done), len(p) - 1)
        p = p[:min(len(p), k + 4)]; done.update(p)
        if len(p) < 5: continue
        a = np.array(p, float)
        if wrapv: a[:, 1] = np.unwrap(a[:, 1], period=nv)
        w = np.array([cnt[q] for q in p], float)
        for _ in range(4):
            a[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4; w[1:-1] = (w[:-2] + 2 * w[1:-1] + w[2:]) / 4
        out.append((a[:, 0] / (nu - 1), a[:, 1] / (nv if wrapv else nv - 1), w))
    return out


def stamp(P, wrapv, paths, r0, power=.38, rmax=9):
    """Returns m = max(1 - d/r) (0 outside) and height in mm."""
    nu, nv = P.shape[:2]
    m = np.zeros((nu, nv), F); h = np.zeros((nu, nv), F)
    du, dv = deriv(P, wrapv); eu = np.linalg.norm(du, axis=-1); ev = np.linalg.norm(dv, axis=-1)
    for (u, v, w) in paths:
        n = int(max(np.abs(np.diff(u)).sum() * nu, np.abs(np.diff(v)).sum() * nv) / 1.5) + 2
        t = np.linspace(0, 1, n); s = np.linspace(0, 1, len(u))
        U = np.interp(t, s, u) * (nu - 1); V = np.interp(t, s, v) * (nv if wrapv else nv - 1)
        taper = sstep(0, .35, t) * .75 + .25
        R = np.minimum(r0 * np.interp(t, s, w) ** power * taper, rmax)
        for a, b, r in zip(U, V, R):
            i = min(max(int(round(a)), 0), nu - 1); j = int(round(b)); j = j % nv if wrapv else min(max(j, 0), nv - 1)
            hu = min(int(r / max(eu[i, j], 1e-3)) + 2, 60); hv = min(int(r / max(ev[i, j], 1e-3)) + 2, 60)
            ii = np.arange(max(i - hu, 0), min(i + hu + 1, nu))
            jj = np.arange(j - hv, j + hv + 1); jj = jj % nv if wrapv else jj[(jj >= 0) & (jj < nv)]
            ix = np.ix_(ii, jj)
            d = np.linalg.norm(P[ix] - P[i, j], axis=-1) / r
            m[ix] = np.maximum(m[ix], 1 - d); h[ix] = np.maximum(h[ix], r * np.sqrt(np.clip(1 - d * d, 0, 1)))
    return np.clip(m, 0, 1), h


def rand_targets(rng, n, u=(0.05, .95), v=(0, 1)):
    return list(zip(rng.uniform(*u, n), rng.uniform(*v, n)))


# ---------- source shapes ----------
def src(name, sub=0):
    o = bpy.data.objects[name]
    if sub:
        m = o.modifiers.new('s', 'SUBSURF'); m.levels = sub; m.render_levels = sub
    o.hide_viewport = False; o.hide_set(False)
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh()
    P = np.array([tuple(o.matrix_world @ v.co) for v in me.vertices]) * 1000
    P = np.stack([-P[:, 0], P[:, 2], P[:, 1]], 1)
    return P, [tuple(p.vertices) for p in me.polygons]


OV, OVf = src('ovary_l', 3)
ORIGIN = (OV.min(0) + OV.max(0)) / 2
OV = OV - ORIGIN
TB = np.concatenate([src(f'fallopian_tube_l_{n}')[0] for n in ('isthmus', 'ampulla', 'infundibulum')]) - ORIGIN
INF = src('fallopian_tube_l_infundibulum')[0] - ORIGIN
LIG = src('ovarian_lig_l')[0] - ORIGIN
SUS = src('suspensory_lig_ovary_l')[0] - ORIGIN
FIM = src('fallopian_tube_l_fimbriae')[0] - ORIGIN

# tube centreline: march through the vertex cloud, starting at the uterine end (largest X here)
p = TB[np.argmax(TB[:, 0])].copy(); d = np.array([-1., .15, 0]); line = []
for _ in range(400):
    w = np.linalg.norm(TB - p, axis=1) < 2.6
    if w.sum() < 6: break
    c = TB[w].mean(0)
    if line:
        st = c - line[-1]
        if np.linalg.norm(st) > 1e-6: d = norm(d * .6 + norm(st) * .4)
    line.append(c); p = c + d * .8
    if len(line) > 6 and np.linalg.norm(line[-1] - line[-5]) < .4: break
line = np.array(line)


def resample(L, n):
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, L[:, k]) for k in range(3)], 1), s[-1]


line, TLEN = resample(line, 400)
line = blur1(line.astype(F)[:, None], 6, 0, False)[:, 0].astype(float)
fc = FIM.mean(0)
cut = int(np.argmin(np.linalg.norm(line - INF[np.argmax(np.linalg.norm(INF - fc, axis=1))], axis=1)))
log('tube length', round(TLEN, 1), 'mm; infundibulum starts at', cut, '/400; ovary', np.ptp(OV, axis=0).round(1))
TUBE, _ = resample(line[:cut + 14], 500)


def frames(C):
    T = norm(np.gradient(C, axis=0)); a = np.cross(T[0], [0, 0, 1.]); N = [norm(a)]
    for t in T[1:]:
        n = N[-1] - t * np.dot(N[-1], t); N.append(norm(n))
    N = np.array(N); return T, N, np.cross(T, N)


def interp_rows(A, x):
    s = np.linspace(0, 1, len(A)); return np.stack([np.interp(x, s, A[:, k]) for k in range(A.shape[1])], -1)


def sweep(C, rad, nu, nv, cap0=.0, cap1=.0):
    """Swept tube with flat cut faces in the first cap0 / last cap1 share of u. Returns P, x along, rho."""
    T, N, B = frames(C); u = np.linspace(0, 1, nu); x = np.clip((u - cap0) / (1 - cap0 - cap1), 0, 1)
    rho = np.ones(nu)
    if cap0: rho = np.minimum(rho, np.clip(u / cap0, 0.02, 1))
    if cap1: rho = np.minimum(rho, np.clip((1 - u) / cap1, 0.02, 1))
    ph = np.arange(nv) / nv * 2 * np.pi
    c, n, b = interp_rows(C, x), norm(interp_rows(N, x)), norm(interp_rows(B, x))
    R = rad(x[:, None], ph[None]) * rho[:, None]
    P = c[:, None] + R[..., None] * (np.cos(ph)[None, :, None] * n[:, None] + np.sin(ph)[None, :, None] * b[:, None])
    return P.astype(F), x, rho


S = lambda n: int(n * K)

# ovary: star-shaped radial grid, poles at the two ligament ends
bvh = BVHTree.FromPolygons([Vector(p) for p in OV], OVf)
ax = np.linalg.svd(OV - OV.mean(0), full_matrices=False)[2][0]; ax *= np.sign(ax[1])
e1 = norm(np.cross(ax, [0, 0, 1.])); e2 = np.cross(ax, e1)  # v = .75 faces roughly -e2
oc = OV.mean(0)
nu, nv = 96, 192
R = np.zeros((nu, nv), F); th = np.linspace(.03, np.pi - .03, nu)
dirs = lambda th, ph: (-np.cos(th)[:, None, None] * ax + np.sin(th)[:, None, None]
                       * (np.cos(ph)[None, :, None] * e1 + np.sin(ph)[None, :, None] * e2))
Dl = dirs(th, np.arange(nv) / nv * 2 * np.pi)
for i in range(nu):
    for j in range(nv):
        hit = bvh.ray_cast(Vector(oc), Vector(Dl[i, j]))
        R[i, j] = hit[3] if hit[0] else np.nan
assert not np.isnan(R).any(), 'ovary is not star shaped'
R = blur(R, 1.5, 2.5)
ou, ov = S(1024), S(2048)
Rh = blur(resize(R, ou, ov, True), ou / nu * 1.2, ov / nv * 1.2)
OVB = (oc + dirs(np.linspace(.03, np.pi - .03, ou), np.arange(ov) / ov * 2 * np.pi) * Rh[..., None]).astype(F)
# hilum = anterior border = most negative Z for each u
hil = np.array([OVB[i, np.argmin(OVB[i, :, 2])] for i in np.linspace(.1 * ou, .93 * ou, 60).astype(int)])
hil = blur1(hil.astype(F)[:, None], 4, 0, False)[:, 0].astype(float)
lowpole, toppole = OVB[0].mean(0), OVB[-1].mean(0)
log('ovary grid done')


def cord(cloud, near, length, n=80, sink=1.2):
    a = np.linalg.svd(cloud - cloud.mean(0), full_matrices=False)[2][0]
    if np.dot(cloud.mean(0) - near, a) < 0: a = -a
    inside = near + (oc - near) * .30
    ctrl = near + norm(near - oc) * 2.2
    t = np.linspace(0, 1, n)[:, None]; end = near + a * length + norm(near - oc) * 1.5
    return (1 - t) ** 3 * inside + 3 * t * (1 - t) ** 2 * ctrl + 3 * t ** 2 * (1 - t) * (ctrl + (end - ctrl) * .5) + t ** 3 * end, a


LIGC, SUSC = cord(LIG, lowpole, 15), cord(SUS, toppole, 14)
LIGC, SUSC = (c[0] if isinstance(c, tuple) else c for c in (LIGC, SUSC))
CORDS = {'ovarian_ligament': (LIGC, 2.7, 1.35), 'suspensory_ligament': (SUSC, 2.8, 1.85)}
FIL = 3.0  # fillet width, mm


def cord_radius(x, r0, r1):
    """Starts thin inside the ovary, swells as it leaves, then tapers."""
    return mix(mix(.7, r0 * .92, sstep(0, .34, x)), r1, sstep(.3, .8, x))


def fillet(d):
    return FIL / 4 * np.clip(1 - np.abs(d) / FIL, 0, 1) ** 2


def cord_dist(P, name):
    C_, r0, r1 = CORDS[name]; best = np.full(P.shape[:-1], 1e9, F)
    for x, c in zip(np.linspace(0, 1, 40), interp_rows(C_, np.linspace(0, 1, 40))):
        best = np.minimum(best, np.linalg.norm(P - c.astype(F), axis=-1) - float(cord_radius(x, r0, r1)))
    return best


def ovary_dist(P):
    g = resize(P, 96, 48, True); d = np.zeros((96, 48), F)
    for i in range(96):
        for j in range(48):
            q = Vector(g[i, j].tolist()); co, no, _, dist = bvh.find_nearest(q)
            d[i, j] = dist if (q - co).dot(q - Vector(oc)) > 0 else -dist
    return resize(d, *P.shape[:2], True)


def join_color(P, ill):
    c = np.array([.915, .765, .70] if ill else [.76, .63, .52], F) * (1 + .06 * fbm(P, .9, 3, 209)[..., None])
    return c


# ---------- the two looks ----------
def build(look):
    ill = look == 'illustration'
    rng = np.random.default_rng(7)
    parts = []

    def finish(name, P, h, col, rough, geo, wrapv=True, alpha=None, clear=.5, crough=.2, sheen=0, double=False, flip=False, hsoft=None):
        """P base positions at texture resolution, h height in mm along the normal."""
        N = normals(P, wrapv, flip)
        Q = P + N * h[..., None]
        gu, gv = geo; nu, nv = P.shape[:2]
        su, sv = nu / gu * .5, nv / gv * .5
        G = resize(blur(Q, su, sv, wrapv), gu, gv, wrapv)
        # cavity darkening from the height field
        cav = np.clip((h - blur(h, 9 * K, 9 * K, wrapv)) * (2.2 if not ill else 1.2), -.5, .16)
        parts.append(dict(name=name, G=G, Q=Q, col=np.clip(col * (1 + cav[..., None]), 0, 1), rough=np.clip(rough, .05, 1), wrapv=wrapv,
                          alpha=alpha, clear=clear, crough=crough, sheen=sheen, double=double, flip=flip))
        log(look, name)

    def join(P, h, col, d, reach):
        k = sstep(reach, .4, np.abs(d) + .9 * fbm(P, .5, 3, 219))
        h = h * (1 - .8 * k) + fillet(d); return h, col * (1 - k[..., None]) + join_color(P, ill) * k[..., None]

    # ----- ovary -----
    P = OVB; hd = np.min(np.linalg.norm(P[:, :, None] - hil[None, None, ::6], axis=-1), axis=-1) if K <= .5 else \
        np.minimum.reduce([np.linalg.norm(P - q, axis=-1) for q in hil[::6]])
    h = np.zeros(P.shape[:2], F)
    N0 = normals(P, True, False)
    if np.mean(np.sum(N0 * (P - oc), -1)) < 0: flipO = True; N0 = -N0
    else: flipO = False

    def bump(c, r, hgt, soft=1.0):
        d = np.linalg.norm(P - c, axis=-1) / r
        return hgt * np.clip(1 - d * d, 0, 1) ** (1.5 * soft), d

    front = lambda u, v: P[int(u * (ou - 1)), int((v % 1) * ov)]
    vf = np.argmax(P[ou // 2, :, 2]) / ov  # column facing the viewer
    if ill:
        col = np.broadcast_to(np.array([.925, .79, .725], F), P.shape).copy()
        n1 = fbm(P, .16, 3, 3); col = paint(col, (.90, .68, .63), sstep(-.1, .8, n1) * .55)
        col = paint(col, (.96, .87, .80), sstep(.1, .9, fbm(P, .3, 3, 9)) * .5)
        for (u, v, r) in [(.38, .02, 2.5), (.62, -.10, 2.0), (.55, .13, 1.6), (.27, -.12, 1.5), (.74, .07, 1.7), (.45, -.19, 1.3),
                          (.2, .10, 1.2), (.83, -.08, 1.1), (.5, .45, 2.1), (.35, .3, 1.5), (.7, .62, 1.7)]:
            b, d = bump(front(u, vf + v), r * 1.15, .17 * r ** .8, 1.4); h += b
            m = sstep(1.0, .35, d); col = paint(col, (.955, .845, .80), m * .6)
            col = paint(col, (.83, .57, .55), np.exp(-((d - 1.02) / .2) ** 2) * .20)
        h += .05 * fbm(P, .5, 3, 21) + .012 * fbm(P, 3.2, 3, 5)
        col = paint(col, (.86, .52, .49), sstep(4.2, .5, hd) * .6)
        iv = int(np.argmin(P[ou // 2, :, 2])) / ov
        ves = tree(P, True, [(u, iv) for u in (.25, .4, .55, .7)], rand_targets(rng, 70), 31)
        m, vh = stamp(P, True, ves, .045, .34, .2)
        col = paint(col, (.77, .24, .23), sstep(0, .5, m) * .72); h += vh * .3
        rough = .40 + .05 * fbm(P, 1.2, 2, 8)
        for nm in CORDS: h, col = join(P, h, col, cord_dist(P, nm), 3.4)
        finish('ovary', P, h, col, rough, (150, 260), clear=.45, crough=.28, flip=flipO)
    else:
        W = warp(P, .45, .9, 2)
        rid = np.abs(fbm(W, .34, 3, 11)); groove = sstep(.26, .0, rid)
        rid2 = np.abs(fbm(W, .85, 3, 44)); g2 = blur(sstep(.2, .0, rid2), 4 * K, 6 * K)
        h += -.36 * blur(groove, 6 * K, 9 * K) - .05 * g2 + .16 * fbm(P, .3, 3, 6) + .035 * fbm(P, 1.8, 4, 7) + .010 * fbm(P, 7, 2, 71)
        col = np.broadcast_to(np.array([.80, .715, .615], F), P.shape).copy()
        col = paint(col, (.70, .56, .44), sstep(-.1, .7, fbm(W, .28, 4, 5)) * .7)
        col = paint(col, (.88, .82, .73), sstep(.1, .7, fbm(W, .55, 4, 15)) * .75)
        col = paint(col, (.71, .45, .39), sstep(.05, .75, fbm(P, .22, 4, 25)) * .55)
        col = paint(col, (.55, .33, .26), blur(groove, 6 * K, 9 * K) * .42); col = paint(col, (.62, .43, .34), g2 * .2)
        # corpus luteum
        cl, d = bump(front(.60, vf - .05), 3.6, 1.0, .8); dn = d + .10 * fbm(P, .9, 3, 13)
        h += cl; col = paint(col, (.77, .58, .36), sstep(1.02, .5, dn) * .6); col = paint(col, (.60, .29, .20), sstep(.5, .15, dn) * .6)
        col = paint(col, (.33, .07, .06), sstep(.26, .1, d + .16 * fbm(P, 1.4, 3, 18))); h -= .35 * sstep(.24, .05, d)
        # clear follicles
        for (u, v, r) in [(.33, .05, 2.0), (.42, -.14, 1.35), (.24, -.07, 1.1), (.8, .10, 1.3), (.5, .5, 1.8)]:
            b, d = bump(front(u, vf + v), r, .40 * r); h = mix(h, blur(h, 8 * K, 8 * K), sstep(1, .6, d) * .8) + b
            col = paint(col, (.58, .52, .52), sstep(1., .5, d) * .70); col = paint(col, (.50, .24, .21), np.exp(-((d - 1) / .13) ** 2) * .4)
        # healed scars: puckered pits
        for (u, v, r) in [(.47, .11, 1.0), (.70, .16, .9), (.17, .03, .8), (.38, -.06, .7), (.88, -.02, .8), (.3, .35, 1.), (.66, .4, 1.)]:
            b, d = bump(front(u, vf + v), r, 1.); h -= .32 * r * b; col = paint(col, (.90, .84, .74), sstep(1.2, .2, d) * .55)
            col = paint(col, (.45, .27, .20), sstep(.32, .0, d) * .6)
        iv = int(np.argmin(P[ou // 2, :, 2])) / ov
        ves = tree(P, True, [(u, iv) for u in (.2, .35, .5, .65, .8)], rand_targets(rng, 80), 31, 2.6, .5)
        m, vh = stamp(P, True, ves, .050, .36, .24)
        soft = .45 + .45 * sstep(-.3, .5, fbm(P, .35, 2, 77))
        col = paint(col, (.44, .12, .11), sstep(0, .7, m) * soft); h += vh * .35
        f1, _ = worley(P, 1.7, 5); pet = sstep(.24, .08, f1) * sstep(.15, .6, fbm(P, .33, 3, 66)); col = paint(col, (.52, .12, .10), pet * .75)
        col = paint(col, (.50, .20, .16), sstep(4.5, .3, hd + 1.5 * fbm(P, .5, 3, 61)) * .75)
        col = col * (1 + .07 * fbm(P, 5, 3, 88)[..., None])
        rough = .42 + .16 * fbm(P, .8, 4, 19) - .1 * sstep(.2, .7, fbm(P, .3, 2, 20))
        for nm in CORDS: h, col = join(P, h, col, cord_dist(P, nm), 3.4)
        finish('ovary', P, h, col, rough, (170, 300), clear=.85, crough=.16, flip=flipO)

    # ----- tube -----
    C = TUBE.copy(); T, Nn, B = frames(C); x = np.linspace(0, 1, len(C)); env = sstep(.12, .35, x) * sstep(1, .9, x)
    A = .25 if ill else .55
    C += (Nn * (np.sin(x * 46 + 1) * A * env)[:, None] + B * (np.cos(x * 37) * A * .8 * env)[:, None])
    r_end = 2.05

    def trad(x, ph):
        base = mix(1.15, r_end, sstep(.05, .62, x))
        base = base - .22 * sstep(.985, 1, x)
        if ill: return base * (1 + .025 * sstep(1, .9, x) * np.sin(x * 60 + np.sin(ph)))
        return base * (1 + (.06 * np.sin(x * 52 + 1.2 * np.sin(ph + x * 9)) + .04 * np.sin(x * 119 + ph)) * sstep(1, .9, x))

    tu, tv = S(2048), S(512)
    P, xx, rho = sweep(C, trad, tu, tv, cap0=.018); X = xx[:, None]; capm = np.repeat(sstep(.99, .9, rho)[:, None], tv, 1)
    N1 = normals(P, True, False); mid = P.mean(1, keepdims=True); flipT = np.mean(np.sum(N1 * (P - mid), -1)[tu // 10:]) < 0
    ang = np.arange(tv)[None] / tv * 2 * np.pi
    side = (C[-1] - C[0]) * 0
    roots = [(u, .5) for u in (.12, .3, .5, .7, .9)]
    rho2 = np.repeat(rho[:, None], tv, 1)
    if ill:
        col = np.broadcast_to(np.array([.875, .56, .53], F), P.shape).copy()
        col = paint(col, (.80, .43, .42), sstep(0, .8, fbm(P, .25, 3, 40)) * .5); col = paint(col, (.94, .72, .67), sstep(.1, .8, fbm(P, .4, 3, 41)) * .5)
        fib = noise(np.stack([np.repeat(X * 8, tv, 1), np.cos(ang) * 5 + 0 * X, np.sin(ang) * 5 + 0 * X], -1).astype(F), 1.6, 4)
        h = .035 * fib + .05 * fbm(P, .7, 2, 50); col = col * (1 + .05 * fib[..., None])
        ves = tree(P, True, roots, rand_targets(rng, 60), 51, 2.0, .4, (420, 60)); m, vh = stamp(P, True, ves, .05, .32, .17)
        col = paint(col, (.70, .15, .17), sstep(0, .5, m) * .75); h += vh * .4
        rough = .38 + .04 * fib
    else:
        W = warp(P, .6, .6, 8)
        col = np.broadcast_to(np.array([.63, .385, .32], F), P.shape).copy()
        col = paint(col, (.50, .22, .20), sstep(-.1, .6, fbm(W, .3, 4, 40)) * .8); col = paint(col, (.77, .60, .47), sstep(.0, .6, fbm(W, .45, 4, 41)) * .75)
        fib = noise(np.stack([np.repeat(X * 9, tv, 1), np.cos(ang) * 6 + 0 * X, np.sin(ang) * 6 + 0 * X], -1).astype(F), 1.8, 4)
        h = .05 * fib + .15 * fbm(P, .6, 3, 50) + .03 * fbm(P, 2.4, 3, 52); col = col * (1 + .10 * fib[..., None] + .07 * fbm(P, 5, 3, 53)[..., None])
        ves = tree(P, True, roots, rand_targets(rng, 110), 51, 2.6, .6, (420, 60)); m, vh = stamp(P, True, ves, .055, .34, .24)
        col = paint(col, (.34, .07, .08), sstep(0, .65, m) * .72); h += vh * .5
        rough = .40 + .16 * fbm(P, 1.0, 3, 54)
    # cut face: muscle wall, then lumen
    cf = sstep(.98, .93, rho2); col = paint(col, (.80, .42, .38) if ill else (.60, .30, .24), cf); col = paint(col, (.45, .10, .12) if ill else (.20, .04, .04), sstep(.42, .30, rho2))
    h = h * (1 - capm) - .8 * sstep(.40, .15, rho2)
    finish('tube', P, h, col, rough, (520, 44), clear=.45 if ill else .85, crough=.25 if ill else .15, flip=flipT)

    # ----- infundibulum and fimbriae -----
    T, Nn, B = frames(C); t0, n0, b0, c0 = T[-1], Nn[-1], B[-1], C[-1] - T[-1] * 1.0
    aim = norm(fc + np.array([0, -1.5, 0]) - c0)
    fu, fv = S(1024), S(2048)
    nf = 26; v = np.arange(fv) / fv
    edges = np.sort((np.arange(nf) + rng.uniform(-.28, .28, nf)) / nf); L0 = 5.6
    pos = np.searchsorted(edges, v) - 1; lo = edges[pos % nf] + np.where(pos < 0, -1, 0); hi = edges[(pos + 1) % nf] + np.where(pos + 1 >= nf, 1, 0)
    q = np.clip((v - lo) / (hi - lo), 0, 1) * 2 - 1; fr = pos % nf
    flen = rng.uniform(2.6, 5.4, nf)[fr]; curl = rng.uniform(-.25, .65, nf)[fr]; tw = rng.uniform(-.6, .6, nf)[fr]
    leaf = np.clip(1 - np.abs(q) ** 2.6, 0, 1) ** .55
    leaf = leaf * (1 + (.10 if ill else .16) * np.sin(q * 11 + fr) * (1 - np.abs(q)))
    cir = np.stack([np.cos(v * 2 * np.pi), np.sin(v * 2 * np.pi), 0 * v], -1).astype(F)
    Lv = L0 + flen * leaf
    half = .56
    tau = np.linspace(0, 1, fu); out_t = np.clip(tau / half, 0, 1); inn = np.clip((tau - half) / (1 - half), 0, 1)
    M = 400; lt = np.linspace(0, 1, M)[:, None]; l = lt * Lv[None]
    past = np.clip((l - L0 * .8) / 5, 0, 2)
    theta = 1.12 * sstep(1.2, L0 + 1.5, l) + .09 * sstep(1.6, .3, l) - .04 + past * curl[None] * 1.0
    k = 1.0 if ill else 1.5
    theta += past * k * (.20 * np.sin(q * 3 + fr * 2.1 + l * .5) * leaf + .10 * np.sin(q * 6 + l * 1.3 + fr))
    dl = Lv / (M - 1)
    a = np.cumsum(np.cos(theta), 0) * dl; rr = r_end - .10 + np.cumsum(np.sin(theta), 0) * dl
    rr = np.maximum(rr, 1.2)
    phi = v[None] * 2 * np.pi + past * (tw[None] * .16 + .05 * np.sin(l * 1.3 + fr) - q[None] * .035)
    # walk the meridian out along the outer wall, then back along the inner wall
    tt = np.where(tau < half, out_t, 1 - inn * .93)
    ix = tt * (M - 1); i0 = np.minimum(ix.astype(int), M - 2); f = (ix - i0)[:, None]
    g = lambda A_: A_[i0] * (1 - f) + A_[i0 + 1] * f
    a, rr, phi, th_, ll = g(a), g(rr), g(phi), g(theta), g(l)
    thick = np.where(tau < half, 0, np.minimum(1, inn * 14))[:, None] * (.30 + 1.15 * sstep(L0 * .75, 0, ll))
    rr = np.maximum(rr - thick * np.cos(th_), .25); a = a + thick * np.sin(th_)
    bend = sstep(0, 9, a)[..., None]
    axd = norm(t0 * (1 - bend) + aim * bend)
    e_1 = norm(n0 - axd * np.sum(n0 * axd, -1, keepdims=True)); e_2 = np.cross(axd, e_1)
    P = (c0 + norm(t0 + aim * .6) * 0 + (t0 * (1 - bend) + aim * bend) * a[..., None] + rr[..., None] * (np.cos(phi)[..., None] * e_1 + np.sin(phi)[..., None] * e_2)).astype(F)
    P = blur(P, 4 * K, 5 * K)
    N1 = normals(P, True, False); w = fu // 12; flipF = np.mean(np.sum(N1[2:w] * (P[2:w] - P[2:w].mean(1, keepdims=True)), -1)) < 0
    inner = np.repeat(sstep(half - .05, half + .03, tau)[:, None], fv, 1); tip = sstep(L0 * .7, L0 + 3.5, ll)
    folds = np.sin(v[None] * 2 * np.pi * 58 + 3 * fbm(P, .35, 2, 60) + ll * .3)
    uv3 = np.stack([ll * .35, cir[None, :, 0] * 9 + 0 * ll, cir[None, :, 1] * 9 + 0 * ll], -1).astype(F)
    fine = fbm(uv3, 1.5, 3, 62)
    zone = np.maximum(inner, tip)
    if ill:
        col = np.broadcast_to(np.array([.875, .56, .53], F), P.shape).copy()
        col = paint(col, (.80, .43, .42), sstep(0, .8, fbm(P, .25, 3, 40)) * .5); col = paint(col, (.94, .72, .67), sstep(.1, .8, fbm(P, .4, 3, 41)) * .5)
        col = paint(col, (.84, .36, .39), zone * .8); col = paint(col, (.62, .15, .20), inner * sstep(L0, 0, ll) * .8)
        col = paint(col, (.96, .66, .64), sstep(.3, 1, folds) * zone * .35)
        h = (.09 * folds * zone + .07 * fine * zone + .03 * fbm(P, .8, 2, 50)).astype(F); rough = .34 + .05 * fine
    else:
        W = warp(P, .6, .6, 8)
        col = np.broadcast_to(np.array([.63, .385, .32], F), P.shape).copy()
        col = paint(col, (.50, .22, .20), sstep(-.1, .6, fbm(W, .3, 4, 40)) * .8); col = paint(col, (.77, .60, .47), sstep(.0, .6, fbm(W, .45, 4, 41)) * .75)
        col = paint(col, (.56, .20, .18), zone * .85); col = paint(col, (.34, .06, .07), sstep(-.1, .6, fbm(W, .5, 4, 63)) * zone * .8)
        col = paint(col, (.76, .47, .39), sstep(.2, .9, folds * .5 + fine) * zone * .55); col = paint(col, (.22, .03, .04), inner * sstep(L0, 0, ll) * .8)
        h = (.11 * folds * zone + .16 * fine * zone + .10 * fbm(P, .8, 3, 50) + .03 * fbm(P, 3, 3, 64)).astype(F); rough = .30 + .15 * fbm(P, 1.4, 3, 65)
        col = col * (1 + .09 * fbm(P, 5, 3, 53)[..., None])
    h = h * sstep(0, .06, tau)[:, None] + .02
    finish('fimbriae', P, h, col, rough, (130, 520), clear=.55 if ill else 1.0, crough=.22 if ill else .10, flip=flipF)

    # ----- mesosalpinx: the sheet between tube and ovary -----
    mu, mv = S(1024), S(512)
    s = np.linspace(0, 1, mu); w = np.linspace(0, 1, mv)
    top = interp_rows(C, .10 + s * .86); bot = interp_rows(np.concatenate([[lowpole * .75 + LIG.mean(0) * .25], hil]), s)
    t_ = w[None, :, None]
    P = (top[:, None] * (1 - t_) + bot[:, None] * t_).astype(F)
    sag = np.sin(np.pi * w)[None, :]
    base_n = normals(P, False, False); P = P + base_n * (sag * (.9 * fbm(P, .13, 2, 70) + (.0 if ill else .5) * fbm(P, .3, 3, 71)))[..., None]
    P = blur(P, 5 * K, 5 * K, False)
    N1 = normals(P, False, False); flipM = np.mean(N1[..., 2]) < 0
    edge = np.minimum(w, 1 - w)[None] + 0 * s[:, None]
    ra = [(u_, .97) for u_ in (.93, .5)]; tg = [(u_, .03) for u_ in np.linspace(.04, .97, 26)] + rand_targets(rng, 40, (.04, .96), (.08, .8))
    art, ah = stamp(P, False, tree(P, False, ra, tg, 81, 1.8, .22), .10 if ill else .11, .33, .42)
    vei, vh = stamp(P, False, tree(P, False, [(.88, .97), (.42, .97)], tg[::2] + rand_targets(rng, 14), 97, 1.8, .22), .14, .34, .55)
    if ill:
        col = np.broadcast_to(np.array([.95, .80, .74], F), P.shape).copy(); col = paint(col, (.90, .66, .62), sstep(-.2, .8, fbm(P, .2, 3, 72)) * .5)
        col = paint(col, (.35, .42, .68), sstep(0, .3, vei) * .9); col = paint(col, (.80, .13, .14), sstep(0, .3, art) * .95)
        h = .03 * fbm(P, .8, 3, 73) + np.maximum(ah, vh) * .8
        al = .66 + .25 * sstep(.14, 0, edge); al = np.maximum(al, np.maximum(sstep(0, .3, vei), sstep(0, .3, art))); rough = .42 + 0 * h
    else:
        col = np.broadcast_to(np.array([.74, .56, .43], F), P.shape).copy(); col = paint(col, (.56, .29, .23), sstep(-.2, .6, fbm(P, .25, 4, 72)) * .75)
        web = sstep(.10, 0, np.abs(fbm(warp(P, .5, .8, 3), .8, 3, 74))); col = paint(col, (.86, .76, .63), web * .5)
        col = paint(col, (.24, .07, .12), sstep(0, .45, vei) * .85); col = paint(col, (.50, .09, .07), sstep(0, .45, art) * .85)
        fz = sstep(.0, .35, fbm(P, .22, 3, 75) + .75 * sstep(.62, .95, w)[None] - .25 + .25 * sstep(.2, .02, w)[None]) * sstep(0, .05, edge)
        f1, f2 = worley(warp(P, .7, .35, 6), .62, 76); lob = np.clip(f2 - f1, 0, 1); g1, g2_ = worley(P, 1.5, 78)
        dome = np.sqrt(np.clip(1 - (f1 / .85) ** 2, 0, 1)) * sstep(0, .12, lob) * .85 + .15
        col = paint(col, (.90, .70, .42), fz * .92); col = paint(col, (.95, .82, .58), fz * sstep(.4, 1, dome) * .5); col = paint(col, (.70, .40, .24), fz * sstep(.14, 0, lob) * .7)
        h = .05 * web + .05 * fbm(P, 1.2, 4, 73) + np.maximum(ah, vh) * .8 * (1 - fz * .8) + fz * (dome * 1.15 + .10 * (g2_ - g1))
        al = np.clip(.80 + .2 * fz + .2 * web + sstep(.14, 0, edge) * .3, 0, 1); al = np.maximum(al, np.maximum(sstep(0, .4, vei), sstep(0, .4, art)))
        rough = .36 + .14 * fbm(P, 1.1, 3, 79) - .06 * fz
    h = h * sstep(0, .04, edge)
    finish('mesosalpinx', P, h, col, rough, (240, 110), wrapv=False, alpha=al, clear=.35 if ill else .85, crough=.3 if ill else .14, double=True, flip=flipM)

    # ----- ligaments and cut vessels -----
    def ligament(name, C_, r0, r1, seed, flat=1.0, vess=False):
        lu, lv = S(768), S(512)
        rad = lambda x, ph: cord_radius(x, r0, r1) * (1 + (.05 if ill else .10) * np.sin(ph * 3 + x * 5 + seed) + (.02 if ill else .06) * np.sin(ph * 7 - x * 11))
        P, xx, rho = sweep(C_, rad, lu, lv, cap1=.09); ang = np.arange(lv)[None] / lv * 2 * np.pi; X = xx[:, None]; r2 = np.repeat(rho[:, None], lv, 1)
        N1 = normals(P, True, False); fl = np.mean(np.sum(N1 * (P - P.mean(1, keepdims=True)), -1)[:lu // 2]) < 0
        f = np.stack([np.repeat(X * 2.2, lv, 1), np.cos(ang) * 9 + 0 * X, np.sin(ang) * 9 + 0 * X], -1).astype(F); fib = fbm(f, 1.3, 3, seed)
        cp = sstep(.99, .93, r2)
        if ill:
            col = np.broadcast_to(np.array([.93, .80, .73], F), P.shape).copy(); col = paint(col, (.86, .62, .57), sstep(-.1, .8, fib) * .6); h = .07 * fib; rough = .42 + 0 * h
        else:
            col = np.broadcast_to(np.array([.78, .64, .51], F), P.shape).copy(); col = paint(col, (.62, .39, .31), sstep(-.1, .9, fbm(P, .22, 3, seed + 1)) * .6)
            col = paint(col, (.88, .78, .65), sstep(.1, .9, fib) * .4); h = .09 * fib + .10 * fbm(P, .8, 3, seed + 2); rough = .42 + .15 * fbm(P, 1.2, 3, seed + 3)
        if vess:
            for k_, (cc, r_) in enumerate([((.80, .13, .14) if ill else (.40, .07, .06), .36), ((.35, .42, .68) if ill else (.23, .08, .12), .46)]):
                vv = vf_l(P, lv) + (.09 if k_ else -.09) + .035 * np.sin(np.linspace(0, 1, 40) * (9 + 3 * k_) + k_)
                m, vh = stamp(P, True, [(np.linspace(.0, .905, 40), vv, np.ones(40))], r_, 1); col = paint(col, cc, sstep(0, .35, m) * .9); h += vh * .7
        cutc = np.broadcast_to(np.array([.95, .84, .77] if ill else [.80, .64, .50], F), P.shape).copy()
        dots, _ = worley(P, .9, seed + 5); cutc = paint(cutc, (.78, .25, .24) if ill else (.40, .08, .07), sstep(.36, .22, dots) * .85)
        cutc = cutc * (1 + (.04 if ill else .15) * fbm(P, 2, 3, seed + 6)[..., None]); col = col + (cutc - col) * cp[..., None]
        h = h * (1 - cp) + cp * (.0 if ill else .22) * fbm(P, 1.4, 3, seed + 7)
        h, col = join(P, h, col, ovary_dist(P), 5.0)
        finish(name, P, h, col, rough, (90, 64), clear=.3 if ill else .75, crough=.3 if ill else .18, flip=fl)

    vf_l = lambda P, lv: np.argmax(P[P.shape[0] // 2, :, 2]) / lv
    ligament('ovarian_ligament', *CORDS['ovarian_ligament'], 200)
    ligament('suspensory_ligament', *CORDS['suspensory_ligament'], 240, vess=True)
    return parts


# ---------- ambient occlusion across parts ----------
def faces(gu, gv, wrapv, flip):
    i = np.arange(gu - 1)[:, None]; j = np.arange(gv - 1 if not wrapv else gv)[None]
    j1 = (j + 1) % gv if wrapv else j + 1
    a, b, c, d = i * gv + j, (i + 1) * gv + j, (i + 1) * gv + j1, i * gv + j1
    q = np.stack([a, b, c, d], -1).reshape(-1, 4)
    return q[:, ::-1] if flip else q


def occlusion(parts):
    V, Q, o = [], [], 0
    for p in parts:
        gu, gv = p['G'].shape[:2]; V.append(p['G'].reshape(-1, 3)); Q.append(faces(gu, gv, p['wrapv'], p['flip']) + o); o += gu * gv
    bv = BVHTree.FromPolygons([Vector(x) for x in np.concatenate(V).tolist()], np.concatenate(Q).tolist())
    rng = np.random.default_rng(1); n = 40
    z = 1 - 2 * (np.arange(n) + .5) / n; ph = np.arange(n) * 2.39996; D = np.stack([np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z], 1)
    for p in parts:
        gu, gv = p['G'].shape[:2]; su, sv = min(gu, 130), min(gv, 90)
        g = resize(p['G'], su, sv, p['wrapv']); N = normals(g, p['wrapv'], p['flip']); ao = np.zeros((su, sv), F)
        for i in range(su):
            for j in range(sv):
                nn = N[i, j]; dd = norm(D + nn * 1.02); org = Vector((g[i, j] + nn * .12).tolist()); s = 0
                for d in dd[::2] if p['name'] == 'mesosalpinx' else dd:
                    hit = bv.ray_cast(org, Vector(d.tolist()), 9.0)
                    s += 1 if hit[0] is None else min(1, hit[3] / 9.0) ** .6
                ao[i, j] = s / (len(dd[::2]) if p['name'] == 'mesosalpinx' else len(dd))
        p['ao'] = np.clip(blur(ao, 1, 1, p['wrapv']), 0, 1)
    log('occlusion')


# ---------- GLB ----------
def save_img(a, path, q):
    h, w = a.shape[:2]; im = bpy.data.images.new('t', w, h, alpha=a.shape[2] == 4)
    px = np.ones((h, w, 4), F); px[..., :a.shape[2]] = a
    im.pixels.foreach_set(px[::-1].ravel()); im.file_format = 'WEBP'; im.filepath_raw = path
    im.save(filepath=path, quality=q) if 'quality' in bpy.types.Image.bl_rna.functions['save'].parameters else im.save()
    bpy.data.images.remove(im); return open(path, 'rb').read()


def write_glb(parts, path):
    blob = bytearray(); views, acc, meshes, nodes, mats, imgs, texs = [], [], [], [], [], [], []

    def view(b, target=None):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})}); blob.extend(b); return len(views) - 1

    def attr(a, t):
        a = a.astype('<f4'); acc.append({'bufferView': view(a.tobytes(), 34962), 'componentType': 5126, 'count': len(a), 'type': t,
                                        **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if t == 'VEC3' else {})}); return len(acc) - 1

    def tex(a, tag, q):
        b = save_img(a, os.path.join(OUT, f'_tmp{os.getpid()}.webp'), q)
        imgs.append({'bufferView': view(b), 'mimeType': 'image/webp', 'name': tag}); texs.append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(imgs) - 1}}}); return {'index': len(texs) - 1}

    tris = 0
    for p in parts:
        G, wv, fl = p['G'], p['wrapv'], p['flip']; gu, gv = G.shape[:2]; N = normals(G, wv, fl)
        du, dv = deriv(G, wv); T = norm(dv - N * np.sum(dv * N, -1, keepdims=True))  # texture U runs along v
        Bt = np.cross(N, T); sgn = np.sign(np.sum(Bt * du, -1).mean()) * 1.0
        # glTF: bitangent points to increasing image-V-down flipped; normal map green = +(-V) = -u direction
        w = -sgn
        # detail normals in that frame
        Q = p['Q']; nu, nv = Q.shape[:2]; nh = normals(Q, wv, fl)
        Ns, Ts = norm(resize(N, nu, nv, wv)), resize(T, nu, nv, wv); Ts = norm(Ts - Ns * np.sum(Ts * Ns, -1, keepdims=True)); Bs = np.cross(Ns, Ts) * w
        nt = norm(np.stack([np.sum(nh * Ts, -1), np.sum(nh * Bs, -1), np.maximum(np.sum(nh * Ns, -1), .08)], -1))
        if wv:  # duplicate the seam column
            cat = lambda a: np.concatenate([a, a[:, :1]], 1); G, N, T = cat(G), cat(N), cat(T); gv += 1
        U = np.stack(np.meshgrid(np.linspace(0, 1, gu), np.linspace(0, 1, gv), indexing='ij')[::-1], -1)
        q4 = faces(gu, gv, False, fl); idx = np.concatenate([q4[:, [0, 1, 2]], q4[:, [0, 2, 3]]]).astype('<u4'); tris += len(idx)
        acc.append({'bufferView': view(idx.tobytes(), 34963), 'componentType': 5125, 'count': idx.size, 'type': 'SCALAR'}); ia = len(acc) - 1
        ao = resize(p['ao'], nu, nv, wv); orm = np.stack([ao, p['rough'], ao * 0], -1)
        base = np.concatenate([p['col'], p['alpha'][..., None]], -1) if p['alpha'] is not None else p['col']
        half = lambda a: a[::2, ::2]
        m = {'name': p['name'], 'doubleSided': p['double'], 'pbrMetallicRoughness': {'baseColorTexture': tex(base.astype(F), p['name'] + '_color', 88), 'metallicFactor': 0}}
        ot = tex(half(orm), p['name'] + '_orm', 80); m['pbrMetallicRoughness']['metallicRoughnessTexture'] = ot; m['occlusionTexture'] = ot
        m['normalTexture'] = tex((nt * .5 + .5).astype(F), p['name'] + '_normal', 88)
        if p['alpha'] is not None: m['alphaMode'] = 'BLEND'
        m['extensions'] = {'KHR_materials_clearcoat': {'clearcoatFactor': p['clear'], 'clearcoatRoughnessFactor': p['crough'], 'clearcoatNormalTexture': m['normalTexture']}}
        mats.append(m)
        at = {'POSITION': attr(G.reshape(-1, 3), 'VEC3'), 'NORMAL': attr(N.reshape(-1, 3), 'VEC3'), 'TANGENT': attr(np.concatenate([T.reshape(-1, 3), np.full((gu * gv, 1), w)], 1), 'VEC4'), 'TEXCOORD_0': attr(U.reshape(-1, 2), 'VEC2')}
        meshes.append({'name': p['name'], 'primitives': [{'attributes': at, 'indices': ia, 'material': len(mats) - 1}]}); nodes.append({'mesh': len(meshes) - 1, 'name': p['name']})
    ext = ['EXT_texture_webp', 'KHR_materials_clearcoat']
    while len(blob) % 4: blob.append(0)
    js = {'asset': {'version': '2.0', 'generator': 'realism_sample.py', 'copyright': 'CC BY-SA 4.0; ovary shape from NIH HRA (CC BY 4.0)'}, 'extensionsUsed': ext, 'extensionsRequired': ext[:1],
          'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'textures': texs, 'images': imgs,
          'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 33071}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
    log(os.path.basename(path), f'{os.path.getsize(path) / 1e6:.2f} MB', tris, 'tris')


for look in (args[2:] or ('illustration', 'dissection')):
    ps = build(look); occlusion(ps); write_glb(ps, os.path.join(OUT, look + '.glb'))
os.remove(os.path.join(OUT, f'_tmp{os.getpid()}.webp'))
log('DONE')
