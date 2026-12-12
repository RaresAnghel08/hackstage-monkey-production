"""Build the avatar filler assets for Model Studio with MPFB (MakeHuman for Blender).

Run (from the repo root):
  blender --background --python assets/scripts/export_avatar.py -- assets/makehuman-data apps/web/public/avatar

Each body preset becomes one GLB holding the posed body plus every hair, top,
bottom and shoe option, already fitted to that body. The web app toggles the
meshes. Body skin hidden under a garment is recorded per vertex in the `_hide`
attribute as a bit mask, so the app hides it only while that garment is worn.
All assets come from MakeHuman CC0 packs (see assets/README.md).
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

args = sys.argv[sys.argv.index("--") + 1:]
LIB, OUT = os.path.abspath(args[0]), os.path.abspath(args[1])
ONLY = args[2:]  # optional preset ids, for quick runs
os.makedirs(OUT, exist_ok=True)
TEX = 1024

PRESETS = [
    {"id": "male", "label": "Male", "skin": "young_caucasian_male/young_caucasian_male.mhmat",
     "macro": {"gender": 1.0, "age": 0.5, "muscle": 0.6, "weight": 0.5, "height": 0.55, "proportions": 0.6}},
    {"id": "female", "label": "Female", "skin": "young_caucasian_female/young_caucasian_female.mhmat",
     "macro": {"gender": 0.0, "age": 0.5, "muscle": 0.5, "weight": 0.48, "height": 0.45, "proportions": 0.6, "cupsize": 0.5}},
    {"id": "neutral", "label": "Neutral", "skin": "young_caucasian_male/young_caucasian_male.mhmat",
     "macro": {"gender": 0.5, "age": 0.5, "muscle": 0.5, "weight": 0.45, "height": 0.5, "proportions": 0.6}},
]

# (category, id, label, group, path under LIB)
ITEMS = [
    ("hair", "short01", "Short crop", "men", "hair/short01/short01.mhclo"),
    ("hair", "short02", "Textured short", "men", "hair/short02/short02.mhclo"),
    ("hair", "short04", "Side part", "men", "hair/short04/short04.mhclo"),
    ("hair", "afro01", "Afro", "men", "hair/afro01/afro01.mhclo"),
    ("hair", "bob01", "Bob", "women", "hair/bob01/bob01.mhclo"),
    ("hair", "long01", "Long straight", "women", "hair/long01/long01.mhclo"),
    ("hair", "ponytail01", "Ponytail", "women", "hair/ponytail01/ponytail01.mhclo"),
    ("hair", "braid01", "Braid", "women", "hair/braid01/braid01.mhclo"),
    ("top", "tshirt_tucked", "Basic T-shirt", "", "clothes/toigo_basic_tucked_t-shirt/toigo_basic_tucked_t-shirt.mhclo"),
    ("top", "tshirt_male", "Loose T-shirt", "men", "clothes/elvs_crude_t-shirt_male/elvs_crude_t-shirt_male.mhclo"),
    ("top", "tshirt_female", "Fitted T-shirt", "women", "clothes/joepal_crude_t-shirt_female/joepal_crude_t-shirt_female.mhclo"),
    ("top", "polo", "Polo shirt", "", "clothes/namuhekam_male_polo_shirt/namuhekam_male_polo_shirt.mhclo"),
    ("bottom", "cargo", "Cargo pants", "", "clothes/cortu_cargo_pants/cortu_cargo_pants.mhclo"),
    ("bottom", "wool", "Tailored pants", "", "clothes/toigo_wool_pants/toigo_wool_pants.mhclo"),
    ("bottom", "shorts", "Denim shorts", "", "clothes/cortu_jeans_shorts/cortu_jeans_shorts.mhclo"),
    ("shoes", "sneaker_white", "White sneakers", "", "clothes/shoes05/shoes05.mhclo"),
    ("shoes", "sneaker_grey", "Grey sneakers", "", "clothes/shoes02/shoes02.mhclo"),
    ("shoes", "sneaker_blue", "Blue sneakers", "", "clothes/shoes06/shoes06.mhclo"),
]
FACE_PARTS = [
    ("Eyes", "eyes", "eyes/high-poly/high-poly.mhclo"),
    ("Eyebrows", "eyebrows", "eyebrows/eyebrow001/eyebrow001.mhclo"),
    ("Eyelashes", "eyelashes", "eyelashes/eyelashes01/eyelashes01.mhclo"),
]


def to_gltf(v):  # Blender Z-up, front -Y  ->  glTF Y-up, front +Z
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]


def reset():
    bpy.ops.wm.read_homefile(use_empty=True)


def simple_material(mat):
    """Rebuild as base color texture (+alpha) into Principled, which glTF exports cleanly."""
    nodes = mat.node_tree.nodes
    images = [n.image for n in nodes if n.type == "TEX_IMAGE" and n.image]
    color = next((i for i in images if not any(k in i.name.lower() for k in ("norm", "bump", "height", "rough", "spec", "ao."))), None)
    base = None
    for n in nodes:
        if n.type == "BSDF_PRINCIPLED":
            base = tuple(n.inputs["Base Color"].default_value)
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.7
    mat.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if color:
        if max(color.size) > TEX:
            k = TEX / max(color.size)
            color.scale(max(1, int(color.size[0] * k)), max(1, int(color.size[1] * k)))
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = color
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if color.depth in (32, 64, 128) and color.alpha_mode != "NONE":
            px = np.array(color.pixels[:]).reshape(-1, 4)
            if px[:, 3].min() < 0.9:
                mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    elif base:
        bsdf.inputs["Base Color"].default_value = base
    return color


def average_color(image):
    px = np.array(image.pixels[:]).reshape(-1, 4)
    px = px[px[:, 3] > 0.5][:, :3]
    srgb = px.mean(axis=0) if len(px) else np.array([0.8, 0.6, 0.5])
    return [round(float(c), 4) for c in srgb]


def pose_arms(rig):
    """Lower the arms from MakeHuman's A pose to a relaxed stance (~12 degrees from the body)."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    for side, sign in (("l", 1), ("r", -1)):
        pb = rig.pose.bones["upperarm_" + side]
        head = rig.matrix_world @ pb.head
        tail = rig.matrix_world @ pb.tail
        d = (tail - head).normalized()
        current = math.atan2(-d.z, abs(d.x))  # angle below horizontal
        target = math.radians(78)
        rot = Matrix.Rotation(sign * (current - target) * -1, 4, "Y")
        pb.matrix = Matrix.Translation(head) @ rot @ Matrix.Translation(-head) @ pb.matrix
        bpy.context.view_layer.update()

    bpy.ops.object.mode_set(mode="OBJECT")


