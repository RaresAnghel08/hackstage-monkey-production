"""Render a quick front + side check of an exported avatar GLB with one outfit visible.

blender --background --python assets/scripts/render_check.py -- apps/web/public/avatar/male.glb out.png hair:short02 top:tshirt_tucked bottom:cargo shoes:sneaker_white
"""
import bpy, sys, math
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
glb, out, show = args[0], args[1], set(args[2:])
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
for o in bpy.data.objects:
    if o.type == "MESH" and ":" in o.name:
        o.hide_render = o.name not in show
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "TEXTURE"
scene.render.resolution_x, scene.render.resolution_y = 1200, 1000
scene.render.film_transparent = False
cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.0
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
for i, (angle, x) in enumerate(((0, -0.55), (90, 0.55))):
    pass
# front view, then a three-quarter view saved with suffixes
for suffix, yaw in (("front", 0), ("side", 70)):
    r = 4
    cam.location = Vector((r * math.sin(math.radians(yaw)), -r * math.cos(math.radians(yaw)), 0.9))
    cam.rotation_euler = (math.radians(90), 0, math.radians(yaw))
    scene.render.filepath = out.replace(".png", "_" + suffix + ".png")
    bpy.ops.render.render(write_still=True)
