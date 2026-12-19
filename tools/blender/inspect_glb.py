import bpy, sys, glob, os
from mathutils import Vector
argv = sys.argv[sys.argv.index("--")+1:]
out = open(argv[1], "w", encoding="utf-8")
for f in sorted(glob.glob(os.path.join(argv[0], "*.glb"))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    out.write(f"## {os.path.basename(f)}  meshes={len(meshes)}  tris={sum(len(o.data.polygons) for o in meshes)}\n")
    for o in meshes:
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        mn = [round(min(v[i] for v in bb),3) for i in range(3)]
        mx = [round(max(v[i] for v in bb),3) for i in range(3)]
        out.write(f"  {o.name}\tpolys={len(o.data.polygons)}\tmin={mn}\tmax={mx}\n")
out.close()