def apply_all(obj):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if obj.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def build(preset):
    reset()
    macro = TargetService.get_default_macro_info_dict()
    macro.update(preset["macro"])
    body = HumanService.create_human(macro_detail_dict=macro)
    body.name = "body"
    rig = HumanService.add_builtin_rig(body, "game_engine")
    HumanService.set_character_skin(os.path.join(LIB, "skins", preset["skin"]), body, skin_type="GAMEENGINE")

    # Anchors for placing the scanned face, measured on the unposed basemesh.
    # Targets live in shape keys, so read the mixed shape, not the basis.
    mix = body.shape_key_add(name="anchors", from_mix=True)
    co = [body.matrix_world @ p.co for p in mix.data]
    body.shape_key_remove(mix)

    def centroid(group):
        gi = body.vertex_groups[group].index
        pts = [co[v.index] for v in body.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)]
        return sum(pts, Vector()) / len(pts)
    eye_l, eye_r = centroid("joint-l-eye"), centroid("joint-r-eye")
    bi = body.vertex_groups["body"].index
    head_pts = [co[v.index] for v in body.data.vertices
                if any(g.group == bi for g in v.groups) and co[v.index].z > eye_l.z - 0.12]
    nose = min((p for p in head_pts if abs(p.x) < 0.02 and p.z < eye_l.z), key=lambda p: p.y)
    chin = min((p for p in head_pts if abs(p.x) < 0.01 and p.y < eye_l.y + 0.03), key=lambda p: p.z)
    top = max(head_pts, key=lambda p: p.z)

    parts = []
    for asset_type, name, rel in FACE_PARTS:
        path = os.path.join(LIB, rel)
        if os.path.exists(path):
            o = HumanService.add_mhclo_asset(path, body, asset_type=asset_type, subdiv_levels=0)
            o.name = name
            parts.append(o)

    def delete_masks():
        return {m.vertex_group for m in body.modifiers if m.type == "MASK" and m.vertex_group.startswith("Delete")}

    items = []
    for category, item_id, label, group, rel in ITEMS:
        before = delete_masks()
        o = HumanService.add_mhclo_asset(os.path.join(LIB, rel), body,
                                         asset_type="Hair" if category == "hair" else "Clothes", subdiv_levels=0)
        o.name = category + ":" + item_id
        item = {"category": category, "id": item_id, "label": label, "group": group, "node": o.name}
        added = delete_masks() - before
        if added:
            item["deleteGroup"] = added.pop()
        items.append(item)

    # Turn each item's delete group into one bit of the _hide attribute, so the
    # app hides covered skin only while that item is worn.
    attr = body.data.attributes.new("_hide", "FLOAT", "POINT")
    values = np.zeros(len(body.data.vertices), dtype=np.float32)
    bit = 0
    for item in items:
        name = item.pop("deleteGroup", None)
        if not name:
            continue
        vg = body.vertex_groups[name]
        for v in body.data.vertices:
            if any(g.group == vg.index and g.weight > 0.5 for g in v.groups):
                values[v.index] += float(1 << bit)
        item["hideBit"] = bit
        bit += 1
    attr.data.foreach_set("value", values)
    for m in list(body.modifiers):
        if m.type == "MASK" and m.vertex_group.startswith("Delete"):
            body.modifiers.remove(m)

    pose_arms(rig)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in meshes:
        apply_all(o)
        o.parent = None
    bpy.data.objects.remove(rig)

    skin_avg = None
    for o in meshes:
        for slot in o.material_slots:
            if slot.material:
                img = simple_material(slot.material)
                if o is body and img is not None and skin_avg is None:
                    skin_avg = average_color(img)
                slot.material.name = o.name

    path = os.path.join(OUT, preset["id"] + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_attributes=True,
                              export_image_format="WEBP", export_image_quality=82,
                              export_materials="EXPORT", export_normals=True, export_texcoords=True,
                              export_yup=True, export_apply=False, export_skins=False, export_animations=False)
    height = max((o.matrix_world @ v.co).z for v in body.data.vertices)
    return {
        "id": preset["id"], "label": preset["label"], "file": preset["id"] + ".glb",
        "height": round(height, 4), "skinAverage": skin_avg,
        "anchors": {"eyeLeft": to_gltf(eye_l), "eyeRight": to_gltf(eye_r), "noseTip": to_gltf(nose),
                    "chin": to_gltf(chin), "headTop": to_gltf(top)},
        "faceParts": [p.name for p in parts],
        "items": items,
        "bytes": os.path.getsize(path),
    }


manifest = {"source": "MakeHuman CC0 asset packs via MPFB 2.0.18", "presets": []}
manifest_path = os.path.join(OUT, "manifest.json")
if ONLY and os.path.exists(manifest_path):
    manifest = json.load(open(manifest_path))
for preset in PRESETS:
    if ONLY and preset["id"] not in ONLY:
        continue
    entry = build(preset)
    manifest["presets"] = [p for p in manifest["presets"] if p["id"] != entry["id"]] + [entry]
    print("BUILT", entry["id"], entry["bytes"] // 1024, "KiB")
manifest["presets"].sort(key=lambda p: [x["id"] for x in PRESETS].index(p["id"]))
json.dump(manifest, open(manifest_path, "w"), indent=2)
print("MANIFEST", manifest_path)
