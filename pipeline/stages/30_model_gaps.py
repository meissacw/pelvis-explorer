"""Stage 30 — build the project-modelled structures (fidelity "modelled") from named anchors, then
open the pelvic-floor hiatus around the modelled vagina / urethra / anal canal (soft-tissue correction of
the male-derived levator ani).  Output: build/30_model.blend, build/model.json"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import common as C  # noqa: E402

class Anchors:
    def __init__(self, defs, midline):
        self.mid = midline
        self.defs = {d["name"]: d for d in defs}
        self.cache = {}
        self.vcache = {}

    def _verts(self, name):
        if name not in self.vcache:
            o = bpy.data.objects.get(name)
            if o is None:
                raise KeyError(f"anchor source object not found: {name}")
            self.vcache[name] = C.verts_np(o)
        return self.vcache[name]

    def lat(self, v, side):
        """lateral-positive vector -> world vector for the side."""
        v = np.array(v, dtype=float)
        if side == "r":
            v[0] = -v[0]
        return v

    def point(self, p, side):
        """inline point: lateral offset (sided) or absolute (midline)."""
        p = np.array(p, dtype=float)
        if side in ("l", "r"):
            p[0] = self.mid + (p[0] if side == "l" else -p[0])
        return p

    def get(self, name):
        if name in self.cache:
            return self.cache[name]
        d = self.defs.get(name)
        if d is None:
            raise KeyError(f"unknown anchor {name}")
        side = d.get("_side")
        if "at" in d:
            p = self.point(d["at"], side)
        elif "lerp" in d:
            a, b, t = d["lerp"]
            p = (1 - t) * self.get(a) + t * self.get(b)
        else:
            X = np.vstack([self._verts(n) for n in d["of"]])
            if side in ("l", "r"):
                if d.get("split"):  # one source mesh spanning both sides: keep this side's half
                    X = X[(X[:, 0] - self.mid) * (1 if side == "l" else -1) > 0]
            for key in ("slab", "slab2"):
                if key in d:
                    ax, val, half = d[key]
                    if ax == "xlat":
                        coord = (X[:, 0] - self.mid) * (1 if side != "r" else -1)
                    else:
                        coord = X[:, "xyz".index(ax)]
                    X = X[np.abs(coord - val) <= half]
            if len(X) == 0:
                raise ValueError(f"anchor {name}: no vertices in slab")
            if "dir" in d:
                dv = self.lat(d["dir"], side)
                dv /= np.linalg.norm(dv)
                pr = X @ dv
                p = X[pr >= pr.max() - 0.0015].mean(0)
            else:
                p = X.mean(0)
        if "offset" in d:
            p = p + self.lat(d["offset"], side)
        self.cache[name] = p
        return p

    def resolve(self, item, side):
        if isinstance(item, str):
            return self.get(item)
        return self.point(item, side)


def build(s, A):
    side = s.get("_side")
    off = A.lat(s.get("offset", [0, 0, 0]), side)
    thin = A.lat(s["thin"], side) if "thin" in s else None
    m = s["model"]
    meta = {}
    if m == "tube":
        pts = np.array([A.resolve(p, side) for p in s["path"]]) + off
        V, F = C.tube(pts, s["radius"], s.get("flat", 1.0), thin, ring=s.get("ring", 12))
        meta = {"path": pts.tolist(), "radius": s["radius"], "flat": s.get("flat", 1.0),
                "thin": None if thin is None else thin.tolist()}
    elif m == "tubes":
        V, F = np.zeros((0, 3)), []
        for path in s["paths"]:
            pts = np.array([A.resolve(p, side) for p in path]) + off
            v, f = C.tube(pts, s["radius"], s.get("flat", 1.0), thin, ring=s.get("ring", 8))
            F += [[i + len(V) for i in face] for face in f]
            V = np.vstack([V, v])
    elif m == "ellipsoid":
        V, F = C.ellipsoid(A.resolve(s["center"], side) + off, s["radii"])
    elif m == "slab":
        pts = np.array([A.resolve(p, side) for p in s["outline"]]) + off
        V, F = C.slab(pts, s["thickness"])
    else:
        raise ValueError(f"{s['id']}: unknown model {m}")
    o = C.new_obj(s["id"], V, F, "work")
    o["sid"] = s["id"]
    o["source"] = "project"
    return o, meta


def push_out(muscle, meta, margin):
    """Monotonic radial push of muscle vertices out of an (elliptic) tube: r' = r + exp(-r^2) in units of the
    tube's cross-section — vertices on the centre line land on the surface, nothing folds over."""
    Cp, R, F, B, N, T = C.tube_frames(meta["path"], meta["radius"], meta["flat"], meta["thin"], per_seg=24)
    X = C.verts_np(muscle)
    moved, inside_before = 0, 0
    for vi, x in enumerate(X):
        d = np.linalg.norm(Cp - x, axis=1)
        i = int(d.argmin())
        v = x - Cp[i]
        along = v @ T[i]
        if (i == 0 and along < 0) or (i == len(Cp) - 1 and along > 0):
            continue
        a, b = v @ B[i], v @ N[i]
        Ra, Rb = R[i] + margin, R[i] * F[i] + margin
        r = np.hypot(a / Ra, b / Rb)
        if r > 2.5:
            continue
        if r < 1:
            inside_before += 1
        if r < 1e-6:
            a, b, r = Ra * 1e-3, 0.0, 1e-3
        k = (r + np.exp(-r * r)) / r
        X[vi] = Cp[i] + along * T[i] + (a * k) * B[i] + (b * k) * N[i]
        moved += 1
    C.set_verts(muscle, X)
    return moved, inside_before


def main():
    C.open_blend("20_fit.blend")
    acfg = C.miniyaml.load(os.path.join(C.CONFIG, "anchors.yaml"))
    A = Anchors(C.load_anchor_defs(), acfg["midline"])
    structs = C.load_structures()
    metas, report = {}, {"anchors": {}, "push": {}}
    for s in structs:
        if s["kind"] != "mesh" or s["source"] != "project":
            continue
        o, meta = build(s, A)
        metas[s["id"]] = meta
        C.log(f"modelled {s['id']}: {len(o.data.vertices)} verts")
    for s in structs:
        if s.get("push"):
            p = s["push"]
            for t in p["targets"]:
                mv, ib = push_out(bpy.data.objects[t], metas[s["id"]], p["margin"])
                report["push"][f"{s['id']}->{t}"] = {"moved_verts": mv, "inside_before": ib}
                C.log(f"push {t} out of {s['id']}: moved {mv}, inside before {ib}")
    report["anchors"] = {k: np.round(v, 4).tolist() for k, v in A.cache.items()}
    report["tubes"] = metas
    C.write_json(os.path.join(C.BUILD, "model.json"), report)
    C.save_blend("30_model.blend")


main()
