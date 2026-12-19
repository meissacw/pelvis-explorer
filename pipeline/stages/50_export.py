"""Stage 50 — recentre, compute per-structure metadata (bounds, label anchors, neighbours, coplanar-surface
check) and export an uncompressed GLB.  build.py compresses it (meshopt) and writes the final structures.json.
Output: build/pelvis_raw.glb, build/structures.partial.json, build/export.json"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
import common as C  # noqa: E402

NEIGHBOUR_MM = 3.0
COPLANAR_MM = 0.25
BONES = ["ilium_l", "ilium_r", "ischium_l", "ischium_r", "pubis_l", "pubis_r", "sacrum", "coccyx"]


def to_gltf(p):
    """Blender Z-up -> glTF Y-up (what the exporter does): (x, y, z) -> (x, z, -y)."""
    return [round(float(p[0]), 5), round(float(p[2]), 5), round(float(-p[1]), 5)]


def sphere(X):
    c = (X.min(0) + X.max(0)) / 2
    return c, float(np.linalg.norm(X - c, axis=1).max())


def main():
    C.open_blend("40_clean.blend")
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

    V = {k: C.verts_np(o) for k, o in meshes.items()}
    trees = {k: C.bvh(o) for k, o in meshes.items()}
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

    # export
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes.values():
        o.select_set(True)
    path = os.path.join(C.BUILD, "pelvis_raw.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_texcoords=False, export_normals=True, export_materials="NONE",
                              export_extras=True, export_vertex_color="NONE", export_animations=False)
    C.write_json(os.path.join(C.BUILD, "structures.partial.json"), out)
    C.write_json(os.path.join(C.BUILD, "export.json"), {
        "recentre_hra_m": np.round(centre, 5).tolist(), "coplanar_risk": coplanar, "artery_over_ureter": crossing,
        "mesh_count": len(meshes), "total_tris": sum(i["tris"] for i in info.values())})
    C.log(f"exported {len(meshes)} meshes, {sum(i['tris'] for i in info.values())} tris; coplanar risk: {coplanar}")
    C.save_blend("50_export.blend")


main()
