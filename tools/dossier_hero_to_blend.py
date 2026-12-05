"""Rebuild the shipped dossier hero as a Blender scene.

The current homepage hero is procedural Three.js, not a .blend: its geometry,
materials and canvas textures only exist in the browser. `frontend/lab/scene-dump/`
reads the live scene graph and posts an explicit dump; this script rebuilds it in
Blender so Cycles can render the *current* interface instead of a retired film.

    blender -b --factory-startup --python tools/dossier_hero_to_blend.py -- \
        --scene var/lab-dumps/dossier-hero-scene.json \
        --out var/blender-lab/dossier-hero.blend \
        --hdri frontend/dossier/assets/hdri/studio_small_09_2k.exr

Nothing here touches the source page, the GUI session or production media.
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


def srgb_to_linear(value: float) -> float:
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def hex_to_linear(color: int) -> tuple[float, float, float, float]:
    r = ((color >> 16) & 255) / 255
    g = ((color >> 8) & 255) / 255
    b = (color & 255) / 255
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def three_matrix(elements: list[float]) -> Matrix:
    e = elements
    return Matrix(
        (
            (e[0], e[4], e[8], e[12]),
            (e[1], e[5], e[9], e[13]),
            (e[2], e[6], e[10], e[14]),
            (e[3], e[7], e[11], e[15]),
        )
    )


def to_blender(v: Vector) -> Vector:
    """+90° about X: three's +Y becomes Blender's +Z; handedness and winding hold."""
    return Vector((v.x, -v.z, v.y))


def decode_images(images: list[dict], folder: Path) -> dict[str, Path]:
    folder.mkdir(parents=True, exist_ok=True)
    written: dict[str, Path] = {}
    for image in images:
        url = image.get("dataUrl") or ""
        if not url.startswith("data:image/"):
            continue
        header, _, payload = url.partition(",")
        suffix = header.split("/")[1].split(";")[0].replace("jpeg", "jpg")
        target = folder / f"tex-{image['uuid'][:8]}.{suffix}"
        target.write_bytes(base64.b64decode(payload))
        written[image["uuid"]] = target
    return written


def attach_texture(nodes, links, bsdf, texture, files, socket, non_color):
    image_path = files.get(texture.get("image"))
    if not image_path:
        return False
    image = bpy.data.images.load(str(image_path), check_existing=True)
    image.colorspace_settings.name = "Non-Color" if non_color else "sRGB"

    coord = nodes.new("ShaderNodeTexCoord")
    coord.location = (-1000, -280)
    mapping = nodes.new("ShaderNodeMapping")
    mapping.location = (-820, -280)
    repeat = texture.get("repeat") or [1, 1]
    offset = texture.get("offset") or [0, 0]
    mapping.inputs["Scale"].default_value = (repeat[0], repeat[1], 1.0)
    mapping.inputs["Location"].default_value = (offset[0], offset[1], 0.0)
    links.new(coord.outputs["UV"], mapping.inputs["Vector"])

    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-600, -280)
    tex.image = image
    tex.extension = "REPEAT"
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])

    if non_color:
        normal = nodes.new("ShaderNodeNormalMap")
        normal.location = (-300, -360)
        links.new(tex.outputs["Color"], normal.inputs["Color"])
        links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        links.new(tex.outputs["Color"], bsdf.inputs[socket])
    return True


def build_material(spec, textures, files, cache):
    uuid = spec["uuid"]
    if uuid in cache:
        return cache[uuid]

    mat = bpy.data.materials.new(name=f"hero-{uuid[:8]}")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        nodes.remove(node)

    output = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (-300, 0)
    links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = hex_to_linear(spec.get("color", 0xFFFFFF))
    bsdf.inputs["Metallic"].default_value = float(spec.get("metalness") or 0.0)
    bsdf.inputs["Roughness"].default_value = float(spec.get("roughness") or 0.5)
    emissive = spec.get("emissive") or 0
    if emissive:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear(emissive)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    if spec.get("transparent"):
        bsdf.inputs["Alpha"].default_value = float(spec.get("opacity") or 1.0)

    if spec.get("map") and spec["map"] in textures:
        attach_texture(nodes, links, bsdf, textures[spec["map"]], files, "Base Color", False)
    if spec.get("normalMap") and spec["normalMap"] in textures:
        attach_texture(nodes, links, bsdf, textures[spec["normalMap"]], files, "Normal", True)
    if spec.get("emissiveMap") and spec["emissiveMap"] in textures:
        attach_texture(nodes, links, bsdf, textures[spec["emissiveMap"]], files, "Emission Color", False)

    cache[uuid] = mat
    return mat


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--hdri", default=None)
    parser.add_argument("--textures", default=None)
    parser.add_argument("--side", choices=["front", "back"], default="front",
                        help="which face of the folder the camera looks at")
    parser.add_argument("--samples", type=int, default=64)
    args = parser.parse_args(argv)

    scene_path = Path(args.scene).resolve()
    if not scene_path.exists():
        raise SystemExit(f"missing scene dump: {scene_path}")
    data = json.loads(scene_path.read_text(encoding="utf-8"))
    if data.get("kind") != "VERDICT_SCENE_DUMP":
        raise SystemExit("unexpected dump format")

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    texture_dir = Path(args.textures).resolve() if args.textures else out_path.parent / "hero-textures"

    geometries = {g["uuid"]: g for g in data["geometries"]}
    materials = {m["uuid"]: m for m in data["materials"]}
    textures = {t["uuid"]: t for t in data.get("textures", [])}
    files = decode_images(data.get("images", []), texture_dir)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cache: dict[str, bpy.types.Material] = {}

    def plane_dims(entry):
        geometry = geometries.get(entry["geometry"])
        if not geometry or not geometry.get("positions"):
            return None
        positions = geometry["positions"]
        xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
        return (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)), len(positions) // 9

    # The pages are built as a printed sheet plus a slightly smaller blank backing
    # plate that sits just in front of it. Three draws them in insertion order;
    # Cycles has no such order, so the blank plate would cover the print. Drop a
    # blank plate when a textured sheet of the same size is present.
    textured = []
    for entry in data["objects"]:
        sized = plane_dims(entry)
        if not sized:
            continue
        dims, face_count = sized
        has_map = any((materials.get(m) or {}).get("map") for m in entry.get("materials") or [])
        if has_map and face_count <= 4:
            textured.append(dims)

    hidden_duplicates = set()
    for entry in data["objects"]:
        sized = plane_dims(entry)
        if not sized:
            continue
        dims, face_count = sized
        if face_count > 4:
            continue
        has_map = any((materials.get(m) or {}).get("map") for m in entry.get("materials") or [])
        if has_map:
            continue
        for other in textured:
            if all(abs(dims[i] - other[i]) <= max(0.04, other[i] * 0.04) for i in range(3)) and dims != other:
                hidden_duplicates.add(entry["uuid"])
                break

    made = 0
    skipped = 0
    for entry in data["objects"]:
        if entry["uuid"] in hidden_duplicates:
            skipped += 1
            continue
        geometry = geometries.get(entry["geometry"])
        if not geometry or not geometry.get("positions"):
            skipped += 1
            continue
        if entry.get("visible") is False:
            skipped += 1
            continue

        matrix = three_matrix(entry["matrix"])
        normal_matrix = matrix.to_3x3().inverted().transposed()
        positions = geometry["positions"]

        verts = []
        for i in range(0, len(positions), 3):
            local = Vector((positions[i], positions[i + 1], positions[i + 2]))
            verts.append(to_blender(matrix @ local))
        faces = [(i, i + 1, i + 2) for i in range(0, len(verts) - 2, 3)]

        mesh = bpy.data.meshes.new(name=f"hero-mesh-{made:02d}")
        mesh.from_pydata([tuple(v) for v in verts], [], faces)
        mesh.validate()

        uvs = geometry.get("uvs")
        if uvs and len(uvs) >= len(verts) * 2:
            layer = mesh.uv_layers.new(name="UVMap")
            for poly in mesh.polygons:
                for loop_index in poly.loop_indices:
                    vertex = mesh.loops[loop_index].vertex_index
                    layer.data[loop_index].uv = (uvs[vertex * 2], uvs[vertex * 2 + 1])

        normals = geometry.get("normals")
        if normals:
            custom = [
                tuple(to_blender(normal_matrix @ Vector((normals[i], normals[i + 1], normals[i + 2]))))
                for i in range(0, len(normals), 3)
            ]
            try:
                mesh.normals_split_custom_set_from_vertices(custom)
            except Exception:
                for poly in mesh.polygons:
                    poly.use_smooth = True

        obj = bpy.data.objects.new(name=entry.get("name") or f"hero-{made:02d}", object_data=mesh)
        scene.collection.objects.link(obj)
        made += 1

        slots = []
        for material_uuid in entry.get("materials") or []:
            spec = materials.get(material_uuid)
            if not spec:
                continue
            obj.data.materials.append(build_material(spec, textures, files, cache))
            slots.append(len(obj.data.materials) - 1)

        # Geometry groups pick the slot per face; without them every face would
        # take slot 0 and labels/textures would land on the wrong surfaces.
        groups = geometry.get("groups") or []
        if groups and len(slots) > 1:
            for poly in mesh.polygons:
                start = poly.loop_start
                chosen = 0
                for group in groups:
                    if group["start"] <= start < group["start"] + max(group["count"], 1):
                        chosen = min(group.get("materialIndex", 0), len(slots) - 1)
                        break
                poly.material_index = chosen

    if not made:
        raise SystemExit("dump contained no usable meshes")

    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.55

    if args.hdri:
        hdri = Path(args.hdri).resolve()
        if hdri.exists():
            world = bpy.data.worlds.new("hero-hdri")
            world.use_nodes = True
            background = world.node_tree.nodes.get("Background")
            nodes = world.node_tree.nodes
            env = nodes.new("ShaderNodeTexEnvironment")
            env.image = bpy.data.images.load(str(hdri), check_existing=True)
            light_path = nodes.new("ShaderNodeLightPath")
            mix = nodes.new("ShaderNodeMixRGB")
            mix.blend_type = "MIX"
            mix.inputs[1].default_value = (1, 1, 1, 1)
            mix.inputs[2].default_value = (0.0122, 0.0154, 0.0265, 1.0)  # #090b10 stage
            world.node_tree.links.new(env.outputs["Color"], mix.inputs[1])
            world.node_tree.links.new(light_path.outputs["Is Camera Ray"], mix.inputs[0])
            world.node_tree.links.new(mix.outputs["Color"], background.inputs["Color"])
            background.inputs["Strength"].default_value = 0.85
            scene.world = world

    low = Vector((math.inf, math.inf, math.inf))
    high = Vector((-math.inf, -math.inf, -math.inf))
    for obj in scene.objects:
        if obj.type != "MESH":
            continue
        for vertex in obj.data.vertices:
            point = obj.matrix_world @ vertex.co
            low = Vector((min(low[i], point[i]) for i in range(3)))
            high = Vector((max(high[i], point[i]) for i in range(3)))
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 0.001)

    camera_data = bpy.data.cameras.new("hero-camera")
    camera_data.lens = 58
    camera = bpy.data.objects.new("hero-camera", camera_data)
    scene.collection.objects.link(camera)
    # three's front faces +Z; the Y-up conversion turns that into Blender -Y, so
    # the printed face is seen from -Y unless the folder is swept the other way.
    direction = Vector((0.34, -1.0 if args.side == "front" else 1.0, 0.22)).normalized()
    camera.location = centre + direction * (radius * 3.4)
    camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera

    key_data = bpy.data.lights.new("hero-key", type="AREA")
    key_data.energy = 700 * max(radius, 1) ** 2
    key_data.size = radius * 2.2
    key = bpy.data.objects.new("hero-key", key_data)
    key.location = centre + Vector((-1.6, -2.0, 2.0)) * radius
    key.rotation_euler = (centre - key.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(key)

    scene.render.engine = "CYCLES"
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 900
    scene.render.image_settings.file_format = "PNG"

    bpy.ops.wm.save_as_mainfile(filepath=str(out_path))
    print("HERO_BUILD " + json.dumps({
        "scene": str(scene_path),
        "out": str(out_path),
        "meshes": made,
        "skipped": skipped,
        "materials": len(cache),
        "textures": len(files),
        "bounds": {"min": [round(v, 3) for v in low], "max": [round(v, 3) for v in high], "radius": round(radius, 3)},
    }))


if __name__ == "__main__":
    main()
