"""Stage 50 — recentre, compute per-structure metadata (bounds, label anchors, neighbours, coplanar-surface
check) and export an uncompressed GLB.  build.py compresses it (meshopt) and writes the final structures.json.
Output: build/pelvis_raw.glb, build/structures.partial.json, build/export.json"""
import heapq
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import common as C  # noqa: E402

NEIGHBOUR_MM = 3.0
COPLANAR_MM = 0.25
FIB_SCALE = 0.25  # metres; the app multiplies _FIB by the same number
FIBRE_SYSTEMS = {"muscles", "ligaments"}
RINGS = {"external_anal_sphincter"}
BONES = ["ilium_l", "ilium_r", "ischium_l", "ischium_r", "pubis_l", "pubis_r", "sacrum", "coccyx"]


def to_gltf(p):
    """Blender Z-up -> glTF Y-up (what the exporter does): (x, y, z) -> (x, z, -y)."""
    return [round(float(p[0]), 5), round(float(p[2]), 5), round(float(-p[1]), 5)]


def sphere(X):
    c = (X.min(0) + X.max(0)) / 2
    return c, float(np.linalg.norm(X - c, axis=1).max())


def turn_out(o, reach=0.006):
    """Flip tube faces that point inwards. A pinched tube can turn inside out part-way along, so each face is tested:
    it is inverted if the opposite wall lies in front of it and there is only open space behind it. Returns how many were flipped."""
    tree = C.bvh(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)

    def hits(p, d):
        return tree.ray_cast(p + d * 5e-5, d, reach)[3] is not None

    def inverted(f):
        c, n = f.calc_center_median(), f.normal
        return hits(c, n) and not hits(c, -n)

    bad = {f: inverted(f) for f in bm.faces}
    for _ in range(3):  # neighbours vote, so single misjudged faces at branches do not flip
        near = {f: [g for v in f.verts for g in v.link_faces] for f in bad}
        bad = {f: 2 * sum(bad[g] for g in near[f]) > len(near[f]) for f in bad}
    faces = [f for f, b in bad.items() if b]
    if faces:
        for f in faces:
            f.normal_flip()
        bm.to_mesh(o.data)
        o.data.update()
    bm.free()
    return len(faces)


def edges_np(o):
    e = np.empty(len(o.data.edges) * 2, dtype=np.int64)
    o.data.edges.foreach_get("vertices", e)
    return e.reshape(-1, 2)


def smooth_field(f, E, n, it):
    """Average each vertex with its edge neighbours, `it` times."""
    deg = np.maximum(np.bincount(E.ravel(), minlength=n), 1)
    for _ in range(it):
        s = np.bincount(E[:, 0], f[E[:, 1]], n) + np.bincount(E[:, 1], f[E[:, 0]], n)
        f = 0.5 * f + 0.5 * s / deg
    return f


def occlusion(o, tree, X, E, reach=0.02, rays=40):
    """0..1 openness from the part's own shape only, because any neighbour can be hidden in the app."""
    N = np.empty(len(X) * 3)
    o.data.vertices.foreach_get("normal", N)
    N = N.reshape(-1, 3)
    i = np.arange(rays) + 0.5
    r, a = np.sqrt(i / rays), i * np.pi * (3 - np.sqrt(5))
    D = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - i / rays)], 1)  # cosine-weighted
    out = np.empty(len(X))
    for k, (p, n) in enumerate(zip(X, N)):
        t = np.cross(n, [1, 0, 0] if abs(n[0]) < 0.8 else [0, 1, 0])
        t /= max(np.linalg.norm(t), 1e-9)
        W = D @ np.stack([t, np.cross(n, t), n])
        q, s = Vector(p + n * 2e-4), 0.0
        for d in W:
            _, m, _, h = tree.ray_cast(q, Vector(d), reach)
            # a back face means the ray started inside an overlapping wall or branch: not a crease
            s += 1.0 if h is None or m.dot(d) > 0 else (h / reach) ** 0.7
        out[k] = s / rays
    return np.clip(smooth_field(out, E, len(X), 2), 0, 1)


def geodesic(X, E, src):
    """Edge-graph distance from one vertex (inf for unreached islands)."""
    adj = [[] for _ in X]
    for (a, b), w in zip(E.tolist(), np.linalg.norm(X[E[:, 0]] - X[E[:, 1]], axis=1).tolist()):
        adj[a].append((b, w))
        adj[b].append((a, w))
    d = [float("inf")] * len(X)
    d[src] = 0.0
    hq = [(0.0, src)]
    while hq:
        c, a = heapq.heappop(hq)
        if c > d[a]:
            continue
        for b, w in adj[a]:
            if c + w < d[b]:
                d[b] = c + w
                heapq.heappush(hq, (c + w, b))
    return np.array(d)


