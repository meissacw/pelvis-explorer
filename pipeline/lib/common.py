"""Shared helpers for the Blender stages (run inside Blender's Python)."""
import json
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
PIPE = os.path.dirname(HERE)
PROJECT = os.path.dirname(PIPE)
RAW = os.path.join(PROJECT, "data", "raw")
BUILD = os.path.join(PIPE, "build")
OUT = os.path.join(PIPE, "out")
CONFIG = os.path.join(PIPE, "config")
sys.path.insert(0, HERE)
import miniyaml  # noqa: E402

LAYER_BY_SYSTEM = {"bones": 5, "ligaments": 2, "muscles": 2, "reproductive": 3, "urinary": 3,
                   "digestive": 3, "arteries": 4, "veins": 4, "nerves": 4}
FIDELITY_BY_SOURCE = {"hra": "atlas", "zanatomy": "fitted", "project": "modelled"}
SIDE_WORD = {"l": "left", "r": "right"}


# ----------------------------------------------------------------------------- config
def _fill(v, s):
    """Expand side placeholders: {s}->l/r, {S}->L/R, {side}->left/right."""
    if isinstance(v, str):
        return v.replace("{s}", s).replace("{S}", s.upper()).replace("{side}", SIDE_WORD.get(s, s))
    if isinstance(v, list):
        return [_fill(x, s) for x in v]
    if isinstance(v, dict):
        return {k: _fill(x, s) for k, x in v.items()}
    return v


def _expand(items):
    out = []
    for it in items:
        sides = it.get("sides")
        if sides:
            for s in sides:
                d = {k: _fill(v, s) for k, v in it.items() if k != "sides"}
                d["_side"] = s
                out.append(d)
        else:
            out.append(dict(it))
    return out


def load_structures():
    cfg = miniyaml.load(os.path.join(CONFIG, "structures.yaml"))
    res = []
    for it in _expand(cfg["structures"]):
        sid = it["id"]
        kind = it.get("kind", "mesh")
        side = it.get("side") or SIDE_WORD.get(it.get("_side"), None)
        if side is None:
            side = "left" if sid.endswith("_l") else "right" if sid.endswith("_r") else "midline"
        if "hra" in it:
            source = "hra"
        elif "za" in it:
            source = "zanatomy"
        elif "model" in it:
            source = "project"
        else:
            source = it.get("source")
        system = it["system"]
        d = dict(it)
        d.update(id=sid, kind=kind, side=side, source=source, system=system,
                 layer=it.get("layer", LAYER_BY_SYSTEM[system]),
                 level=it.get("level", "core"), defaultState=it.get("defaultState", "shown"),
                 fidelity=FIDELITY_BY_SOURCE.get(source) if kind == "mesh" else None)
        res.append(d)
    ids = [r["id"] for r in res]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        raise ValueError(f"duplicate ids in structures.yaml: {sorted(dup)}")
    return res


def load_anchor_defs():
    return _expand(miniyaml.load(os.path.join(CONFIG, "anchors.yaml"))["anchors"])


# ----------------------------------------------------------------------------- scene io
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def open_blend(name):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, name))


def save_blend(name):
    os.makedirs(BUILD, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backups
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, name), compress=False)


def coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def move_to(o, cname):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    coll(cname).objects.link(o)


def import_file(path):
    before = set(bpy.data.objects)
    if path.lower().endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def bake(o):
    """Bake world transform into a private mesh copy; leave the object unparented at identity."""
    mw = o.matrix_world.copy()
    me = o.data.copy()
    me.transform(mw)
    o.data = me
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    return o


def new_obj(name, verts, faces, cname="work"):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [list(map(int, f)) for f in faces])
    me.validate(clean_customdata=True)
    me.update()
    o = bpy.data.objects.new(name, me)
    coll(cname).objects.link(o)
    return o


