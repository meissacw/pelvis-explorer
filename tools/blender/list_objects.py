import bpy, sys
argv = sys.argv[sys.argv.index("--")+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=argv[0])
out = open(argv[1], "w", encoding="utf-8")
for o in bpy.data.objects:
    if o.type == "MESH":
        out.write(f"{o.name}\t{len(o.data.vertices)}\t{tuple(round(v,3) for v in o.matrix_world.translation)}\n")
out.close()