def fibre_coords(o, X, E, ring):
    """Straightened coordinates (across, across, along) in metres, plus which `across` axis lies in the surface.

    The part is sliced along its length; offsets are measured from the centre line in a frame that does not twist,
    and scaled by the local width so fibres converge where the muscle narrows."""
    n = len(X)
    if ring:  # sphincter: fibres run round the axis, so radius and height are the two `across` coordinates
        c = X.mean(0)
        ax = np.linalg.svd(X - c, full_matrices=False)[2][2]
        h = (X - c) @ ax
        R = X - c - h[:, None] * ax
        r = np.linalg.norm(R, axis=1)
        e = np.linalg.svd(R, full_matrices=False)[2][0]
        A = np.stack([r, h, 0.5 * (R @ e)], 1)
    else:
        first = int(np.argmax(np.linalg.norm(X - X.mean(0), axis=1)))
        d0 = geodesic(X, E, first)
        ok = np.isfinite(d0)
        s0 = int(np.argmax(np.where(ok, d0, -1)))
        d0 = geodesic(X, E, s0)
        s1 = int(np.argmax(np.where(ok, d0, -1)))
        d1 = geodesic(X, E, s1)
        u = np.where(ok, d0 / np.maximum(d0 + d1, 1e-9), 0.5)
        if not ok.all():  # loose islands take the value of the nearest reached vertex
            J = np.flatnonzero(ok)
            for i in np.flatnonzero(~ok):
                u[i] = u[J[np.argmin(((X[J] - X[i]) ** 2).sum(1))]]
        u = smooth_field(u, E, n, 12)
        u = (u - u.min()) / max(np.ptp(u), 1e-9)
        m = 24
        t = np.linspace(0, 1, m)
        W = np.exp(-0.5 * ((u[:, None] - t) * m / 1.2) ** 2) + 1e-12
        C0 = (W.T @ X) / W.sum(0)[:, None]
        for _ in range(3):
            C0[1:-1] = (C0[:-2] + 2 * C0[1:-1] + C0[2:]) / 4
        T = np.gradient(C0, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C0, axis=0), axis=1))])
        a = np.linalg.svd(X - X.mean(0), full_matrices=False)[2][1]  # widest direction across the part
        fr = []
        for k in range(m):
            a = a - T[k] * (a @ T[k])
            a = a / max(np.linalg.norm(a), 1e-9)
            fr.append(a)
        fr = np.array(fr)
        lerp = lambda F: np.stack([np.interp(u, t, F[:, k]) for k in range(3)], 1)
        off, ea, et = X - lerp(C0), lerp(fr), lerp(T)
        eb = np.cross(et, ea)
        A = np.stack([(off * ea).sum(1), (off * eb).sum(1)], 1)
        wid = np.sqrt((W.T @ (A ** 2).sum(1)) / W.sum(0))
        wid = np.maximum(wid, 0.35 * wid.mean())
        A *= (wid.mean() / np.interp(u, t, wid))[:, None]
        A = np.column_stack([A, np.interp(u, t, s)])
    # tangential gradient of each `across` axis: the one that varies along the surface carries the streaks
    g = np.zeros((n, 2))
    L = np.maximum(((X[E[:, 0]] - X[E[:, 1]]) ** 2).sum(1), 1e-14)
    for k in range(2):
        q = (A[E[:, 0], k] - A[E[:, 1], k]) ** 2 / L
        g[:, k] = np.bincount(E[:, 0], q, n) + np.bincount(E[:, 1], q, n)
    w = smooth_field(g[:, 0] ** 2 / np.maximum((g ** 2).sum(1), 1e-12), E, n, 2)
    return A, w


def inside_tags(o):
    """Tag per vertex from stage 45 (15 = ordinary outer surface), or None for parts without an inside."""
    a = o.data.attributes.get("inside")
    if a is None:
        return None
    t = np.empty(len(o.data.vertices), np.int32)
    a.data.foreach_get("value", t)
    return t


def outer_only(o):
    """Copy of the outer surface: label anchors, bounds and neighbours must not land on an inner wall."""
    t = inside_tags(o)
    if t is None or (t >= 12).all():
        return o
    n = C.clone(o, "_outer")
    bm = bmesh.new()
    bm.from_mesh(n.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(t < 12)], context="VERTS")
    bm.to_mesh(n.data)
    bm.free()
    return n


def layers_of(o):
    """What the app can show and name inside a part (see CODES in stage 45)."""
    t = inside_tags(o)
    if t is None or (t == 15).all():
        return None
    have = set(np.unique(t).tolist())
    out = ["main"]
    for name, tags in (("cavity", {0, 4}), ("core", {2, 4, 12}), ("core2", {6}), ("core3", {8})):
        if have & tags:
            out.append(name)
    return out


