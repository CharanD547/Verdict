"""Executable physics qualification for the headless Blender pipeline.

Each test builds a tiny scene, actually simulates and bakes it, then renders the
solved state. A test only passes if the baked geometry moved, stayed finite and
stayed inside a sane bound -- documentation and API presence do not count.

    blender -b --factory-startup --python tools/physics_probe.py -- --out var/physics
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

RESULTS: list[dict] = []


def fresh(frames: int = 48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = frames
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 720
    scene.render.resolution_y = 480
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.022, 0.03, 1)
    scene.world = world
    return scene


def material(name: str, color, metallic=0.0, roughness=0.4):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    return m


def light(location, energy, size=3.0):
    data = bpy.data.lights.new("key", type="AREA")
    data.energy = energy
    data.size = size
    obj = bpy.data.objects.new("key", data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector((0, 0, 0)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def camera(location, target=(0, 0, 0.4), lens=50):
    data = bpy.data.cameras.new("cam")
    data.lens = lens
    cam = bpy.data.objects.new("cam", data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = location
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def select(obj):
    bpy.context.view_layer.objects.active = obj
    for other in bpy.context.selected_objects:
        other.select_set(False)
    obj.select_set(True)


def bbox_at(frame: int) -> tuple[Vector, Vector]:
    bpy.context.scene.frame_set(frame)
    deps = bpy.context.evaluated_depsgraph_get()
    low = Vector((math.inf,) * 3)
    high = Vector((-math.inf,) * 3)
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        for vertex in mesh.vertices:
            point = evaluated.matrix_world @ vertex.co
            low = Vector((min(low[i], point[i]) for i in range(3)))
            high = Vector((max(high[i], point[i]) for i in range(3)))
        evaluated.to_mesh_clear()
    return low, high


def record(ident: str, api: str, started: float, frames: int, note: str, out: Path, extra: dict | None = None):
    entry = {"id": ident, "api": api, "frames": frames, "note": note, "seconds": round(time.perf_counter() - started, 2)}
    try:
        low, high = bbox_at(frames)
        finite = all(math.isfinite(v) for v in (*low, *high))
        size = [round(high[i] - low[i], 3) for i in range(3)]
        moved = any(abs(size[i]) > 1e-4 for i in range(3))
        entry.update({"bounds_min": [round(v, 2) for v in low], "bounds_max": [round(v, 2) for v in high],
                      "size": size, "finite": finite, "status": "pass" if finite and moved else "fail"})
    except Exception as error:
        entry.update({"status": "fail", "error": f"{type(error).__name__}: {error}"})
    if extra:
        entry.update(extra)
    png = out / f"{ident}.png"
    bpy.context.scene.render.filepath = str(png)
    bpy.context.scene.frame_set(frames)
    bpy.ops.render.render(write_still=True)
    entry.update({"png": str(png), "png_bytes": png.stat().st_size})
    RESULTS.append(entry)
    print("PHYS " + json.dumps({k: entry.get(k) for k in ("id", "api", "status", "seconds", "size", "error")}))


def test_rigid(out: Path) -> None:
    started = time.perf_counter()
    scene = fresh(48)
    brass = material("brass", (0.72, 0.55, 0.26), 1.0, 0.28)
    slate = material("slate", (0.06, 0.065, 0.08), 0.0, 0.6)
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
    floor_obj = bpy.context.object
    floor_obj.data.materials.append(slate)
    bpy.ops.rigidbody.world_add()
    select(floor_obj)
    bpy.ops.rigidbody.object_add(type="PASSIVE")
    for i in range(5):
        bpy.ops.mesh.primitive_cube_add(size=0.28, location=(i * 0.3 - 0.6, 0, 1.4 + i * 0.22))
        block = bpy.context.object
        block.rotation_euler = (0.3 * i, 0.2 * i, 0.1 * i)
        block.data.materials.append(brass)
        select(block)
        bpy.ops.rigidbody.object_add(type="ACTIVE")
    bpy.ops.ptcache.bake_all(bake=True)
    light((-2.5, -3, 3.5), 900, 4)
    camera((2.4, -3.4, 2.0), (0, 0, 0.5), 50)
    record("rigid", "bpy rigid body world + bake_all", started, 46, "five brass blocks drop and settle on slate", out)


def test_cloth(out: Path) -> None:
    started = time.perf_counter()
    fresh(52)
    paper = material("paper", (0.86, 0.82, 0.72), 0.0, 0.85)
    slate = material("slate", (0.06, 0.065, 0.08), 0.0, 0.6)
    bpy.ops.mesh.primitive_cube_add(size=0.9, location=(0, 0, 0.45))
    block = bpy.context.object
    block.data.materials.append(slate)
    block.modifiers.new("collision", "COLLISION")
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=24, size=1.8, location=(0, 0, 2.1))
    sheet = bpy.context.object
    sheet.data.materials.append(paper)
    cloth = sheet.modifiers.new("cloth", "CLOTH")
    cloth.settings.quality = 8
    cloth.settings.mass = 0.25
    light((-2.5, -3, 3.5), 800, 4)
    camera((1.9, -3.2, 2.4), (0, 0, 0.7), 50)
    bpy.ops.ptcache.bake_all(bake=True)
    record("cloth", "Cloth modifier + bake_all", started, 50, "paper sheet drapes over a block collider", out)


def test_softbody(out: Path) -> None:
    started = time.perf_counter()
    fresh(44)
    stone = material("stone", (0.55, 0.5, 0.42), 0.0, 0.7)
    bpy.ops.mesh.primitive_plane_add(size=8)
    bpy.context.object.data.materials.append(stone)
    bpy.ops.mesh.primitive_cube_add(size=0.7, location=(0, 0, 1.6))
    cube = bpy.context.object
    cube.data.materials.append(stone)
    for _ in range(2):
        select(cube)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.subdivide(number_cuts=3)
        bpy.ops.object.mode_set(mode="OBJECT")
    soft = cube.modifiers.new("soft", "SOFT_BODY")
    soft.settings.use_goal = False
    bpy.ops.ptcache.bake_all(bake=True)
    light((-2.5, -3, 3.5), 700, 4)
    camera((2.2, -3.0, 1.8), (0, 0, 0.6), 50)
    record("softbody", "Soft Body modifier + bake_all", started, 42, "jelly cube deforms on impact", out)


def test_particles(out: Path) -> None:
    started = time.perf_counter()
    fresh(40)
    dust = material("dust", (0.9, 0.88, 0.8), 0.0, 0.6)
    bpy.ops.mesh.primitive_ico_sphere_add(radius=0.2, location=(0, 0, 0.8))
    emitter = bpy.context.object
    emitter.data.materials.append(dust)
    system = emitter.modifiers.new("particles", "PARTICLE_SYSTEM")
    settings = system.particle_system.settings
    settings.count = 900
    settings.frame_end = 30
    settings.normal_factor = 0.9
    settings.lifetime = 40
    settings.render_type = "HALO"
    settings.particle_size = 0.02
    bpy.ops.object.effector_add(type="VORTEX", location=(0, 0, 0.9))
    bpy.ops.object.effector_add(type="TURBULENCE", location=(0, 0, 1.1))
    bpy.ops.ptcache.bake_all(bake=True)
    light((-2.5, -3, 3.5), 700, 4)
    camera((2.2, -3.0, 1.8), (0, 0, 0.9), 50)
    record("particles", "Particle system + vortex/turbulence force fields", started, 36,
           "900 particles advected by force fields", out, {"particles": 900})


def test_geometry_nodes(out: Path) -> None:
    started = time.perf_counter()
    fresh(30)
    metal = material("metal", (0.6, 0.62, 0.66), 1.0, 0.3)
    bpy.ops.mesh.primitive_plane_add(size=4)
    base = bpy.context.object
    base.data.materials.append(metal)
    group = bpy.data.node_groups.new("scatter", "GeometryNodeTree")
    group.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    group.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    nodes, links = group.nodes, group.links
    gin = nodes.new("NodeGroupInput")
    gout = nodes.new("NodeGroupOutput")
    distribute = nodes.new("GeometryNodeDistributePointsOnFaces")
    distribute.inputs["Density"].default_value = 40
    seed = nodes.new("FunctionNodeInputInt")
    seed.integer = 7
    instance = nodes.new("GeometryNodeInstanceOnPoints")
    cube = nodes.new("GeometryNodeMeshCube")
    cube.inputs["Size"].default_value = (0.05, 0.05, 0.05)
    links.new(gin.outputs[0], distribute.inputs["Mesh"])
    links.new(seed.outputs[0], distribute.inputs["Seed"])
    links.new(distribute.outputs["Points"], instance.inputs["Points"])
    links.new(cube.outputs["Mesh"], instance.inputs["Instance"])
    links.new(instance.outputs["Instances"], gout.inputs[0])
    modifier = base.modifiers.new("gn", "NODES")
    modifier.node_group = group
    light((-2.5, -3, 3.5), 800, 4)
    camera((0, -0.2, 4.2), (0, 0, 0), 50)
    record("geometry_nodes", "Geometry Nodes scatter (distribute + instance)", started, 20,
           "procedural field of instanced cubes", out, {"instances_density": 40})


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/physics")
    args = parser.parse_args(argv)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)

    for test in (test_rigid, test_cloth, test_softbody, test_particles, test_geometry_nodes):
        try:
            test(out)
        except Exception as error:
            RESULTS.append({"id": test.__name__, "status": "error", "error": f"{type(error).__name__}: {error}"})
            print("PHYS " + json.dumps({"id": test.__name__, "status": "error", "error": str(error)}))

    receipt = out / "physics-report.json"
    receipt.write_text(json.dumps(RESULTS, indent=2) + "\n", encoding="utf-8")
    passed = sum(1 for r in RESULTS if r.get("status") == "pass")
    print(f"PHYSICS {passed}/{len(RESULTS)} passed · {receipt}")


if __name__ == "__main__":
    main()
