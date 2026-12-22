"""Stage 45 — give the solid parts an inside: cavities with a lining, wall layers, spongy bone, blood, follicles.

Every surface is tagged with the tissue on its two sides (vertex attribute `inside`, see CODES). The app's cut face
reads the tag of the surface behind the cut, so one mesh per organ shows all its layers.
The outer shapes come from the sources; the insides are drawn from textbook proportions (not measured).
Also rebuilds the outer bladder and uterus from their HRA patches by flood fill (stage 40's parity fill left the
bladder as an open bowl and the uterus top with a false groove).
Output: build/45_insides.blend, build/insides.json"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import openvdb as vdb  # noqa: E402
from mathutils import Vector  # noqa: E402
import common as C  # noqa: E402

# tag -> tissue in front of the surface | tissue behind it   (15 = ordinary outer surface)
LINING, CORE, LINING_ON_CORE, CORE2, CORE3, OUTER_ON_CORE, OUTER = 0, 2, 4, 6, 8, 12, 15
MM = 0.001
report = {}
AVOID = {}  # solids that bowel and bladder are moved out of
SOLID = {}  # part id -> closed solid of its outer shape, used to trim whatever runs into it


# ------------------------------------------------------------------------------------------- mesh helpers
def tris_of(o):
    o.data.calc_loop_triangles()
    t = np.empty(len(o.data.loop_triangles) * 3, dtype=np.int32)
    o.data.loop_triangles.foreach_get("vertices", t)
    return t.reshape(-1, 3)


def new_obj(name, P, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in P], [], [tuple(int(i) for i in f) for f in F])
    me.update()
    o = bpy.data.objects.new(name, me)
    C.coll("work").objects.link(o)
    return o


def join_np(parts):
    P, F, T, n = [], [], [], 0
    for p, f, t in parts:
        P.append(p)
        F.append(f + n)
        T.append(np.full(len(p), t))
        n += len(p)
    return np.vstack(P), np.vstack(F), np.concatenate(T)


def set_parts(o, parts):
    """Replace o's mesh by tagged pieces [(points, triangles, tag)] kept as separate islands."""
    P, F, T = join_np(parts)
    tmp = new_obj("_parts", P, F)
    tmp.data.attributes.new("inside", "INT", "POINT").data.foreach_set("value", T.astype(np.int32))
    C.replace_mesh(o, tmp)
    for p in o.data.polygons:
        p.use_smooth = True
    report[o.name] = {str(t): int(sum(len(f) for _, f, u in parts if u == t)) for t in sorted({t for *_, t in parts})}
    C.log(f"{o.name:34s} {report[o.name]}")


def np_mesh(o):
    return C.verts_np(o), tris_of(o)


def pick(P, F, mask, flip=False):
    F = F[mask]
    if flip:
        F = F[:, ::-1]
    u, inv = np.unique(F, return_inverse=True)
    return P[u], inv.reshape(-1, 3)


def volume(P, F):
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    return float((np.cross(a, b) * c).sum() / 6)


def boolean(a, op, b):
    for solver in ("MANIFOLD", "EXACT"):
        t = C.clone(a, "_bool")
        m = t.modifiers.new("b", "BOOLEAN")
        m.operation, m.object, m.solver = op, b, solver
        C.apply_modifier(t, m)
        if len(t.data.polygons):
            C.replace_mesh(a, t)
            return
        bpy.data.objects.remove(t, do_unlink=True)
    raise SystemExit(f"boolean {op} of {a.name} and {b.name} left nothing")


def dist_to(tree, X):
    return np.array([tree.find_nearest(Vector(x))[3] for x in X])


def split_by_source(o, sources):
    """Which of the source surfaces each triangle of a boolean result came from."""
    P, F = np_mesh(o)
    c = P[F].mean(1)
    return P, F, np.argmin(np.stack([dist_to(C.bvh(s), c) for s in sources]), axis=0)


