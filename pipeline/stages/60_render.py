"""Stage 60 — preview renders for the build report (Workbench engine, colour by system).
Output: out/renders/*.png"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import common as C  # noqa: E402

COLOURS = {  # review colours only; the app owns the real palette
    "bones": (0.90, 0.87, 0.80), "ligaments": (0.62, 0.70, 0.78), "muscles": (0.86, 0.45, 0.52),
    "reproductive": (0.78, 0.42, 0.66), "urinary": (0.95, 0.85, 0.25), "digestive": (0.10, 0.62, 0.46),
    "arteries": (0.85, 0.20, 0.10), "veins": (0.15, 0.35, 0.80), "nerves": (0.55, 0.90, 0.35)}
OUT = os.path.join(C.OUT, "renders")


def look(cam, eye, target, up=(0, 0, 1)):
    f = np.array(target, float) - np.array(eye, float)
    f /= np.linalg.norm(f)
    r = np.cross(f, up)
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    m = Matrix(np.column_stack([r, u, -f]).tolist()).to_4x4()
    m.translation = Vector(eye)
    cam.matrix_world = m


def main():
    C.open_blend("50_export.blend")
    meta = {e["id"]: e for e in C.read_json(os.path.join(C.BUILD, "structures.partial.json"))}
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):  # drop renders of views that no longer exist
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x, sc.render.resolution_y = 1400, 1050
    sc.render.film_transparent = False
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_cavity = True
    sc.display.shading.cavity_type = "WORLD"
    sc.display.shading.show_object_outline = True
    sc.display.shading.background_type = "VIEWPORT"
    sc.display.shading.background_color = (0.11, 0.11, 0.13)
    sc.world = sc.world or bpy.data.worlds.new("w")
    objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    for k, o in objs.items():
        o.color = (*COLOURS[meta[k]["system"]], 1.0)
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def show(pred):
        for k, o in objs.items():
            o.hide_render = not pred(meta[k])

    default = lambda m: m["defaultState"] == "shown"  # noqa: E731
    views = [
        ("01_front", default, (0, -0.62, 0.02), (0, 0, 0.0), (0, 0, 1), 32),
        ("02_side_left", default, (0.62, 0.0, 0.02), (0, 0.0, 0.0), (0, 0, 1), 32),
        ("03_below", default, (0, 0.0, -0.62), (0, 0.0, 0.0), (0, -1, 0), 32),
        ("04_top", default, (0, 0.0, 0.62), (0, 0.0, 0.0), (0, -1, 0), 32),
        ("05_oblique", default, (0.42, -0.42, 0.22), (0, 0.0, 0.0), (0, 0, 1), 32),
        ("06_back", default, (0, 0.62, 0.05), (0, 0.0, 0.0), (0, 0, 1), 32),
        # pelvic floor seen down the pelvic inlet (organs removed except the three tubes through the hiatus)
        ("07_pelvic_floor_inlet", lambda m: m["id"] in ("sacrum", "coccyx", "pubis_l", "pubis_r", "ischium_l", "ischium_r")
         or m["id"].split("_")[0] in ("pubococcygeus", "puborectalis", "iliococcygeus", "coccygeus", "tendinous")
         or m["id"] in ("external_anal_sphincter", "obturator_internus_l", "obturator_internus_r", "vagina", "urethra",
                        "anal_canal"),
         (0, -0.26, 0.30), (0, 0.01, -0.05), (0, 0, 1), 42),
        ("08_pelvic_floor_side", lambda m: m["id"].split("_")[0] in ("pubococcygeus", "puborectalis", "iliococcygeus",
                                                                       "coccygeus", "external") or m["id"] in (
            "vagina", "urethra", "anal_canal", "rectum", "bladder", "uterus_cervix", "uterus_body", "uterus_fundus",
            "sacrum", "coccyx", "pubis_r", "ischium_r"),
         (0.40, -0.02, -0.04), (0, -0.0, -0.05), (0, 0, 1), 40),
        # uterine artery passing over (anterior to) the ureter
        ("09_artery_over_ureter_left", lambda m: m["id"] in ("ureter_l", "uterine_artery_l", "uterus_body", "uterus_cervix",
                                                             "uterus_fundus", "internal_iliac_artery_l", "bladder",
                                                             "vagina", "uterine_vein_l"),
         (0.16, -0.20, 0.03), (0.025, -0.0, -0.03), (0, 0, 1), 55),
        ("10_artery_over_ureter_right", lambda m: m["id"] in ("ureter_r", "uterine_artery_r", "uterus_body", "uterus_cervix",
                                                              "uterus_fundus", "internal_iliac_artery_r", "bladder",
                                                              "vagina", "uterine_vein_r"),
         (-0.18, -0.20, 0.03), (-0.04, -0.0, -0.03), (0, 0, 1), 55),
        ("11_perineum_below", lambda m: m["layer"] in (1, 5) or m["id"] in ("anal_canal", "external_anal_sphincter",
                                                                              "urethra", "vagina"),
         (0, -0.02, -0.40), (0, -0.02, -0.09), (0, -1, 0), 45),
        ("12_organs_vessels", lambda m: m["system"] in ("reproductive", "urinary", "digestive", "arteries", "veins")
         and m["defaultState"] == "shown", (0.30, -0.45, 0.15), (0, 0.0, -0.01), (0, 0, 1), 38),
        ("13_nerves_vessels_bones", lambda m: m["system"] in ("bones", "arteries", "veins", "nerves"),
         (0, -0.62, 0.05), (0, 0, 0), (0, 0, 1), 32),
        ("14_context_all", lambda m: True, (0.42, -0.42, 0.22), (0, 0.0, 0.05), (0, 0, 1), 26),
    ]
    for name, pred, eye, target, up, lens in views:
        show(pred)
        cam_data.lens = lens
        look(cam, eye, target, up)
        sc.render.filepath = os.path.join(OUT, name + ".png")
        bpy.ops.render.render(write_still=True)
        C.log(f"rendered {name}")


main()
