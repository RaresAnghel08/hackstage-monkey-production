"""Probe MPFB: build one human with a rig and print what MPFB produced."""
import bpy, sys
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

LIB = sys.argv[sys.argv.index("--") + 1]
macro = TargetService.get_default_macro_info_dict()
print("MACRO", macro)
body = HumanService.create_human(macro_detail_dict=macro)
rig = HumanService.add_builtin_rig(body, "game_engine")
HumanService.set_character_skin(LIB + "/skins/young_caucasian_male/young_caucasian_male.mhmat", body, skin_type="GAMEENGINE")
HumanService.add_mhclo_asset(LIB + "/hair/short02/short02.mhclo", body, asset_type="Hair", subdiv_levels=0)
HumanService.add_mhclo_asset(LIB + "/clothes/shoes05/shoes05.mhclo", body, asset_type="Clothes", subdiv_levels=0)
for o in bpy.data.objects:
    print("OBJ", o.name, o.type, [m.type + ":" + m.name for m in getattr(o, "modifiers", [])],
          len(o.data.vertices) if o.type == "MESH" else "", o.data.shape_keys is not None if o.type == "MESH" else "")
    if o.type == "MESH":
        for s in o.material_slots:
            m = s.material
            print("  MAT", m and m.name, m and [n.type for n in m.node_tree.nodes])
print("BONES", [b.name for b in rig.data.bones])
print("VGROUPS", [g.name for g in body.vertex_groups][:80])
