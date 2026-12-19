"""Stage 40 — clip, repair, rebuild and decimate every structure; split the uterus into fundus / body /
cervix; measure the fallopian-tube regions (R4).  Output: build/40_clean.blend, build/clean.json"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import common as C  # noqa: E402

DEFAULT_REMESH = 0.0006


def is_closed(o):
    st = C.stats(o)
    return st["nonmanifold"] == 0 and st["boundary"] == 0


def inside_fraction(A, B, sample=400):
    """Fraction of A's vertices inside closed mesh B (ray parity along +Z)."""
    tree = C.bvh(B)
    X = C.verts_np(A)
    if len(X) > sample:
        X = X[np.linspace(0, len(X) - 1, sample).astype(int)]
    inside = 0
    for x in X:
        hits, origin = 0, Vector(x)
        for _ in range(64):
            loc, nrm, idx, dist = tree.ray_cast(origin, Vector((0, 0, 1)))
            if loc is None:
                break
            hits += 1
            origin = loc + Vector((0, 0, 1e-6))
        inside += hits % 2
    return inside / len(X)


def bisect_keep(o, co, no, keep_positive):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-7,
                               plane_co=co, plane_no=no, clear_inner=keep_positive, clear_outer=not keep_positive)
    cut = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    if cut:
        bmesh.ops.holes_fill(bm, edges=cut, sides=0)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def copy_obj(o, name):
    n = o.copy()
    n.data = o.data.copy()
    n.name = name
    C.coll("work").objects.link(n)
    n["sid"] = name
    return n


def split_uterus(report):
    """Rebuild the 11 overlapping HRA uterus patches as one closed shell, then cut it with two planes:
    cervix | body at the internal os (perpendicular to the cervical canal axis) and body | fundus at the
    level of the uterine-tube openings (perpendicular to the body axis)."""
    whole = bpy.data.objects["uterus_whole"]
    C.voxel_fill(whole, 0.0007)
    C.keep_largest_part(whole)
    ref = lambda n: C.verts_np(bpy.data.objects["hra:" + n]).mean(0)  # noqa: E731
    ext_os, int_os = ref("VH_F_external_cervical_os"), ref("VH_F_internal_cervical_os")
    fundus_c = ref("VH_F_fundus_of_uterus")
    corn = C.verts_np(bpy.data.objects["hra:VH_F_cornua"])
    cornua_c = corn.mean(0)
    cerv_axis = int_os - ext_os
    cerv_axis /= np.linalg.norm(cerv_axis)
    body_axis = fundus_c - int_os
    body_axis /= np.linalg.norm(body_axis)
    cervix = copy_obj(whole, "uterus_cervix")
    bisect_keep(cervix, int_os, cerv_axis, keep_positive=False)
    rest = copy_obj(whole, "uterus_rest")
    bisect_keep(rest, int_os, cerv_axis, keep_positive=True)
    fundus = copy_obj(rest, "uterus_fundus")
    bisect_keep(fundus, cornua_c, body_axis, keep_positive=True)
    body = copy_obj(rest, "uterus_body")
    bisect_keep(body, cornua_c, body_axis, keep_positive=False)
    for o in (cervix, fundus, body):
        o["source"] = "hra"
        C.keep_largest_part(o)
    report["uterus_split"] = {"internal_os": np.round(int_os, 4).tolist(), "cervical_axis": np.round(cerv_axis, 3).tolist(),
                              "cornua_centre": np.round(cornua_c, 4).tolist(), "body_axis": np.round(body_axis, 3).tolist()}
    for o in (whole, rest):
        bpy.data.objects.remove(o, do_unlink=True)