def verts_np(o):
    n = len(o.data.vertices)
    a = np.empty(n * 3, dtype=np.float64)
    o.data.vertices.foreach_get("co", a)
    return a.reshape(n, 3)


def set_verts(o, X):
    o.data.vertices.foreach_set("co", np.asarray(X, dtype=np.float32).ravel())
    o.data.update()


def join(objs, name, cname="work"):
    bm = bmesh.new()
    for o in objs:
        bm.from_mesh(o.data)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll(cname).objects.link(o)
    return o


def stats(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    nm = sum(1 for e in bm.edges if not e.is_manifold)
    bd = sum(1 for e in bm.edges if e.is_boundary)
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    bm.free()
    return {"nonmanifold": nm, "boundary": bd, "tris": tris}


def bvh(objs):
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    vs, fs, off = [], [], 0
    for o in objs:
        vs.extend(v.co.copy() for v in o.data.vertices)
        fs.extend([i + off for i in p.vertices] for p in o.data.polygons)
        off += len(o.data.vertices)
    return BVHTree.FromPolygons(vs, fs)


def nearest_dists(X, tree):
    return np.array([tree.find_nearest(Vector(x))[3] for x in X])


def apply_modifier(o, mod):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.remove(mod)
    old = o.data
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def voxel_remesh(o, size):
    m = o.modifiers.new("remesh", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = size
    m.adaptivity = 0.0
    apply_modifier(o, m)


def decimate(o, ratio):
    if ratio >= 1.0:
        return
    m = o.modifiers.new("dec", "DECIMATE")
    m.decimate_type = "COLLAPSE"
    m.ratio = max(ratio, 0.0)
    m.use_collapse_triangulate = True
    apply_modifier(o, m)


def smooth(o, iterations, factor=0.5):
    m = o.modifiers.new("sm", "SMOOTH")
    m.iterations = iterations
    m.factor = factor
    apply_modifier(o, m)


def clip_box(o, lo, hi, fill=True):
    """Delete geometry outside an axis-aligned box (HRA coords); cap the cut openings."""
    lo = [(-1e9 if v is None else v) for v in lo]
    hi = [(1e9 if v is None else v) for v in hi]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for axis in range(3):
        for val, keep_pos in ((lo[axis], True), (hi[axis], False)):
            if abs(val) >= 1e8:
                continue
            co = [0, 0, 0]
            co[axis] = val
            no = [0, 0, 0]
            no[axis] = 1.0
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            r = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-7, plane_co=co, plane_no=no,
                                       clear_inner=keep_pos, clear_outer=not keep_pos)
            if fill:
                cut = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
                if cut:
                    bmesh.ops.holes_fill(bm, edges=cut, sides=0)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def make_manifold(o):
    """Cheap clean-up: merge doubles, drop loose/degenerate geometry, fill holes, consistent normals."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    # delete faces on non-manifold edges with >2 faces, then fill the holes left behind
    bad = {f for e in bm.edges if len(e.link_faces) > 2 for f in e.link_faces}
    if bad:
        bmesh.ops.delete(bm, geom=list(bad), context="FACES")
    for _ in range(2):
        bd = [e for e in bm.edges if e.is_boundary]
        if not bd:
            break
        bmesh.ops.holes_fill(bm, edges=bd, sides=0)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.validate(clean_customdata=True)
    o.data.update()


def keep_largest_part(o):
    """Drop disconnected fragments smaller than 2 % of the largest island (decimation/remesh crumbs)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    seen, islands = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        islands.append(isl)
    if len(islands) > 1:
        big = max(len(i) for i in islands)
        drop = [f for i in islands if len(i) < 0.02 * big for f in i]
        if drop:
            bmesh.ops.delete(bm, geom=drop, context="FACES")
            loose = [v for v in bm.verts if not v.link_faces]
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def area(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    a = sum(f.calc_area() for f in bm.faces)
    bm.free()
    return a


def fill_holes(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bd = [e for e in bm.edges if e.is_boundary]
    if bd:
        bmesh.ops.holes_fill(bm, edges=bd, sides=0)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def solidify(o, thickness):
    m = o.modifiers.new("solid", "SOLIDIFY")
    m.thickness = thickness
    m.offset = 0.0
    apply_modifier(o, m)


def clone(o, name="_tmp"):
    n = o.copy()
    n.data = o.data.copy()
    n.name = name
    coll("work").objects.link(n)
    return n


def replace_mesh(dst, src):
    old = dst.data
    dst.data = src.data
    bpy.data.objects.remove(src, do_unlink=True)
    if old.users == 0:
        bpy.data.meshes.remove(old)


def _column_hits(tree, origin, axis_vec, length, merge):
    """All surface crossings along a ray; hits closer than `merge` are treated as one (duplicate patches)."""
    hits, o = [], Vector(origin)
    travelled = 0.0
    while travelled < length:
        loc, nrm, idx, dist = tree.ray_cast(o, axis_vec, length - travelled)
        if loc is None:
            break
        t = travelled + dist
        if not hits or t - hits[-1] > merge:
            hits.append(t)
        travelled = t + 1e-5
        o = loc + axis_vec * 1e-5
    return hits


def _shift_or(v, fn):
    out = v.copy()
    for ax in range(3):
        for d in (1, -1):
            sh = np.roll(v, d, axis=ax)
            idx = [slice(None)] * 3
            idx[ax] = 0 if d == 1 else -1
            sh[tuple(idx)] = fn
            out = (out | sh) if fn is False else (out & sh)
    return out


def _dilate(v, n):
    for _ in range(n):
        v = _shift_or(v, False)
    return v


def _erode(v, n):
    for _ in range(n):
        v = _shift_or(v, True)
    return v


def voxel_fill(o, voxel=0.0008, merge=0.0006, smooth_iter=10, close=2, open_=1):
    """Rebuild a closed solid from a set of open / overlapping surface patches (HRA organ sub-parts).

    Inside/outside is decided per voxel by ray-crossing parity along X, Y and Z (majority of the three),
    with near-duplicate crossings merged; the voxel boundary is then remeshed and smoothed."""
    X = verts_np(o)
    lo, hi = X.min(0) - 2 * voxel, X.max(0) + 2 * voxel
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    tree = bvh(o)
    occ = np.zeros((3,) + tuple(n), dtype=bool)
    for ax in range(3):
        a1, a2 = [i for i in range(3) if i != ax]
        dirv = Vector([1.0 if i == ax else 0.0 for i in range(3)])
        length = (hi[ax] - lo[ax]) + voxel
        centres = lo[ax] + (np.arange(n[ax]) + 0.0) * voxel
        for i in range(n[a1]):
            for j in range(n[a2]):
                org = np.zeros(3)
                org[a1] = lo[a1] + i * voxel
                org[a2] = lo[a2] + j * voxel
                org[ax] = lo[ax] - voxel / 2
                hits = _column_hits(tree, org, dirv, length, merge)
                if len(hits) < 2:
                    continue
                t = centres - (lo[ax] - voxel / 2)
                inside = (np.searchsorted(np.array(hits), t) % 2) == 1
                idx = [slice(None)] * 3
                idx[a1], idx[a2] = i, j
                occ[ax][tuple(idx)] = inside
    vol = occ.sum(0) >= 2
    # morphological closing (fills parity pits) then opening (drops thin flaps left by open patches)
    vol = _erode(_dilate(vol, close), close)
    vol = _dilate(_erode(vol, open_), open_)
    # boundary faces of occupied voxels
    verts, faces, vid = [], [], {}

    def v(i, j, k):
        key = (i, j, k)
        if key not in vid:
            vid[key] = len(verts)
            verts.append(lo + np.array(key) * voxel - voxel / 2)
        return vid[key]

    pad = np.pad(vol, 1)
    for ax in range(3):
        for sgn in (1, -1):
            sh = np.roll(pad, -sgn, axis=ax)
            faces_at = np.argwhere(pad & ~sh)
            for c in faces_at:
                i, j, k = c - 1
                base = [i, j, k]
                base[ax] += 1 if sgn > 0 else 0
                a1, a2 = [q for q in range(3) if q != ax]
                quad = []
                for d1, d2 in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    q = list(base)
                    q[a1] += d1
                    q[a2] += d2
                    quad.append(v(*q))
                faces.append(quad if sgn > 0 else quad[::-1])
    me = bpy.data.meshes.new(o.name + "_vf")
    me.from_pydata([tuple(p) for p in verts], [], faces)
    me.update()
    old = o.data
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    make_manifold(o)
    voxel_remesh(o, voxel)
    smooth(o, smooth_iter, 0.5)
    make_manifold(o)
    return int(vol.sum())


def repair_closed(o, mode="auto", voxel=0.0006, shell=0.0012):
    """Make an open source mesh watertight while keeping its shape. Returns the method used.

    auto:     fill the open ends (vessel/organ tubes) -> accept if closed and the area is kept;
              else voxel remesh -> accept if the area is kept; else thicken (solidify) then remesh.
    remesh:   voxel remesh (overlapping patches that must fuse into one shell).
    solidify: thin sheet -> thicken to `shell` then remesh.
    voxelfill: patches that together bound a volume (bladder, uterus) -> parity voxel fill."""
    if mode == "voxelfill":
        voxel_fill(o, max(voxel, 0.0007))
        return "voxelfill"
    a0 = area(o)

    def ok(t):
        st = stats(t)
        return st["nonmanifold"] == 0 and st["boundary"] == 0 and area(t) > 0.6 * a0

    if mode == "auto":
        t = clone(o)
        fill_holes(t)
        make_manifold(t)
        if ok(t):
            replace_mesh(o, t)
            return "fill"
        bpy.data.objects.remove(t, do_unlink=True)
    if mode in ("auto", "remesh"):
        t = clone(o)
        voxel_remesh(t, voxel)
        make_manifold(t)
        if ok(t) or mode == "remesh":
            replace_mesh(o, t)
            return "remesh"
        bpy.data.objects.remove(t, do_unlink=True)
    t = clone(o)
    solidify(t, shell)
    voxel_remesh(t, min(voxel, shell / 2.5))
    make_manifold(t)
    replace_mesh(o, t)
    return "solidify+remesh"


def outward_normals(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


# ----------------------------------------------------------------------------- procedural shapes
def catmull(points, per_seg=8):
    P = np.asarray(points, dtype=float)
    if len(P) == 2:
        t = np.linspace(0, 1, per_seg + 1)[:, None]
        return P[0] * (1 - t) + P[1] * t
    ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for t in np.linspace(0, 1, per_seg, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(P[-1])
    return np.array(out)


def _interp(vals, n):
    vals = np.atleast_1d(np.asarray(vals, dtype=float))
    if vals.size == 1:
        return np.full(n, float(vals[0]))
    return np.interp(np.linspace(0, 1, n), np.linspace(0, 1, vals.size), vals)


def tube_frames(points, radius, flat=1.0, thin=None, per_seg=8):
    """Sample a Catmull-Rom path; return centres C, major radius R, flat ratio F, major axis B, minor axis N, tangent T."""
    Cp = catmull(points, per_seg)
    n = len(Cp)
    R = _interp(radius, n)
    F = _interp(flat, n)
    T = np.gradient(Cp, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None] + 1e-12
    ref = np.array(thin if thin is not None else [0.0, 0.0, 1.0], dtype=float)
    B, N = np.zeros((n, 3)), np.zeros((n, 3))
    prevN = None
    for i in range(n):
        t = T[i]
        nvec = ref - t * np.dot(ref, t)
        if np.linalg.norm(nvec) < 1e-6:
            nvec = prevN if prevN is not None else np.cross(t, [1.0, 0.0, 0.0])
        nvec = nvec / np.linalg.norm(nvec)
        if prevN is not None and np.dot(nvec, prevN) < 0 and thin is None:
            nvec = -nvec
        prevN = nvec
        N[i] = nvec
        B[i] = np.cross(t, nvec)
    return Cp, R, F, B, N, T


def tube(points, radius, flat=1.0, thin=None, ring=10, per_seg=8, round_caps=True):
    """Closed tube along a Catmull-Rom path (watertight by construction).

    radius: scalar or list (interpolated along the path); flat: minor/major ratio of the cross-section;
    thin: direction the minor axis follows (projected perpendicular to the path)."""
    Cp, R, F, B, N, T = tube_frames(points, radius, flat, thin, per_seg)
    n = len(Cp)
    verts, faces = [], []
    for i in range(n):
        for k in range(ring):
            a = 2 * math.pi * k / ring
            verts.append(Cp[i] + R[i] * (math.cos(a) * B[i] + F[i] * math.sin(a) * N[i]))
    for i in range(n - 1):
        for k in range(ring):
            a, b2 = i * ring + k, i * ring + (k + 1) % ring
            faces.append([a, b2, b2 + ring, a + ring])
    for end, sgn in ((0, -1), (n - 1, 1)):
        tip = Cp[end] + sgn * T[end] * (R[end] * F[end] * (0.8 if round_caps else 0.0) + 1e-5)
        ti = len(verts)
        verts.append(tip)
        base = end * ring
        for k in range(ring):
            a, b2 = base + k, base + (k + 1) % ring
            faces.append([a, b2, ti] if sgn > 0 else [b2, a, ti])
    return np.array(verts), faces


def slab(points, thickness):
    """Closed thin prism from a (roughly planar) closed polygon."""
    P = np.asarray(points, float)
    c = P.mean(0)
    _, _, vt = np.linalg.svd(P - c)
    nrm = vt[2]
    if nrm[2] < 0:
        nrm = -nrm
    top, bot = P + nrm * thickness / 2, P - nrm * thickness / 2
    n = len(P)
    verts = list(top) + list(bot) + [c + nrm * thickness / 2, c - nrm * thickness / 2]
    ct, cb = 2 * n, 2 * n + 1
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append([ct, i, j])
        faces.append([cb, n + j, n + i])
        faces.append([i, n + i, n + j, j])
    return np.array(verts), faces


def ellipsoid(center, radii, rot=None, seg=16, rings=10):
    verts, faces = [], []
    for i in range(1, rings):
        th = math.pi * i / rings
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            verts.append([math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)])
    top, bot = len(verts), len(verts) + 1
    verts += [[0, 0, 1], [0, 0, -1]]
    for i in range(rings - 2):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            faces.append([a, b, b + seg, a + seg])
    for j in range(seg):
        faces.append([top, (j + 1) % seg, j])
        last = (rings - 2) * seg
        faces.append([bot, last + j, last + (j + 1) % seg])
    V = np.array(verts) * np.asarray(radii, dtype=float)
    if rot is not None:
        V = V @ np.asarray(rot, dtype=float).T
    return V + np.asarray(center, dtype=float), faces


def frame(x_axis, z_hint=(0, 0, 1)):
    """Rotation matrix whose columns are (x, y, z) with x along x_axis."""
    x = np.asarray(x_axis, float)
    x /= np.linalg.norm(x)
    z = np.asarray(z_hint, float)
    z = z - x * np.dot(z, x)
    z /= np.linalg.norm(z)
    y = np.cross(z, x)
    return np.column_stack([x, y, z])


# ----------------------------------------------------------------------------- misc
def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def log(*a):
    print("[pipeline]", *a, flush=True)
