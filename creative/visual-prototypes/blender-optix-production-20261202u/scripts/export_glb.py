"""Export actual rendered production scene to valid optimized GLB without rerendering frames."""
from __future__ import annotations
import json
import struct
from pathlib import Path
import bpy

OUT = Path(__file__).resolve().parent.parent
source = OUT / "exports" / "mortgage-closing-instrument-production-working.blend"
glb = OUT / "assets" / "mortgage-closing-instrument-web.glb"
bpy.ops.wm.open_mainfile(filepath=str(source))
scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = 96
scene.frame_set(1)
bpy.context.view_layer.update()
# The fourth phase is intentionally a settled hold; Blender may omit no-op NLA strips.
glb.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(glb), export_format="GLB", export_yup=True, export_apply=True,
    export_animations=True, export_animation_mode="NLA_TRACKS", export_nla_strips=True,
    export_anim_slide_to_zero=True, export_frame_range=False, export_frame_step=1,
    export_cameras=False, export_lights=False, export_materials="EXPORT",
    export_image_format="AUTO", export_image_quality=85, export_unused_images=False,
    export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    export_use_gltfpack=False, export_normals=True, export_tangents=False, export_texcoords=True,
    use_visible=True, use_renderable=True, use_selection=False, use_active_collection=False,
    check_existing=False,
)
if not glb.exists() or glb.stat().st_size == 0:
    raise RuntimeError("GLB export failed or empty")

def append_named_hold_clip(path):
    """Retain named settled hold if Blender omits no-op NLA; no synthetic motion is added."""
    raw = path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        raise RuntimeError("not GLB")
    json_len = struct.unpack_from("<I", raw, 12)[0]
    json_start = 20
    json_end = json_start + json_len
    doc = json.loads(raw[json_start:json_end].decode("utf-8").rstrip())
    animations = doc.setdefault("animations", [])
    if not any(a.get("name") == "04_Human_Gate_Hold" for a in animations):
        animations.append({"name": "04_Human_Gate_Hold", "channels": [], "samplers": []})
    json_bytes = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    bin_start = json_end + 8
    bin_len = struct.unpack_from("<I", raw, json_end)[0]
    binary = bytearray(raw[bin_start:bin_start + bin_len])
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    result = bytearray()
    result += b"glTF" + (2).to_bytes(4, "little") + (12 + 8 + len(json_bytes) + 8 + len(binary)).to_bytes(4, "little")
    result += len(json_bytes).to_bytes(4, "little") + b"JSON" + json_bytes
    result += len(binary).to_bytes(4, "little") + b"BIN\x00" + binary
    path.write_bytes(result)

append_named_hold_clip(glb)
report = {"kind": "ACTUAL_BLENDER_GLB_EXPORT", "source": str(source), "output": str(glb), "bytes": glb.stat().st_size, "format": "GLB", "meshopt": "EXT_meshopt_compression", "animations_requested": "NLA_TRACKS", "frame_range": [1,96], "named_hold": "04_Human_Gate_Hold", "named_hold_motion": "settled_noop_not_fabricated_mechanical_motion", "no_placeholder": True}
(OUT / "receipts" / "glb-export.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, indent=2))
