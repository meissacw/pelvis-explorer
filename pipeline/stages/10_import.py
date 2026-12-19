"""Stage 10 — import HRA (female, atlas) and Z-Anatomy (male) source meshes, bake transforms,
and build one working object per structure id.  Output: build/10_import.blend"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bpy  # noqa: E402
import common as C  # noqa: E402

HRA_FILES = ["3d-vh-f-pelvis.glb", "3d-vh-f-uterus.glb", "3d-vh-f-fallopian-tube-l.glb", "3d-vh-f-fallopian-tube-r.glb",
             "3d-vh-f-ovary-l.glb", "3d-vh-f-ovary-r.glb", "3d-vh-f-urinary-bladder.glb", "3d-vh-f-ureter-l.glb",
             "3d-vh-f-ureter-r.glb", "3d-vh-f-kidney-l.glb", "3d-vh-f-kidney-r.glb", "3d-sbu-f-large-intestine.glb",
             "3d-vh-f-small-intestine.glb", "3d-vh-f-blood-vasculature.glb", "3d-vh-f-intervertebral-disk.glb"]
ZA_FILES = ["SkeletalSystem100.fbx", "MuscularSystem100.fbx", "NervousSystem100.fbx", "Joints100.fbx"]
# Z-Anatomy bones used only as the source side of the bone-to-bone warp (stage 20)
ZA_FIT_SOURCE = ["Hip bone.l", "Hip bone.r", "Sacrum", "Coccyx"]
# extra HRA meshes kept as references (warp target + anchors), not exported
HRA_REFS = ["VH_F_cornua", "VH_F_external_cervical_os", "VH_F_internal_cervical_os", "VH_F_cervicovaginal_junction",
            "VH_F_anterior_wall_of_uterus", "VH_F_posterior_wall_of_uterus", "VH_F_lower_uterine_segment",
            "VH_F_abdominal_ostium_of_uterine_tube", "VH_F_left_renal_vein"]
# HRA uterus patches joined into "uterus_whole", rebuilt as one solid and split into fundus/body/cervix in stage 40.
# Left out on purpose: the cervicovaginal junction (a flared skirt that belongs to the vaginal fornix, which is
# modelled) and the tiny abdominal-ostium patch; the os patches lie inside the cervix.
UTERUS_PARTS = ["VH_F_fundus_of_uterus", "VH_F_body_of_uterus", "VH_F_cervix", "VH_F_cornua",
                "VH_F_anterior_wall_of_uterus", "VH_F_posterior_wall_of_uterus", "VH_F_lower_uterine_segment"]


def main():
    C.reset()
    structs = C.load_structures()
    want = {"hra": set(HRA_REFS), "za": set(ZA_FIT_SOURCE)}
    for s in structs:
        want["hra"].update(s.get("hra") or [])
        want["za"].update(s.get("za") or [])

    found = {"hra": {}, "za": {}}
    for kind, files, base in (("hra", HRA_FILES, "hra"), ("za", ZA_FILES, "zanatomy")):
        for f in files:
            new = C.import_file(os.path.join(C.RAW, base, f))
            for o in new:
                if o.type == "MESH" and o.name in want[kind] and o.name not in found[kind]:
                    found[kind][o.name] = o
            # bake kept meshes now (before any parent is deleted), then drop the rest (keeps memory low)
            keep = set(found[kind].values())
            for o in new:
                if o in keep:
                    C.bake(o)
            for o in new:
                if o not in keep and o.type == "MESH":
                    bpy.data.objects.remove(o, do_unlink=True)
            C.log(f"imported {f}: kept {sum(1 for o in new if o in keep)}")

    missing = {k: sorted(want[k] - set(found[k])) for k in want}
    if missing["hra"] or missing["za"]:
        raise SystemExit(f"missing source meshes: {missing}")

    # bake every kept source into the refs collection, named "<kind>:<source name>"
    for kind in ("hra", "za"):
        for name, o in found[kind].items():
            o.name = f"{kind}:{name}"
            o["src"] = kind
            C.move_to(o, "refs")
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # one working object per structure id (geometry joined from its sources)
    n = 0
    for s in structs:
        if s["kind"] != "mesh" or s["source"] == "project" or s.get("split_of"):
            continue
        srcs = [bpy.data.objects[f"{'hra' if s['source'] == 'hra' else 'za'}:{nm}"]
                for nm in (s.get("hra") or s.get("za"))]
        o = C.join(srcs, s["id"], "work")
        o["sid"] = s["id"]
        o["source"] = s["source"]
        n += 1
    o = C.join([bpy.data.objects[f"hra:{nm}"] for nm in UTERUS_PARTS], "uterus_whole", "work")
    o["sid"] = "uterus_whole"
    o["source"] = "hra"
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    C.log(f"working objects: {n}")
    C.save_blend("10_import.blend")


main()