def add_surface_attributes(o, fibres):
    """_SHADE = (openness, fibre axis weight, or inside tag / 15 for organs, bones and vessels); _FIB = straightened coordinates / FIB_SCALE, centred, within -1..1."""
    X, E = C.verts_np(o), edges_np(o)
    sh = np.ones((len(X), 2), np.float32)
    sh[:, 0] = occlusion(o, C.bvh(o), X, E)
    tags = inside_tags(o)
    if tags is not None:
        inner = tags < 12  # narrow cavities would come out almost black
        sh[inner, 0] = 0.5 + 0.5 * sh[inner, 0]
        sh[:, 1] = tags / 15
    if fibres:
        A, w = fibre_coords(o, X, E, o.name in RINGS)
        A = (A - (A.min(0) + A.max(0)) / 2) / FIB_SCALE
        if np.abs(A).max() > 1 or not np.isfinite(A).all():
            raise SystemExit(f"{o.name}: fibre coordinates out of range ({np.abs(A).max():.2f})")
        sh[:, 1] = w
        o.data.attributes.new("_FIB", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", A.astype(np.float32).ravel())
    o.data.attributes.new("_SHADE", "FLOAT2", "POINT").data.foreach_set("vector", sh.ravel())


def main():
    C.open_blend("45_insides.blend")
    structs = C.load_structures()
    clean = C.read_json(os.path.join(C.BUILD, "clean.json"))
    fit = C.read_json(os.path.join(C.BUILD, "fit.json"))
    merged_tubes = clean.get("r4_decision") == "merged"

    # structure list after the R4 decision
    if merged_tubes:
        region_parents = {s["parent"] for s in structs if s.get("r4_region")}
        structs = [s for s in structs if not s.get("r4_region")]
        for s in structs:
            if s["id"] in region_parents:
                s["kind"], s["source"], s["fidelity"] = "mesh", "hra", "atlas"

    for o in list(C.coll("refs").objects):
        bpy.data.objects.remove(o, do_unlink=True)
    meshes = {s["id"]: bpy.data.objects[s["id"]] for s in structs if s["kind"] == "mesh"}
    extra = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in meshes]
    for o in extra:
        bpy.data.objects.remove(o, do_unlink=True)

    centre = np.vstack([C.verts_np(meshes[b]) for b in BONES])
    centre = (centre.min(0) + centre.max(0)) / 2
    for o in meshes.values():
        C.set_verts(o, C.verts_np(o) - centre)
        o["id"] = o.name
        o.data.materials.clear()
    C.log(f"recentred by {np.round(-centre, 4).tolist()}")

    outer = {k: outer_only(o) for k, o in meshes.items()}
    V = {k: C.verts_np(o) for k, o in outer.items()}
    trees = {k: C.bvh(o) for k, o in outer.items()}
    for k, o in outer.items():
        if o is not meshes[k]:
            bpy.data.objects.remove(o, do_unlink=True)
    info = {}
    for k, X in V.items():
        c, r = sphere(X)
        anchor = trees[k].find_nearest(Vector(X.mean(0)))[0]
        info[k] = {"c": c, "r": r, "anchor": np.array(anchor), "tris": C.stats(meshes[k])["tris"]}

    # neighbours + coplanar (z-fighting) risk
    neigh = {k: set() for k in V}
    coplanar = []
    keys = list(V)
    for i, a in enumerate(keys):
        for b in keys[i + 1:]:
            if np.linalg.norm(info[a]["c"] - info[b]["c"]) > info[a]["r"] + info[b]["r"] + NEIGHBOUR_MM / 1000:
                continue
            Xa = V[a][:: max(1, len(V[a]) // 300)]
            d = C.nearest_dists(Xa, trees[b])
            if d.min() < NEIGHBOUR_MM / 1000:
                neigh[a].add(b)
                neigh[b].add(a)
            frac = float((d < COPLANAR_MM / 1000).mean())
            if frac > 0.10:
                coplanar.append({"a": a, "b": b, "fraction_within_0.25mm": round(frac, 3)})

    by_id = {s["id"]: s for s in structs}
    children = {}
    for s in structs:
        if s.get("parent"):
            children.setdefault(s["parent"], []).append(s["id"])

    def mesh_members(gid):
        out = []
        for c in children.get(gid, []):
            out += [c] if by_id[c]["kind"] == "mesh" else mesh_members(c)
        return out

    region_anchor_src = {}
    if merged_tubes:
        for gid, r in clean["r4_tubes"].items():
            region_anchor_src[gid] = r["region_centroids"]

    out = []
    for s in structs:
        sid = s["id"]
        e = {"id": sid, "kind": s["kind"], "parent": s.get("parent"), "system": s["system"], "side": s["side"],
             "layer": s["layer"], "level": s["level"], "defaultState": s["defaultState"]}
        if s["kind"] == "mesh":
            inf = info[sid]
            anchors = [{"name": "default", "p": to_gltf(inf["anchor"])}]
            for lab, cxyz in region_anchor_src.get(sid, {}).items():
                p = trees[sid].find_nearest(Vector(np.array(cxyz) - centre))[0]
                anchors.append({"name": lab, "p": to_gltf(p)})
            fe = fit["fitError_mm"].get(sid) if s["source"] == "zanatomy" else None
            e.update(fidelity=s["fidelity"], source=s["source"], fitError=fe,
                     closed=bool(clean["structures"][sid]["closed"]), tris=inf["tris"],
                     bounds={"center": to_gltf(inf["c"]), "radius": round(inf["r"], 5)},
                     labelAnchors=anchors, neighbours=sorted(neigh[sid]))
        else:
            mem = mesh_members(sid)
            X = np.vstack([V[m] for m in mem])
            c, r = sphere(X)
            best = min(mem, key=lambda m: np.linalg.norm(info[m]["anchor"] - X.mean(0)))
            fids = {by_id[m]["fidelity"] for m in mem}
            srcs = {by_id[m]["source"] for m in mem}
            nb = sorted(set().union(*[neigh[m] for m in mem]) - set(mem))
            e.update(fidelity=fids.pop() if len(fids) == 1 else None, source=srcs.pop() if len(srcs) == 1 else None,
                     fitError=None, closed=None, tris=sum(info[m]["tris"] for m in mem),
                     bounds={"center": to_gltf(c), "radius": round(r, 5)},
                     labelAnchors=[{"name": "default", "p": to_gltf(info[best]["anchor"])}],
                     neighbours=nb, members=mem)
        e.update(taId=s.get("taId"), uberon=s.get("uberon"))
        if s.get("sheet"):
            e["sheet"] = True
        if s["kind"] == "mesh" and layers_of(meshes[sid]):
            e["inside"] = layers_of(meshes[sid])
            t, P = inside_tags(meshes[sid]), np.round(C.verts_np(meshes[sid]) * 1e6).astype(np.int64)
            rim = set(map(tuple, P[t < 12].tolist())) & set(map(tuple, P[t >= 12].tolist()))
            if rim:
                e["insideOpen"] = True
        out.append(e)

    # numeric check (ARCHITECTURE §8): the uterine artery passes anterior to (in front of) the ureter.
    # At the point where the two come closest in a frontal (x-z) projection, compare their y (+y = posterior).
    crossing = {}
    for sd in ("l", "r"):
        Aa, U = V[f"uterine_artery_{sd}"], V[f"ureter_{sd}"]
        best = None
        for a in Aa[::2]:
            d = np.hypot(U[:, 0] - a[0], U[:, 2] - a[2])
            i = int(d.argmin())
            if best is None or d[i] < best[0]:
                best = (d[i], a, U[i])
        d, a, u = best
        crossing[sd] = {"projected_gap_mm": round(1000 * float(d), 2), "artery_y": round(float(a[1]), 4),
                        "ureter_y": round(float(u[1]), 4), "front_to_back_gap_mm": round(1000 * float(u[1] - a[1]), 1),
                        "artery_anterior": bool(a[1] < u[1])}
    C.log(f"uterine artery vs ureter: {crossing}")

    turned = {s["id"]: turn_out(meshes[s["id"]]) for s in structs
              if s["kind"] == "mesh" and s["system"] in ("nerves", "arteries", "veins")
              and inside_tags(meshes[s["id"]]) is None}
    C.log(f"inside-out faces flipped: { {k: v for k, v in turned.items() if v} }")
    for s in structs:
        if s["kind"] == "mesh":
            add_surface_attributes(meshes[s["id"]], s["system"] in FIBRE_SYSTEMS)
    C.log("surface attributes added (own-shape occlusion, fibre direction)")

    # export
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes.values():
        o.select_set(True)
    path = os.path.join(C.BUILD, "pelvis_raw.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_texcoords=False, export_normals=True, export_materials="NONE",
                              export_extras=True, export_attributes=True, export_vertex_color="NONE", export_animations=False)
    C.write_json(os.path.join(C.BUILD, "structures.partial.json"), out)
    C.write_json(os.path.join(C.BUILD, "export.json"), {
        "recentre_hra_m": np.round(centre, 5).tolist(), "coplanar_risk": coplanar, "artery_over_ureter": crossing,
        "mesh_count": len(meshes), "total_tris": sum(i["tris"] for i in info.values())})
    C.log(f"exported {len(meshes)} meshes, {sum(i['tris'] for i in info.values())} tris; coplanar risk: {coplanar}")
    C.save_blend("50_export.blend")


main()