def drop(*objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


# ------------------------------------------------------------------------------------------- voxel helpers
class Grid:
    def __init__(self, lo, hi, h):
        self.lo, self.h = np.asarray(lo, float), h
        self.n = np.ceil((np.asarray(hi) - self.lo) / h).astype(int) + 1
        ax = [np.float32(self.lo[i] + h * np.arange(self.n[i])) for i in range(3)]
        self.x, self.y, self.z = np.meshgrid(*ax, indexing="ij", sparse=True)

    @classmethod
    def around(cls, X, h, pad=0.004):
        return cls(X.min(0) - pad, X.max(0) + pad, h)

    def tf(self):
        t = vdb.createLinearTransform(self.h)
        t.postTranslate(tuple(self.lo))
        return t

    def sdf(self, o, depth=0.03):
        """Signed distance to a closed mesh (negative inside), exact within `depth`."""
        P, F = np_mesh(o)
        g = vdb.FloatGrid.createLevelSetFromPolygons(P.astype(np.float32), triangles=F.astype(np.uint32), transform=self.tf(),
                                                     halfWidth=max(3.0, depth / self.h))
        a = np.empty(tuple(self.n), np.float32)
        g.copyToArray(a)
        return a

    def mesh(self, f, name, tris, smooth=0):
        """Closed mesh of the region f < 0."""
        f = np.pad(f[1:-1, 1:-1, 1:-1], 1, constant_values=float(self.h * 3))
        g = vdb.FloatGrid(float(self.h * 3))
        g.gridClass = vdb.GridClass.LEVEL_SET
        g.transform = self.tf()
        g.copyFromArray(np.clip(f, -3 * self.h, 3 * self.h).astype(np.float32, order="C"))
        P, T, Q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        return finish(name, P, T, Q, tris, smooth)

    def capsule(self, a, b, ra, rb):
        a, d = np.asarray(a), np.asarray(b) - np.asarray(a)
        t = np.clip(((self.x - a[0]) * d[0] + (self.y - a[1]) * d[1] + (self.z - a[2]) * d[2]) / (d @ d), 0, 1)
        q = np.sqrt((self.x - a[0] - t * d[0]) ** 2 + (self.y - a[1] - t * d[1]) ** 2 + (self.z - a[2] - t * d[2]) ** 2)
        return q - (ra + (rb - ra) * t)

    def chain(self, pts, radii):
        f = None
        for i in range(len(pts) - 1):
            c = self.capsule(pts[i], pts[i + 1], radii[i], radii[i + 1])
            f = c if f is None else np.minimum(f, c)
        return f

    def ball(self, c, r):
        return np.sqrt((self.x - c[0]) ** 2 + (self.y - c[1]) ** 2 + (self.z - c[2]) ** 2) - r


def finish(name, P, T, Q, tris, smooth=0):
    F = [t for t in np.asarray(T)] + [q for q in np.asarray(Q)]
    if not len(F):
        return None
    o = new_obj(name, P, F)
    if smooth:
        C.smooth(o, smooth, 0.5)
    C.make_manifold(o)
    C.keep_largest_part(o)
    n = len(tris_of(o))
    if n > tris:
        C.decimate(o, tris / n)
        C.make_manifold(o)
    P, F = np_mesh(o)
    if volume(P, F) < 0:
        o.data.flip_normals()
    return o


def inner_offset(o, depth, name, tris, h):
    """Surface `depth` below the outer surface of a closed mesh (sparse, so long thin parts are fine)."""
    P, F = np_mesh(o)
    g = vdb.FloatGrid.createLevelSetFromPolygons(P.astype(np.float32), triangles=F.astype(np.uint32),
                                                 transform=vdb.createLinearTransform(h), halfWidth=depth / h + 3)
    P, T, Q = g.convertToPolygons(isovalue=-depth, adaptivity=0.0)
    return finish(name, P, T, Q, tris)


def blur(a, sigma):
    """Separable Gaussian blur, sigma in voxels."""
    r = int(3 * sigma + 1)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    for ax in range(3):
        a = np.moveaxis(a, ax, 0)
        p = np.pad(a, ((r, r), (0, 0), (0, 0)), mode="edge")
        a = np.moveaxis(sum(np.float32(w) * p[i:i + a.shape[0]] for i, w in enumerate(k)), 0, ax)
    return a


def ball_grow(m, r):
    """Grow a mask by r voxels (round structuring element, by blurring the distance steps)."""
    out = m
    for i in range(r):
        out = C._dilate(out, 1) if i % 3 != 2 else (C._dilate(out, 1) | np.roll(out, (1, 1, 0), (0, 1, 2)) | np.roll(out, (-1, -1, 0), (0, 1, 2)))
    return out


def outside(wall):
    """Cells reachable from the border without crossing `wall` (runs swept along the axes until nothing changes)."""
    free = ~wall
    out = np.zeros_like(free)
    for ax in range(3):
        i = [slice(None)] * 3
        for e in (0, -1):
            i[ax] = e
            out[tuple(i)] = free[tuple(i)]
    while True:
        n = int(out.sum())
        for ax in range(3):
            for rev in (False, True):
                o = np.moveaxis(out, ax, 0)
                f = np.moveaxis(free, ax, 0)
                rng = range(o.shape[0] - 2, -1, -1) if rev else range(1, o.shape[0])
                for i in rng:
                    o[i] |= f[i] & o[i + 1 if rev else i - 1]
        if int(out.sum()) == n:
            return out


def surface_cells(g, P, F):
    """Mask of the grid cells touched by the triangles."""
    m = np.zeros(tuple(g.n), bool)
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    L = np.maximum(np.linalg.norm(b - a, axis=1), np.maximum(np.linalg.norm(c - a, axis=1), np.linalg.norm(c - b, axis=1)))
    k = np.maximum(np.ceil(L / (0.6 * g.h)).astype(int), 1)
    for n in np.unique(k):
        s = k == n
        for i in range(n + 1):
            for j in range(n + 1 - i):
                q = a[s] + (b[s] - a[s]) * (i / n) + (c[s] - a[s]) * (j / n)
                ix = np.rint((q - g.lo) / g.h).astype(int)
                m[ix[:, 0], ix[:, 1], ix[:, 2]] = True
    return m


def solid_from_patches(names, name, h, close, tris, sigma=1.1, trim=None):
    """Closed solid enclosed by a set of open surface patches: seal gaps, flood the outside, shrink back, smooth."""
    parts = [np_mesh(bpy.data.objects[n]) for n in names]
    P, F, _ = join_np([(p, f, 0) for p, f in parts])
    g = Grid.around(P, h, pad=(close + 6) * h)
    out = outside(ball_grow(surface_cells(g, P, F), close))
    solid = ~ball_grow(out, close)
    solid |= surface_cells(g, P, F) & ~ball_grow(out, max(close - 1, 1))
    if trim:  # shave off flaps thinner than 2 * radius on one side of a plane
        co, no, r = trim
        core = ~ball_grow(ball_grow(~solid, r) == 0, r)
        side = (g.x - co[0]) * no[0] + (g.y - co[1]) * no[1] + (g.z - co[2]) * no[2] > 0
        solid &= ~(side & core)
    f = (0.5 - blur(solid.astype(np.float32), sigma)) * 4 * h
    return g.mesh(f, name, tris, smooth=4)


def slice_centres(X, axis_pts, k):
    """Mean point of the vertices in k slabs along a direction (axis_pts = origin, unit direction)."""
    o, d = axis_pts
    s = (X - o) @ d
    e = np.linspace(s.min(), s.max(), k + 1)
    return np.array([X[(s >= e[i]) & (s <= e[i + 1])].mean(0) for i in range(k) if ((s >= e[i]) & (s <= e[i + 1])).sum() > 3])


W = lambda n: bpy.data.objects[n]  # noqa: E731
ref = lambda n: C.verts_np(W("hra:" + n)).mean(0)  # noqa: E731


def carve(o, lumen, extra=()):
    """o minus the cavity, minus anything else that occupies its space; cavity walls become the lining."""
    outer = C.clone(o, "_outer")
    SOLID.setdefault(o.name, C.clone(o, "_solid_" + o.name))
    for e in extra:
        boolean(outer, "DIFFERENCE", e)
    res = C.clone(outer, "_res")
    boolean(res, "DIFFERENCE", lumen)
    P, F, src = split_by_source(res, [outer, lumen])
    set_parts(o, [(*pick(P, F, src == 0), OUTER), (*pick(P, F, src == 1), LINING)])
    drop(outer, res)


# ------------------------------------------------------------------------------------------- organs
def rebuild_uterus():
    names = ["hra:VH_F_" + n for n in ("anterior_wall_of_uterus", "posterior_wall_of_uterus", "body_of_uterus", "fundus_of_uterus",
                                       "lower_uterine_segment", "cervix", "cervicovaginal_junction", "cornua")]
    int_os, ext_os, corn = ref("VH_F_internal_cervical_os"), ref("VH_F_external_cervical_os"), ref("VH_F_cornua")
    ca = (int_os - ext_os) / np.linalg.norm(int_os - ext_os)
    whole = solid_from_patches([n for n in names if n in bpy.data.objects], "uterus_new", 0.7 * MM, 3, 6500,
                               trim=(int_os - ca * 4 * MM, -ca, 6))
    ba = ref("VH_F_fundus_of_uterus") - int_os
    ba /= np.linalg.norm(ba)
    far = 0.2

    def half(co, no):  # big box on the positive side of a plane
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        me = bpy.data.meshes.new("_half")
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new("_half", me)
        C.coll("work").objects.link(o)
        q = np.array(Vector(no).to_track_quat("Z", "Y").to_matrix())
        X = C.verts_np(o) * far
        X[:, 2] += far / 2
        C.set_verts(o, X @ q.T + co)
        return o

    hc, hf = half(int_os, ca), half(corn, ba)
    for sid, ops in (("uterus_cervix", [("DIFFERENCE", hc)]), ("uterus_body", [("INTERSECT", hc), ("DIFFERENCE", hf)]),
                     ("uterus_fundus", [("INTERSECT", hc), ("INTERSECT", hf)])):
        t = C.clone(whole, "_piece")
        for op, h in ops:
            boolean(t, op, h)
        C.keep_largest_part(t)
        C.replace_mesh(W(sid), t)
    drop(hc, hf)
    return whole, int_os, ext_os, ba, ca


def genital_tract():
    whole, I, E, ba, ca = rebuild_uterus()
    AVOID["uterus"] = C.clone(whole, "_avoid_uterus")
    X = C.verts_np(whole)
    g = Grid.around(np.vstack([X, C.verts_np(W("vagina"))]), 0.45 * MM, pad=6 * MM)
    dw = g.sdf(whole, 0.02)

    # frame along the body: s = towards the fundus, a = left-right, n = front-back through the flat cavity
    n = np.cross(ba, [1, 0, 0])
    n /= np.linalg.norm(n)
    a = np.cross(n, ba)
    s = (g.x - I[0]) * ba[0] + (g.y - I[1]) * ba[1] + (g.z - I[2]) * ba[2]
    Xs = (X - I) @ ba
    top = Xs.max()
    S = top - 11 * MM  # muscle above the cavity
    st = np.linspace(0, top, 9)
    mid = np.array([X[np.abs(Xs - q) < 4 * MM].min(0) / 2 + X[np.abs(Xs - q) < 4 * MM].max(0) / 2 for q in st])
    ma, mn = (mid - I) @ a, (mid - I) @ n
    ma[0], mn[0] = 0, 0
    for _ in range(3):
        ma[1:-1] = (ma[:-2] + 2 * ma[1:-1] + ma[2:]) / 4
        mn[1:-1] = (mn[:-2] + 2 * mn[1:-1] + mn[2:]) / 4
    la = np.abs((g.x - I[0]) * a[0] + (g.y - I[1]) * a[1] + (g.z - I[2]) * a[2] - np.interp(s, st, ma).astype(np.float32))
    ln = np.abs((g.x - I[0]) * n[0] + (g.y - I[1]) * n[1] + (g.z - I[2]) * n[2] - np.interp(s, st, mn).astype(np.float32))
    u = np.clip(s / S, 0, 1)
    half_w = 1.7 * MM + 11.0 * MM * u ** 1.5
    roof = S - 2.5 * MM * (1 - np.clip(la / (12 * MM), 0, 1) ** 2)  # the top of the cavity bows down slightly
    thick = 1.15 * MM + 0.5 * MM * np.sin(np.pi * u)

    def cavity(grow):
        q = np.stack(np.broadcast_arrays(la - half_w - grow + 1.2 * MM, ln - thick - grow + 1.0 * MM, s - roof - grow + 1.2 * MM, -s - 2 * MM))
        r = np.sqrt((np.maximum(q, 0) ** 2).sum(0)) + np.minimum(q.max(0), 0) - 1.1 * MM
        return r.astype(np.float32)

    cav = cavity(0)
    lin = np.maximum(cavity(3.4 * MM), dw + 5 * MM)  # endometrium; always leaves at least 5 mm of muscle
    out_dir = -ca
    canal = g.chain([I + ba * 3 * MM, I, (I + E) / 2, E, E + out_dir * 7 * MM], np.array([1.5, 1.2, 2.0, 1.5, 2.2]) * MM)
    horns = None
    w_top = 1.7 * MM + 11.0 * MM
    for sd, sg in (("l", 1), ("r", -1)):
        start = I + ba * (S - 1.5 * MM) + a * (np.interp(S, st, ma) + sg * np.sign(a[0]) * (w_top - 1 * MM)) + n * np.interp(S, st, mn)
        T = C.verts_np(W(f"fallopian_tube_{sd}_isthmus"))
        end = T[np.argsort(np.linalg.norm(T - start, axis=1))[:30]].mean(0)
        c = g.chain([start, end, end + (end - start) / np.linalg.norm(end - start) * 2 * MM], np.array([1.1, 0.7, 0.7]) * MM)
        horns = c if horns is None else np.minimum(horns, c)
    lumen = g.mesh(np.minimum(np.minimum(cav, canal), horns), "L_uterus", 2800, smooth=1)
    lining = g.mesh(lin, "A_endometrium", 1600, smooth=2)

    for sid in ("uterus_fundus", "uterus_body"):
        o = W(sid)
        SOLID[sid] = C.clone(o, "_solid_" + sid)
        main = C.clone(o, "_main")
        boolean(main, "DIFFERENCE", lining)
        boolean(main, "DIFFERENCE", lumen)
        P, F, src = split_by_source(main, [o, lining, lumen])
        parts = [(*pick(P, F, src == 0), OUTER)]
        if (src == 2).any():
            parts.append((*pick(P, F, src == 2), LINING))
        core = C.clone(o, "_core")
        boolean(core, "INTERSECT", lining)
        boolean(core, "DIFFERENCE", lumen)
        P, F, src = split_by_source(core, [o, lining, lumen])
        for i, tag, flip in ((0, OUTER_ON_CORE, False), (1, CORE, True), (2, LINING_ON_CORE, False)):
            if (src == i).any():
                parts.append((*pick(P, F, src == i, flip), tag))
        set_parts(o, parts)
        drop(main, core)
    cervix = C.clone(W("uterus_cervix"), "_cervix")
    carve(W("uterus_cervix"), lumen)

    # vagina: two walls folded against each other; the cervix reaches into its top end
    v = W("vagina")
    dv, dc = g.sdf(v, 0.02), g.sdf(whole, 0.02)
    Xv = C.verts_np(v)
    lo, hi = Xv[Xv[:, 2] < Xv[:, 2].min() + 6 * MM].mean(0), Xv[Xv[:, 2] > Xv[:, 2].max() - 8 * MM].mean(0)
    d = (hi - lo) / np.linalg.norm(hi - lo)
    cs = slice_centres(Xv, (lo, d), 9)
    cz = cs[:, 2]
    yc = np.interp(g.z, cz, cs[:, 1]).astype(np.float32)
    xc = np.interp(g.z, cz, cs[:, 0]).astype(np.float32)
    along = (g.x - lo[0]) * d[0] + (g.y - lo[1]) * d[1] + (g.z - lo[2]) * d[2]
    folds = 0.55 * MM * np.sin(2 * np.pi * along / (3.6 * MM) + 0.6 * np.sin(g.x / (2.5 * MM)))
    cavity_v = dv + 3.4 * MM + folds
    hw = np.interp(g.z, cz, [np.ptp(Xv[np.abs(Xv[:, 2] - q) < 5 * MM][:, 0]) / 2 for q in cz]).astype(np.float32)
    slit = np.maximum(np.maximum(np.abs(g.y - yc) * abs(d[2]) - 0.9 * MM + folds * 0.6, np.abs(g.x - xc) - 0.62 * hw), along - 0.8 * np.linalg.norm(hi - lo))
    around_cervix = np.maximum(dv + 2.0 * MM, dc - 2.0 * MM)
    f = np.maximum(np.minimum(np.minimum(cavity_v, slit), around_cervix), -(dc - 0.05 * MM))
    lv = g.mesh(f, "L_vagina", 3800, smooth=1)
    carve(v, lv, [cervix])
    drop(cervix, whole, lumen, lining, lv)


def urinary_tract():
    names = ["hra:VH_F_fundus_of_urinary_bladder_dome", "hra:VH_F_fundus_of_urinary_bladder_base", "hra:VH_F_trigone_of_urinary_bladder"]
    b = solid_from_patches(names, "bladder_new", 0.7 * MM, 4, 3200)
    P, F = np_mesh(b)
    P = push_out(P, F, [AVOID["hip_l"], AVOID["hip_r"], AVOID["uterus"]], 0.2 * MM)
    C.set_verts(b, P)
    report["bladder_outer_cm3"] = round(volume(P, F) * 1e6, 1)
    C.replace_mesh(W("bladder"), b)
    b = W("bladder")
    g = Grid.around(np.vstack([C.verts_np(b), C.verts_np(W("urethra"))]), 0.45 * MM, pad=5 * MM)
    db = g.sdf(b, 0.02)
    lum = db + 3.0 * MM
    U = C.verts_np(W("urethra"))
    top, bot = U[U[:, 2] > U[:, 2].max() - 4 * MM].mean(0), U[U[:, 2] < U[:, 2].min() + 4 * MM].mean(0)
    d = (bot - top) / np.linalg.norm(bot - top)
    path = np.vstack([top - d * 14 * MM, top - d * 6 * MM, slice_centres(U, (top, d), 6), bot + d * 5 * MM])
    r = np.r_[3.0, 1.7, np.full(len(path) - 3, 1.15), 1.3] * MM
    canal = g.chain(path, r)
    holes = None
    for sd in ("L", "R"):
        q = ref("VH_F_ureteral_orifice_" + sd)
        ix = np.argmin(np.where(lum < -1.5 * MM, g.ball(q, 0), 1.0))
        i, j, k = np.unravel_index(ix, lum.shape)
        t = np.array([g.x[i, 0, 0], g.y[0, j, 0], g.z[0, 0, k]])
        c = g.capsule(q, t, 0.8 * MM, 1.0 * MM)
        holes = c if holes is None else np.minimum(holes, c)
    full = g.mesh(np.minimum(np.minimum(lum, canal), holes), "L_urinary", 2800, smooth=1)
    # the trigone: smooth triangular patch on the inside of the back wall, slightly raised
    t0 = W("bladder_trigone")
    dt = g.sdf(t0, 0.01)
    patch = np.maximum(np.maximum(dt - 4.5 * MM, lum - 1.2 * MM), -(lum + 0.45 * MM))
    tri = g.mesh(np.maximum(np.maximum(patch, -canal), -holes), "trigone_new", 900, smooth=2)
    set_parts(t0, [(*np_mesh(tri), OUTER)])
    carve(W("bladder"), full, [tri, C.clone(W("urethra"), "_ur")])
    carve(W("urethra"), full)
    drop(full, tri, W("_ur"))
    for sd in ("l", "r"):
        add_inner(f"ureter_{sd}", 0.75 * MM, LINING, 1000, 0.25 * MM)


def add_inner(sid, depth, tag, tris, h):
    """A layer at constant depth, for parts whose inside follows their outside."""
    o = W(sid)
    q = inner_offset(o, depth, "_inner", tris, h)
    if q is None:
        C.log(f"{sid}: too thin for an inner layer")
        return
    P, F = np_mesh(q)
    SOLID[sid] = C.clone(o, "_solid_" + sid)
    set_parts(o, [(*np_mesh(o), OUTER), (P, F[:, ::-1], tag)])
    drop(q)


def islands(P, F):
    lab = np.arange(len(P))
    while True:
        m = lab[F].min(1)
        new = lab.copy()
        for i in range(3):
            np.minimum.at(new, F[:, i], m)
        new = new[new]
        if (new == lab).all():
            return lab[F[:, 0]]
        lab = new


def shells(sid):
    """(outer, cavity) pieces of a mesh whose source already has an inner wall."""
    P, F = np_mesh(W(sid))
    isl = islands(P, F)
    pcs = []
    for k in np.unique(isl):
        p, f = pick(P, F, isl == k)
        pcs.append((p, f if volume(p, f) > 0 else f[:, ::-1]))  # the source winds both walls outwards
    out, inn = [], []
    for i, (p, f) in enumerate(pcs):
        inside = False
        for j, (q, h) in enumerate(pcs):
            if i == j or volume(q, h) < volume(p, f):
                continue
            t = new_obj("_t", q, h)
            tree, hits = C.bvh(t), 0
            for x in p[:: max(1, len(p) // 60)]:
                n, o = 0, Vector(x)
                while (r := tree.ray_cast(o, Vector((0.31, 0.17, 0.93))))[0] is not None:
                    n, o = n + 1, r[0] + Vector((0.31, 0.17, 0.93)) * 1e-6
                hits += n % 2
            drop(t)
            inside |= hits > 30
        (inn if inside else out).append((p, f[:, ::-1] if inside else f))
    return out, inn


def push_out(P, F, solids, gap):
    """Move a surface out of the solids it crosses. The shift is spread over the neighbourhood, so it makes a smooth dent."""
    trees = [C.bvh(s) for s in solids]
    E = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1), axis=0)
    deg = np.maximum(np.bincount(E.ravel(), minlength=len(P)), 1)[:, None]
    gap = np.broadcast_to(gap, len(P))
    P = P.copy()
    for it in range(14):
        D = np.zeros_like(P)
        for tree in trees:
            for i, p in enumerate(P):
                loc, n, _, d = tree.find_nearest(Vector(p), 0.02)
                if loc is not None and (h := (Vector(p) - loc).dot(n)) < gap[i]:
                    D[i] += np.array(n) * min(gap[i] - h, 0.002)
        if not D.any():
            break
        for _ in range(8):
            A = np.zeros_like(D)
            np.add.at(A, E[:, 0], D[E[:, 1]])
            np.add.at(A, E[:, 1], D[E[:, 0]])
            D = np.where(np.linalg.norm(D, axis=1, keepdims=True) > np.linalg.norm(A / deg, axis=1, keepdims=True), D, 0.9 * A / deg)
        P += D
    return P


def trim_intruders():
    """Ligaments, vessels, nerves and muscles are drawn running into the organs and bones they attach to. In a cut that
    would show as foreign tissue inside the organ, so the buried ends are removed."""
    structs = [s for s in C.load_structures() if s["kind"] == "mesh"]
    systems = {s["id"]: s["system"] for s in structs}
    thin = {s["id"] for s in structs if s.get("sheet") or "membrane" in s["id"]}
    box = lambda X: (X.min(0), X.max(0))  # noqa: E731
    trees = {k: C.bvh(o) for k, o in SOLID.items()}
    sb = {k: box(C.verts_np(o)) for k, o in SOLID.items()}
    n = {}
    for sid, system in systems.items():
        o = bpy.data.objects.get(sid)
        if o is None or system not in ("ligaments", "muscles", "arteries", "veins", "nerves") or o.data.attributes.get("inside"):
            continue
        st = C.stats(o)
        if st["nonmanifold"] or st["boundary"]:
            continue
        v0, n0 = volume(*np_mesh(o)), len(tris_of(o))
        tree = C.bvh(o)
        for k, sol in SOLID.items():
            if systems.get(k) in ("arteries", "veins"):
                continue
            lo, hi = box(C.verts_np(o))
            if (lo > sb[k][1]).any() or (hi < sb[k][0]).any() or not tree.overlap(trees[k]):
                continue
            t = C.clone(o, "_trim")
            m = t.modifiers.new("b", "BOOLEAN")
            m.operation, m.object, m.solver = "DIFFERENCE", sol, "MANIFOLD"
            C.apply_modifier(t, m)
            P, F = np_mesh(t)
            v = volume(P, F) if len(F) else 0
            if v < 0.35 * v0 or abs(v - volume(*np_mesh(o))) < 1e-10:  # mostly buried, or nothing to trim
                drop(t)
                continue
            C.replace_mesh(o, t)
            n.setdefault(sid, []).append(k)
        if sid in thin:
            continue
        if sid in n:  # back to the triangle count it had, unless that would tear it
            t = C.clone(o, "_dec")
            C.decimate(t, min(1.0, n0 / len(tris_of(t))))
            C.make_manifold(t)
            st = C.stats(t)
            if st["nonmanifold"] or st["boundary"]:
                drop(t)
            else:
                C.replace_mesh(o, t)
            for p in o.data.polygons:
                p.use_smooth = True
    C.log(f"trimmed where they run into an organ or bone: {n}")
    report["trimmed"] = n


def bowel():
    solids, lumens = {}, {}
    for sid in ("rectum", "sigmoid_colon", "small_intestine"):
        o = W(sid)
        P, F = np_mesh(o)
        isl = islands(P, F)
        gap = np.full(len(P), 0.5 * MM)
        for k in np.unique(isl):  # inner wall a little farther out than the outer one
            vs = np.unique(F[isl == k])
            big = abs(volume(*pick(P, F, isl == k)))
            others = [abs(volume(*pick(P, F, isl == j))) for j in np.unique(isl) if j != k]
            if others and big < max(others):
                gap[vs] = 1.6 * MM
        C.set_verts(o, push_out(P, F, [AVOID["uterus"]], gap))
    for sid in ("rectum", "sigmoid_colon"):
        out, inn = shells(sid)
        C.log(f"{sid}: outer {[round(volume(*q) * 1e6, 1) for q in out]} cavity {[round(volume(*q) * 1e6, 1) for q in inn]} cm3")
        solids[sid] = new_obj("_o_" + sid, *join_np([(*q, 0) for q in out])[:2])
        P, F, _ = join_np([(*q, 0) for q in inn])
        lumens[sid] = new_obj("_l_" + sid, P, F[:, ::-1])
    R, S = C.verts_np(lumens["rectum"]), C.verts_np(lumens["sigmoid_colon"])
    A = C.verts_np(W("anal_canal"))
    g = Grid.around(np.vstack([R, S, A]), 1.0 * MM, pad=8 * MM)
    dr, ds = g.sdf(lumens["rectum"], 0.02), g.sdf(lumens["sigmoid_colon"], 0.02)
    link = np.maximum(dr, ds) - 1.9 * MM  # cells close to both cavities: opens the false wall between the two parts
    # the source walls are about 1 mm: keep the cavity at least 0.7 mm inside the outer surface
    wall = np.minimum(g.sdf(solids["rectum"], 0.02), g.sdf(solids["sigmoid_colon"], 0.02)) + 0.7 * MM
    space = np.minimum(np.maximum(np.minimum(dr, ds), wall), link)
    top = R[R[:, 2] < R[:, 2].min() + 5 * MM].mean(0)
    dz = np.array([0, 0, -1.0])
    path = np.vstack([top + [0, 0, 6 * MM], top, slice_centres(A, (A.mean(0), dz), 5), A[A[:, 2] < A[:, 2].min() + 3 * MM].mean(0) + dz * 6 * MM])
    keep = np.r_[True, np.diff(path[:, 2]) < -0.5 * MM]
    path = path[keep]
    gc = Grid.around(np.vstack([A, path]), 0.4 * MM, pad=5 * MM)
    cx, cy = (np.interp(-gc.z, -path[:, 2], path[:, i]).astype(np.float32) for i in (0, 1))
    th = np.arctan2(gc.y - cy, gc.x - cx)
    canal = np.maximum(gc.chain(path, np.full(len(path), 3.0 * MM)) + 0.9 * MM * np.cos(8 * th), gc.z - path[0, 2])
    can = gc.mesh(canal, "L_anal", 1500, smooth=1)
    bowel_l = g.mesh(space, "L_bowel", 4600)
    boolean(bowel_l, "UNION", can)
    rect = C.clone(solids["rectum"], "_rect")
    for sid in ("rectum", "sigmoid_colon"):
        C.replace_mesh(W(sid), solids[sid])
        carve(W(sid), bowel_l)
    carve(W("anal_canal"), bowel_l, [rect])
    drop(rect, can, bowel_l, *lumens.values())
    out, inn = shells("small_intestine")
    C.log(f"small_intestine: outer {[round(volume(*q) * 1e6, 1) for q in out]} cavity {[round(volume(*q) * 1e6, 1) for q in inn]} cm3")
    set_parts(W("small_intestine"), [(*q, OUTER) for q in out] + [(*q, LINING) for q in inn])


def hip_bones():
    """The source hip bones are shells of compact bone; what they enclose is spongy bone."""
    for sd in ("l", "r"):
        ids = [f"{b}_{sd}" for b in ("ilium", "ischium", "pubis")]
        M = {i: np_mesh(W(i)) for i in ids}
        P, F, _ = join_np([(*M[i], 0) for i in ids])
        g = Grid.around(P, 0.8 * MM, pad=4 * MM)
        wall = C._dilate(surface_cells(g, P, F), 1)
        void = ~(outside(wall) | wall)
        near = C._dilate(void, 2)
        full = 0.5 - blur((~outside(wall)).astype(np.float32), 0.8)
        AVOID["hip_" + sd] = g.mesh(full * 4 * g.h, "_avoid_hip", 8000)
        SOLID["hip_" + sd] = g.mesh((0.5 - blur(void.astype(np.float32), 0.8)) * 4 * g.h, "_solid_hip", 6000)
        for i in ids:
            P, F = M[i]
            a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
            nn = np.cross(b - a, c - a)
            nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
            hit = np.zeros(len(F))
            for t in (1.2, 1.8, 2.6):
                ix = np.rint(((a + b + c) / 3 + nn * t * MM - g.lo) / g.h).astype(int)
                hit += near[ix[:, 0], ix[:, 1], ix[:, 2]]
            m = hit >= 2
            # majority of the neighbours, so no stray triangles stay behind
            for _ in range(4):
                sm = np.bincount(F.ravel(), np.repeat(m, 3), len(P)) / np.maximum(np.bincount(F.ravel(), minlength=len(P)), 1)
                m = sm[F].mean(1) > 0.5
            set_parts(W(i), [(*pick(P, F, ~m), OUTER), (*pick(P, F, m), CORE)])


def ovaries():
    for sd in ("l", "r"):
        o = W(f"ovary_{sd}")
        X = C.verts_np(o)
        g = Grid.around(X, 0.22 * MM, pad=1.5 * MM)
        do = g.sdf(o, 0.008)
        c = X.mean(0)
        V = np.linalg.svd(X - c, full_matrices=False)[2]
        V[0] *= np.sign(V[0][2])
        V[1] *= np.sign(V[1][1])
        m = 1 if sd == "l" else -1
        at = lambda p, q, r: c + (V[0] * p + V[1] * q + V[2] * r) * MM  # noqa: E731
        fol = [(at(7.0 * m, 0.6, 0), 2.7), (at(-1.5 * m, 2.5, 0.4), 1.35), (at(2.2 * m, -2.7, -0.4), 1.2), (at(-9.0 * m, 0.8, 0.5), 1.3),
               (at(2.6 * m, 2.7, 0.3), 0.9), (at(-0.8 * m, -2.9, 0.8), 0.8)]
        f = None
        for p, r in fol:
            b = g.ball(p, r * MM)
            f = b if f is None else np.minimum(f, b)
        f = np.maximum(f, do + 0.7 * MM)
        p = at(-5.2 * m, -0.7, 0)
        th = np.arctan2(g.z - p[2], g.y - p[1])
        lut = np.maximum(g.ball(p, 2.7 * MM) + 0.3 * MM * np.cos(9 * th) * np.cos((g.x - p[0]) / (0.6 * MM)), do + 0.7 * MM)
        med = np.maximum(np.maximum(do + 2.7 * MM, 0.4 * MM - f), 0.4 * MM - lut)
        parts = [(*np_mesh(o), OUTER)]
        SOLID[o.name] = C.clone(o, "_solid_" + o.name)
        for fld, tag, n in ((med, CORE, 500), (f, CORE2, 900), (lut, CORE3, 420)):
            fl = np.pad(fld[1:-1, 1:-1, 1:-1], 1, constant_values=g.h * 3)
            gr = vdb.FloatGrid(float(g.h * 3))
            gr.transform = g.tf()
            gr.copyFromArray(np.ascontiguousarray(np.clip(fl, -3 * g.h, 3 * g.h), dtype=np.float32))
            P, T, Q = gr.convertToPolygons(isovalue=0.0, adaptivity=0.0)
            q = new_obj("_f", P, list(np.asarray(T)) + list(np.asarray(Q)))
            C.make_manifold(q)
            k = len(tris_of(q))
            if k > n:
                C.decimate(q, n / k)
                C.make_manifold(q)
            P, F = np_mesh(q)
            if volume(P, F) > 0:
                F = F[:, ::-1]
            parts.append((P, F, tag))
            drop(q)
        set_parts(o, parts)


def kidneys():
    for sd in ("l", "r"):
        o = W(f"kidney_{sd}")
        P, F = np_mesh(o)
        g = Grid.around(P, 1.0 * MM, pad=16 * MM)
        wall = ball_grow(surface_cells(g, P, F), 11)  # wide enough to bridge the opening on the inner side
        out = outside(wall)
        solid = ~ball_grow(out, 11)
        k = g.mesh((0.5 - blur(solid.astype(np.float32), 1.5)) * 4 * g.h, "kidney_new", 2600, smooth=4)
        X = C.verts_np(k)
        g = Grid.around(X, 0.7 * MM, pad=3 * MM)
        dk = g.sdf(k, 0.03)
        c = X.mean(0)
        L = np.linalg.svd(X - c, full_matrices=False)[2][0]
        L *= np.sign(L[2])
        med = np.array([-1.0 if sd == "l" else 1.0, 0, 0])
        med -= L * (med @ L)
        med /= np.linalg.norm(med)
        ap = np.cross(L, med)
        u, v, w = ((g.x - c[0]) * q[0] + (g.y - c[1]) * q[1] + (g.z - c[2]) * q[2] for q in (L, med, ap))
        hl = np.ptp((X - c) @ L) / 2
        reach = ((X - c) @ med).max()
        r = np.sqrt((u / (0.52 * hl)) ** 2 + ((v - 0.55 * reach) / (0.62 * reach)) ** 2 + (w / (0.42 * reach)) ** 2)
        sinus = np.maximum((r - 1) * 0.42 * reach, dk + 2.0 * MM)
        ang = np.arctan2(u / hl * reach, -(v - 0.55 * reach))
        pyr = np.minimum(np.cos(ang * 9) + 0.35, np.cos(w / (6.0 * MM)) + 0.3)
        medulla = np.maximum(np.maximum(dk + 6.5 * MM, 1.8 * MM - sinus), -pyr * 5 * MM)
        parts = [(*np_mesh(k), OUTER)]
        for fld, tag, n in ((medulla, CORE, 1500), (sinus, CORE2, 500)):
            fl = blur(np.pad(fld[1:-1, 1:-1, 1:-1], 1, constant_values=g.h * 3).clip(-3 * g.h, 3 * g.h), 0.8)
            gr = vdb.FloatGrid(float(g.h * 3))
            gr.transform = g.tf()
            gr.copyFromArray(np.ascontiguousarray(fl, dtype=np.float32))
            p, T, Q = gr.convertToPolygons(isovalue=0.0, adaptivity=0.0)
            q = new_obj("_k", p, list(np.asarray(T)) + list(np.asarray(Q)))
            C.make_manifold(q)
            C.decimate(q, min(1.0, n / max(1, len(tris_of(q)))))
            C.make_manifold(q)
            p, f = np_mesh(q)
            if volume(p, f) > 0:
                f = f[:, ::-1]
            parts.append((p, f, tag))
            drop(q)
        SOLID[o.name] = C.clone(k, "_solid_" + o.name)
        set_parts(o, parts)
        drop(k)


def main():
    C.open_blend("40_clean.blend")
    hip_bones()
    genital_tract()
    urinary_tract()
    bowel()
    ovaries()
    kidneys()
    for sid, d, n, h in (("sacrum", 1.7, 2600, 0.7), ("coccyx", 1.2, 260, 0.5), ("vertebra_l5", 1.7, 900, 0.7),
                         ("femur_l", 2.6, 700, 0.9), ("femur_r", 2.6, 700, 0.9), ("disc_l5_s1", 4.5, 300, 0.7)):
        add_inner(sid, d * MM, CORE, n, h * MM)
    for sd in ("l", "r"):
        for part, n in (("isthmus", 160), ("ampulla", 500), ("infundibulum", 160)):
            add_inner(f"fallopian_tube_{sd}_{part}", 0.62 * MM, LINING, n, 0.16 * MM)
        for v, t in (("common_iliac_artery", 1.3), ("external_iliac_artery", 1.2), ("internal_iliac_artery", 1.0),
                     ("common_iliac_vein", 0.8), ("external_iliac_vein", 0.8), ("internal_iliac_vein", 0.7)):
            add_inner(f"{v}_{sd}", t * MM, CORE, 200, 0.4 * MM)
    for v, t in (("aorta_terminal", 1.6), ("aortic_bifurcation", 1.6), ("ivc_terminal", 1.0)):
        add_inner(v, t * MM, CORE, 260, 0.5 * MM)
    trim_intruders()
    for o in [*SOLID.values(), *AVOID.values()]:
        bpy.data.objects.remove(o, do_unlink=True)
    vol = {k: round(volume(*np_mesh(W(k))) * 1e6, 1) for k in ("uterus_fundus", "uterus_body", "uterus_cervix", "bladder", "kidney_l", "kidney_r")}
    C.log(f"tissue volume cm3 {vol}; bladder outer {report['bladder_outer_cm3']}")
    C.write_json(os.path.join(C.BUILD, "insides.json"), report)
    C.save_blend("45_insides.blend")


main()
