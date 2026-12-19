"""Stage 20 — warp male Z-Anatomy parts onto the female HRA pelvis.

Method (no hand-picked landmarks):
  1. bounding-box initialisation,
  2. symmetric affine ICP (40 iterations, 10 % outlier trimming) Z hip bones+sacrum+coccyx -> HRA compact bone,
  3. thin-plate spline (3-D biharmonic kernel) on ~250 farthest-point-sampled correspondences (< 15 mm),
  4. the same warp is applied to every Z-Anatomy structure,
  5. rigid corrections: femoral head re-seated in the HRA acetabulum; L5 body set on the HRA lumbosacral disc.
fitError (mm) per structure = mean residual of the bone warp within 20 mm of that structure.
Output: build/20_fit.blend, build/fit.json"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.kdtree import KDTree  # noqa: E402
import common as C  # noqa: E402

SRC = ["za:Hip bone.l", "za:Hip bone.r", "za:Sacrum", "za:Coccyx"]
TGT = ["hra:VH_F_ilium_compact_bone_L", "hra:VH_F_ilium_compact_bone_R", "hra:VH_F_ischium_compact_bone_L",
       "hra:VH_F_ischium_compact_bone_R", "hra:VH_F_pubis_compact_bone_L", "hra:VH_F_pubis_compact_bone_R",
       "hra:VH_F_sacrum", "hra:VH_F_coccyx"]


def affine_apply(A, X):
    return X @ A[:3, :3].T + A[:3, 3]


def fit_affine(P, T, tree, rng):
    Ps = P[rng.choice(len(P), min(6000, len(P)), replace=False)]
    Ts = T[rng.choice(len(T), min(6000, len(T)), replace=False)]
    smin, smax, tmin, tmax = P.min(0), P.max(0), T.min(0), T.max(0)
    sc = (tmax - tmin) / (smax - smin)
    A = np.eye(4)
    A[:3, :3] = np.diag(sc)
    A[:3, 3] = (tmin + tmax) / 2 - sc * (smin + smax) / 2
    for _ in range(40):
        X = affine_apply(A, Ps)
        Y = np.array([tuple(tree.find_nearest(Vector(x))[0]) for x in X])
        kd = KDTree(len(X))
        for i, x in enumerate(X):
            kd.insert(Vector(x), i)
        kd.balance()
        idx = np.array([kd.find(Vector(t))[1] for t in Ts])
        src = np.vstack([Ps, Ps[idx]])
        dst = np.vstack([Y, Ts])
        r = np.linalg.norm(affine_apply(A, src) - dst, axis=1)
        keep = r < np.percentile(r, 90)
        S1 = np.hstack([src[keep], np.ones((keep.sum(), 1))])
        M, *_ = np.linalg.lstsq(S1, dst[keep], rcond=None)
        A = np.eye(4)
        A[:3, :3] = M[:3].T
        A[:3, 3] = M[3]
    return A


def fps(X, k):
    idx = [0]
    d = np.linalg.norm(X - X[0], axis=1)
    for _ in range(k - 1):
        i = int(d.argmax())
        idx.append(i)
        d = np.minimum(d, np.linalg.norm(X - X[i], axis=1))
    return np.array(idx)


class Warp:
    def __init__(self, A, ctrl, W):
        self.A, self.ctrl, self.W = A, ctrl, W

    def __call__(self, X):
        XA = affine_apply(self.A, X)
        out = np.empty_like(XA)
        n = len(self.ctrl)
        for s in range(0, len(XA), 20000):  # chunked to bound memory
            Xs = XA[s:s + 20000]
            K = np.linalg.norm(Xs[:, None] - self.ctrl[None], axis=2)
            out[s:s + 20000] = Xs + K @ self.W[:n] + np.hstack([np.ones((len(Xs), 1)), Xs]) @ self.W[n:]
        return out


def fit_tps(P, A, tree):
    XA = affine_apply(A, P)
    Cc = XA[fps(XA, 250)]
    Y = np.array([tuple(tree.find_nearest(Vector(x))[0]) for x in Cc])
    ok = np.linalg.norm(Y - Cc, axis=1) < 0.015
    Cc, Y = Cc[ok], Y[ok]
    n = len(Cc)
    K = np.linalg.norm(Cc[:, None] - Cc[None], axis=2)
    Pm = np.hstack([np.ones((n, 1)), Cc])
    L = np.zeros((n + 4, n + 4))
    L[:n, :n] = K + 1e-4 * np.eye(n)
    L[:n, n:] = Pm
    L[n:, :n] = Pm.T
    rhs = np.zeros((n + 4, 3))
    rhs[:n] = Y - Cc
    return Warp(A, Cc, np.linalg.solve(L, rhs))


def sphere_fit(X):
    Aa = np.hstack([2 * X, np.ones((len(X), 1))])
    b = (X ** 2).sum(1)
    c, *_ = np.linalg.lstsq(Aa, b, rcond=None)
    ctr = c[:3]
    return ctr, float(np.sqrt(c[3] + ctr @ ctr))


def main():
    C.open_blend("10_import.blend")
    rng = np.random.default_rng(0)
    src = [bpy.data.objects[n] for n in SRC]
    tgt = [bpy.data.objects[n] for n in TGT]
    P = np.vstack([C.verts_np(o) for o in src])
    T = np.vstack([C.verts_np(o) for o in tgt])
    tree = C.bvh(tgt)
    A = fit_affine(P, T, tree, rng)
    d_aff = C.nearest_dists(affine_apply(A, P[::3]), tree)
    warp = fit_tps(P, A, tree)
    report = {"affine": A.tolist(), "tps_controls": len(warp.ctrl),
              "affine_mean_mm": round(1000 * d_aff.mean(), 2), "bones": {}}
    # residual of the final warp on every Z bone vertex (used for local fitError)
    PW = warp(P)
    D = C.nearest_dists(PW, tree)
    for o in src:
        X = warp(C.verts_np(o))
        d = C.nearest_dists(X, tree)
        report["bones"][o.name] = {"mean_mm": round(1000 * d.mean(), 2), "p95_mm": round(1000 * np.percentile(d, 95), 2)}
        C.log(f"fit {o.name}: mean {1000 * d.mean():.2f} mm  p95 {1000 * np.percentile(d, 95):.2f} mm")
    C.log(f"affine-only mean {report['affine_mean_mm']} mm; singular values "
          f"{np.round(np.linalg.svd(A[:3, :3])[1], 3).tolist()}")

    # apply to all Z-Anatomy working objects and refs
    for o in list(bpy.data.objects):
        if o.type == "MESH" and (o.get("source") == "zanatomy" or o.get("src") == "za"):
            C.set_verts(o, warp(C.verts_np(o)))

    bone_kd = KDTree(len(PW))
    for i, x in enumerate(PW):
        bone_kd.insert(Vector(x), i)
    bone_kd.balance()

    # --- rigid corrections
    hb = tree
    for s in ("l", "r"):
        fem = bpy.data.objects[f"femur_{s}"]
        X = C.verts_np(fem)
        d = C.nearest_dists(X, hb)
        top = X[:, 2] > np.percentile(X[:, 2], 80)
        head = X[(d < 0.008) & top]
        hc, hr = sphere_fit(head)
        # acetabulum: HRA bone vertices facing the head
        near = [tuple(hb.find_nearest(Vector(x))[0]) for x in head]
        ac, ar = sphere_fit(np.array(near))
        shift = ac - hc
        C.set_verts(fem, X + shift)
        report.setdefault("rigid", {})[f"femur_{s}"] = {"head_r_mm": round(1000 * hr, 1), "acetabulum_r_mm": round(1000 * ar, 1),
                                                       "shift_mm": np.round(1000 * shift, 1).tolist()}
        C.log(f"femur_{s}: head r {1000 * hr:.1f} mm, acetabulum r {1000 * ar:.1f} mm, shift {np.round(1000 * shift, 1)}")
    def face_centroid(o, pred):
        me = o.data
        N = np.array([p.normal[:] for p in me.polygons])
        Cn = np.array([p.center[:] for p in me.polygons])
        return Cn[pred(N, Cn)].mean(0)
    disc_o = bpy.data.objects["disc_l5_s1"]
    top = face_centroid(disc_o, lambda N, Cn: N[:, 2] > 0.6)          # upper end-plate of the lumbosacral disc
    l5o = bpy.data.objects["vertebra_l5"]
    L5 = C.verts_np(l5o)
    ymin = L5[:, 1].min()
    # lower end-plate of the vertebral body (the most anterior 35 mm of the vertebra)
    bottom = face_centroid(l5o, lambda N, Cn: (N[:, 2] < -0.6) & (Cn[:, 1] < ymin + 0.035))
    shift = top - bottom + np.array([0, 0, 0.0005])
    C.set_verts(l5o, L5 + shift)
    report.setdefault("rigid", {})["vertebra_l5"] = {"shift_mm": np.round(1000 * shift, 1).tolist()}
    C.log(f"vertebra_l5 shift {np.round(1000 * shift, 1)} mm")

    # --- local fit error per fitted structure
    fe = {}
    for o in bpy.data.objects:
        if o.get("source") != "zanatomy":
            continue
        X = C.verts_np(o)[::7]
        idx = set()
        for x in X:
            for (_, i, _) in bone_kd.find_range(Vector(x), 0.02):
                idx.add(i)
        if not idx:
            nearest = [bone_kd.find(Vector(x))[1] for x in X]
            idx = set(nearest)
        fe[o.name] = round(1000 * float(D[list(idx)].mean()), 2)
    report["fitError_mm"] = fe
    C.write_json(os.path.join(C.BUILD, "fit.json"), report)
    C.save_blend("20_fit.blend")


main()
