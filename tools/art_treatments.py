"""Three visual treatments per artwork study, on licensed CC0 assets.

Reuses the geometry builders in tools/art_studies.py, then replaces flat shaders
with ambientCG PBR maps (`frontend/artwork-v4/assets-cc0/ambientcg/`, CC0-1.0)
and lights the set with the same Poly Haven studio HDRI the shipped page uses
(`frontend/dossier/assets/hdri/SOURCE.json`, CC0-1.0).

    blender -b --factory-startup --python tools/art_treatments.py -- \
        --out var/art/treatments --only p1,o1,s1 --treatments A,B,C

Treatments
    A  dark luxury editorial  obsidian set, low raking key, deep shadow
    B  institutional precision neutral grade, architectural top light, wider field
    C  experimental premium   rotated azimuth, hard small key, tighter crop
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
import traceback
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import art_studies as A  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CC0 = ROOT / "frontend" / "artwork-v4" / "assets-cc0" / "ambientcg"
HDRI = ROOT / "frontend" / "dossier" / "assets" / "hdri" / "studio_small_09_2k.exr"

TREATMENTS = {
    "A": {"env": 0.40, "exposure": -0.95, "light": 1.35, "elevation": 0.45, "azimuth": -18, "fit": 0.86, "key_size": 0.55},
    "B": {"env": 1.00, "exposure": -0.12, "light": 0.80, "elevation": 1.05, "azimuth": 12, "fit": 1.10, "key_size": 1.60},
    "C": {"env": 0.22, "exposure": -0.45, "light": 1.70, "elevation": 0.25, "azimuth": 62, "fit": 0.78, "key_size": 0.35},
}

# material name -> (ambientCG folder, metallic, roughness multiplier)
PBR_MAP = {
    "slate": ("Concrete048", 0.0, 0.85), "board": ("Concrete048", 0.0, 0.9),
    "bench": ("Concrete048", 0.0, 0.8), "bench2": ("Concrete048", 0.0, 0.8),
    "table": ("Wood049", 0.0, 0.75), "modelfloor": ("Concrete048", 0.0, 0.85),
    "floor3": ("Concrete048", 0.0, 0.85), "void": ("Concrete048", 0.0, 1.0),
    "pressbed": ("Wood049", 0.0, 0.8), "plinth": ("Marble016", 0.0, 0.55),
    "plinth2": ("Marble016", 0.0, 0.5), "plinth3": ("Marble016", 0.0, 0.5),
    "sandstone": ("Travertine009", 0.0, 0.85), "carve": ("Travertine009", 0.0, 1.0),
    "cut": ("Concrete048", 0.0, 1.0), "plaster": ("Travertine009", 0.0, 0.9),
    "card": ("Travertine009", 0.0, 0.95), "polished": ("Marble016", 0.0, 0.22),
    "forme": ("Wood049", 0.0, 0.75), "doorwood": ("Wood049", 0.0, 0.55),
    "steel": ("Metal051A", 1.0, 0.75), "mass": ("Metal051A", 1.0, 0.6),
    "lead": ("Metal051A", 1.0, 0.7), "plate": ("Metal051A", 1.0, 0.8),
    "plateengrave": ("Metal051A", 1.0, 0.65), "castiron": ("Metal051A", 1.0, 0.7),
    "cable": ("Metal051A", 1.0, 0.5), "core": ("Metal051A", 1.0, 0.45),
    "filing": ("Metal051A", 1.0, 0.55), "inlay": ("Metal051A", 1.0, 0.35),
    "framebrass": ("Metal009", 1.0, 0.45), "brass": ("Metal009", 1.0, 0.4),
    "brass2": ("Metal009", 1.0, 0.4), "seam": ("Metal051A", 1.0, 0.5),
}


def load_map(folder: str, suffix: str) -> Path | None:
    base = CC0 / folder
    if not base.exists():
        return None
    for candidate in (f"{folder}_2K-JPG_{suffix}.jpg", f"{folder}_2K-JPG_{suffix}.png"):
        path = base / candidate
        if path.exists():
            return path
    return None


def image_node(nodes, path: Path, non_color: bool, scale: float = 1.0):
    image = bpy.data.images.load(str(path), check_existing=True)
    image.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    node.extension = "REPEAT"
    nodes.id_data.links.new(coord.outputs["UV"], mapping.inputs["Vector"])
    nodes.id_data.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
    return node


def apply_pbr(material: bpy.types.Material, folder: str, metallic: float, rough_mul: float) -> bool:
    color = load_map(folder, "Color")
    if not color:
        return False
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        return False

    tex = image_node(nodes, color, False, 1.0)
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = metallic

    roughness = load_map(folder, "Roughness")
    if roughness:
        rough = image_node(nodes, roughness, True, 1.0)
        multiply = nodes.new("ShaderNodeMath")
        multiply.operation = "MULTIPLY"
        multiply.inputs[1].default_value = rough_mul
        links.new(rough.outputs["Color"], multiply.inputs[0])
        links.new(multiply.outputs["Value"], bsdf.inputs["Roughness"])

    normal = load_map(folder, "NormalGL") or load_map(folder, "NormalDX")
    if normal:
        normal_tex = image_node(nodes, normal, True, 1.0)
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.inputs["Strength"].default_value = 0.55
        links.new(normal_tex.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], bsdf.inputs["Normal"])
    return True


def dress_materials() -> dict:
    applied, kept = {}, []
    for material in bpy.data.materials:
        entry = PBR_MAP.get(material.name)
        if entry and apply_pbr(material, *entry):
            applied[material.name] = entry[0]
        else:
            kept.append(material.name)
    return {"pbr": applied, "untouched": kept}


def dress_lights(spec: dict) -> None:
    lights = [o for o in bpy.data.objects if o.type == "LIGHT"]
    for index, light in enumerate(lights):
        light.data.energy *= spec["light"]
        if index == 0:
            light.data.size = max(0.25, light.data.size * spec["key_size"])
            light.data.shape = "RECTANGLE"


def dress_world(spec: dict) -> None:
    scene = bpy.context.scene
    world = bpy.data.worlds.new("treatment-env")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    background = nodes.get("Background")
    background.inputs["Strength"].default_value = spec["env"]
    if HDRI.exists():
        env = nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(HDRI), check_existing=True)
        links.new(env.outputs["Color"], background.inputs["Color"])
    else:
        background.inputs["Color"].default_value = (0.02, 0.022, 0.03, 1)
    scene.world = world
    scene.view_settings.exposure = spec["exposure"]


def frame_camera(spec: dict, direction_hint, lens: float):
    low, high = A.mesh_bounds()
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 0.05)
    direction = Vector(direction_hint) - centre
    if direction.length < 1e-4:
        direction = Vector((0.6, -1.0, 0.5))
    direction.normalize()
    direction.z = abs(direction.z) * spec["elevation"] + 0.12
    angle = math.radians(spec["azimuth"])
    direction.x, direction.y = (direction.x * math.cos(angle) - direction.y * math.sin(angle),
                                direction.x * math.sin(angle) + direction.y * math.cos(angle))
    direction.normalize()

    horizontal = 2 * math.atan(18 / lens)
    vertical = 2 * math.atan((18 / 1.4) / lens)
    distance = radius / math.tan(min(horizontal, vertical) / 2) * spec["fit"]

    data = bpy.data.cameras.new("Cam")
    data.lens = lens
    data.sensor_width = 36
    camera = bpy.data.objects.new("Cam", data)
    bpy.context.scene.collection.objects.link(camera)
    camera.location = centre + direction * distance
    camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = camera
    return camera


def sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/art/treatments")
    parser.add_argument("--only", default="")
    parser.add_argument("--treatments", default="A,B,C")
    parser.add_argument("--samples", type=int, default=28)
    parser.add_argument("--width", type=int, default=1200)
    parser.add_argument("--height", type=int, default=860)
    args = parser.parse_args(argv)

    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    studies = [s.strip() for s in args.only.split(",") if s.strip()] or list(A.STUDIES)
    treatments = [t.strip().upper() for t in args.treatments.split(",") if t.strip()]

    receipt_path = out / "receipts.json"
    receipts = json.loads(receipt_path.read_text(encoding="utf-8")) if receipt_path.exists() else []

    for ident in studies:
        spec_study = A.STUDIES.get(ident)
        if not spec_study:
            print(f"SKIP {ident}")
            continue
        for treatment in treatments:
            spec = TREATMENTS[treatment]
            started = time.perf_counter()
            entry = {"id": ident, "treatment": treatment, "family": spec_study["family"], "name": spec_study["name"]}
            try:
                A.reset()
                scene = bpy.context.scene
                scene.cycles.samples = args.samples
                scene.render.resolution_x = args.width
                scene.render.resolution_y = args.height
                spec_study["build"]()
                dressed = dress_materials()
                dress_lights(spec)
                dress_world(spec)
                frame_camera(spec, spec_study["camera"], spec_study["lens"])

                png = out / f"{ident}-{treatment}.png"
                blend = out / f"{ident}-{treatment}.blend"
                scene.render.filepath = str(png)
                bpy.ops.wm.save_as_mainfile(filepath=str(blend))
                bpy.ops.render.render(write_still=True)
                entry.update({
                    "status": "rendered", "png": str(png), "png_bytes": png.stat().st_size, "png_sha256": sha(png),
                    "blend": str(blend), "blend_bytes": blend.stat().st_size,
                    "pbr": dressed["pbr"], "untouched": dressed["untouched"][:12],
                    "seconds": round(time.perf_counter() - started, 2),
                    "assets": {"pbr": "ambientCG CC0-1.0 (frontend/artwork-v4/assets-cc0/ambientcg)",
                               "hdri": "Poly Haven studio_small_09 CC0-1.0"},
                })
            except Exception as error:
                entry.update({"status": "failed", "error": f"{type(error).__name__}: {error}",
                              "trace": traceback.format_exc()[-700:]})
            receipts = [r for r in receipts if not (r["id"] == ident and r.get("treatment") == treatment)] + [entry]
            receipt_path.write_text(json.dumps(receipts, indent=2) + "\n", encoding="utf-8")
            print("TREAT " + json.dumps({k: entry.get(k) for k in ("id", "treatment", "status", "seconds", "error")}))

    done = sum(1 for r in receipts if r.get("status") == "rendered")
    print(f"TOTAL rendered alternatives: {done}")


if __name__ == "__main__":
    main()