def measure_tube_regions(structs, report):
    """R4: are the four HRA tube regions closed, non-overlapping meshes after repair? Measured on the final
    (repaired + decimated) region meshes. If not, they are joined into one mesh per tube."""
    groups = {}
    for s in structs:
        if s.get("r4_region"):
            groups.setdefault(s["parent"], []).append((s["r4_region"], bpy.data.objects[s["id"]]))
    res = {}
    for gid, regs in groups.items():
        closed = {lab: is_closed(o) for lab, o in regs}
        overlap = {}
        for la, a in regs:
            for lb, b in regs:
                if la != lb:
                    f = inside_fraction(a, b)
                    if f > 0:
                        overlap[f"{la} inside {lb}"] = round(f, 3)
        ok = all(closed.values()) and max(overlap.values(), default=0) < 0.05
        res[gid] = {"closed": closed, "overlap_fraction": overlap, "separate_meshes_ok": ok}
    decision = "separate" if all(v["separate_meshes_ok"] for v in res.values()) else "merged"
    if decision == "merged":
        for gid, regs in groups.items():
            centroids = {lab: C.verts_np(o).mean(0).tolist() for lab, o in regs}
            o = C.join([o for _, o in regs], gid, "work")
            o["sid"], o["source"] = gid, "hra"
            C.repair_closed(o, "remesh", 0.0004)
            C.decimate(o, min(1.0, 3000 / max(1, C.stats(o)["tris"])))
            C.make_manifold(o)
            st = C.stats(o)
            report["structures"][gid] = {"tris": st["tris"], "closed": st["nonmanifold"] == 0 and st["boundary"] == 0,
                                         "repair": "remesh", "merged_from": [lab for lab, _ in regs]}
            for _, r in regs:
                report["structures"].pop(r.name, None)
                bpy.data.objects.remove(r, do_unlink=True)
            res[gid]["region_centroids"] = centroids
    report["r4_tubes"] = res
    report["r4_decision"] = decision
    C.log(f"R4 decision: {decision}  {res}")


def main():
    C.open_blend("30_model.blend")
    structs = C.load_structures()
    by_id = {s["id"]: s for s in structs}
    report = {"structures": {}}
    split_uterus(report)

    for s in structs:
        if s["kind"] != "mesh":
            continue
        o = bpy.data.objects.get(s["id"])
        if o is None:
            raise SystemExit(f"missing working object for {s['id']}")
        rec = {"tris_in": C.stats(o)["tris"]}
        if "clip" in s:
            C.clip_box(o, s["clip"]["lo"], s["clip"]["hi"])
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.to_mesh(o.data)
        bm.free()
        st = C.stats(o)
        rec["open_in"] = st["nonmanifold"] + st["boundary"]
        remeshed = None
        if (rec["open_in"] > 0 or s.get("repair") in ("remesh", "voxelfill")) and s["source"] != "project":
            remeshed = C.repair_closed(o, s.get("repair", "auto"), s.get("remesh") or DEFAULT_REMESH)
        C.make_manifold(o)
        if s["source"] != "project":
            C.keep_largest_part(o)
        if s["id"] == "bladder_trigone":
            # pull the trigone 1.2 mm into the bladder so the two surfaces never share a plane (z-fighting)
            bc = C.verts_np(bpy.data.objects["bladder"]).mean(0)
            X = C.verts_np(o)
            v = bc - X
            C.set_verts(o, X + 0.0012 * v / np.linalg.norm(v, axis=1)[:, None])
        tris = C.stats(o)["tris"]
        target = s.get("tris", 1000)
        base = C.clone(o, "_pre_decimate")
        for attempt in range(4):           # decimation can tear thin parts: retry with a gentler ratio
            if tris > target:
                C.decimate(o, target / tris)
            C.make_manifold(o)
            st = C.stats(o)
            if st["nonmanifold"] or st["boundary"]:
                C.fill_holes(o)
                C.make_manifold(o)
                st = C.stats(o)
            if st["nonmanifold"] == 0 and st["boundary"] == 0:
                break
            C.replace_mesh(o, C.clone(base, "_retry"))
            target = int(target * 1.6)
        bpy.data.objects.remove(base, do_unlink=True)
        rec["decimate_attempts"] = attempt + 1
        rec.update(repair=remeshed, tris=st["tris"], nonmanifold=st["nonmanifold"], boundary=st["boundary"],
                   closed=st["nonmanifold"] == 0 and st["boundary"] == 0)
        for p in o.data.polygons:
            p.use_smooth = True
        report["structures"][s["id"]] = rec
        C.log(f"{s['id']:34s} {rec['tris_in']:7d} -> {st['tris']:6d} tris  closed={rec['closed']}  repair={remeshed}")
    measure_tube_regions(structs, report)
    tot = sum(r["tris"] for r in report["structures"].values())
    report["total_tris"] = tot
    C.log(f"TOTAL tris {tot}; open: {[k for k, r in report['structures'].items() if not r['closed']]}")
    C.write_json(os.path.join(C.BUILD, "clean.json"), report)
    C.save_blend("40_clean.blend")


main()
