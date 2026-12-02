"""Procedural Blender source for three synthetic Mortgage visual directions.
No external assets. Run Blender 5.2 headless; output stays under GP_OUT.
"""
import math
import os
import bpy

ROOT = os.environ.get("GP_OUT", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "_blender")
print("GP_OUT", ROOT)

PAPER = (0.91, 0.88, 0.81, 1)
INK = (0.055, 0.06, 0.065, 1)
METAL = (0.56, 0.57, 0.57, 1)
RED = (0.72, 0.055, 0.035, 1)
CONCRETE = (0.54, 0.53, 0.50, 1)
FIBER = (0.12, 0.25, 0.26, 1)
FIBER2 = (0.20, 0.20, 0.19, 1)
FIBER3 = (0.66, 0.58, 0.45, 1)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for item in list(collection):
            if item.users == 0:
                collection.remove(item)


def material(name, color, metallic=0.0, roughness=0.45, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = 0.5
    return mat


def cube(name, location, dimensions, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    obj.data.materials.append(mat)
    return obj


def sphere(name, location, radius, mat, segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def cylinder(name, location, radius, depth, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def setup_render():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.cycles.device = "CPU"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.world.color = (0.91, 0.88, 0.81)
    scene.render.image_settings.color_mode = "RGBA"
    # Product-studio lighting; no external HDR or image dependency.
    bpy.ops.object.light_add(type="AREA", location=(-3.5, -4.0, 5.5))
    key = bpy.context.object
    key.name = "Key"
    key.data.energy = 850
    key.data.size = 4.5
    bpy.ops.object.light_add(type="AREA", location=(4.5, 2.5, 3.5))
    fill = bpy.context.object
    fill.name = "Fill"
    fill.data.energy = 420
    fill.data.size = 5.0
    bpy.ops.object.light_add(type="AREA", location=(0.5, 5.0, 1.5))
    rim = bpy.context.object
    rim.name = "Rim"
    rim.data.energy = 280
    rim.data.size = 3.0
    bpy.ops.object.camera_add(location=(5.2, -6.4, 4.5), rotation=(1.08, 0.0, 0.62))
    camera = bpy.context.object
    camera.name = "Camera"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 6.8
    scene.camera = camera
    return scene


def render_state(scene, directory, name, state):
    directory = os.path.join(ROOT, directory, "rendered")
    os.makedirs(directory, exist_ok=True)
    scene.render.filepath = os.path.join(directory, f"{name}-state-{state}.png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", scene.render.filepath)


def build_direction_a():
    clear_scene()
    scene = setup_render()
    metal = material("Anodized brushed metal", METAL, metallic=0.82, roughness=0.27)
    dark = material("Dark metal", INK, metallic=0.65, roughness=0.38)
    paper = material("Archival paper", PAPER, metallic=0.0, roughness=0.72)
    red = material("Arrestor red", RED, metallic=0.12, roughness=0.34, emission=RED)
    token = material("Independent review token", (0.93, 0.89, 0.78, 1), metallic=0.15, roughness=0.4)
    cube("Press base", (0, 0, -0.24), (6.4, 3.5, 0.35), dark)
    cube("Press top", (0, 0, 0.04), (5.9, 3.1, 0.12), metal)
    committed = cube("Committed disclosure", (-1.22, 0.15, 0.34), (1.75, 1.95, 0.055), paper)
    proposed = cube("Proposed disclosure", (1.22, -0.15, 0.38), (1.75, 1.95, 0.055), paper, rotation=(0, 0, 0.025))
    # Engraved-like marks without text textures; HTML carries exact semantic facts.
    for obj, x in ((committed, -1.22), (proposed, 1.22)):
        for i in range(5):
            cube(f"Document mark {obj.name} {i}", (x, -0.58 + i * 0.25, obj.location.z + 0.035), (0.85, 0.025, 0.012), dark)
    arrestor = cube("Red arrestor", (0, 0.25, 0.68), (0.24, 1.75, 0.28), red)
    cylinder("Arrestor pin", (0, 0.25, 0.42), 0.12, 0.35, metal)
    review = cube("Independent review token", (0, -1.15, 0.55), (0.65, 0.48, 0.12), token)
    review.rotation_euler.z = math.radians(45)
    review.hide_render = True
    # Closed no-funding base: no release slot.
    cube("Closed base front", (0, -1.62, 0.12), (5.9, 0.12, 0.35), dark)
    for state in range(4):
        inward = 0.22 * state
        committed.location.x = -1.22 + inward * 0.45
        proposed.location.x = 1.22 - inward * 0.45
        arrestor.location.z = 0.68 - (0.27 if state >= 2 else 0.0)
        review.hide_render = state < 3
        render_state(scene, "direction-a", "a", state)
    committed.location.x = -1.22
    proposed.location.x = 1.22
    arrestor.location.z = 0.68
    review.hide_render = True
    scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "direction-a.blend"))


def bezier_curve(name, points, mat, depth=0.065):
    curve_data = bpy.data.curves.new(name, type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = 24
    curve_data.bevel_depth = depth
    curve_data.bevel_resolution = 6
    curve_data.use_fill_caps = True
    spline = curve_data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for index, point in enumerate(points):
        item = spline.bezier_points[index]
        item.co = point
        item.handle_left_type = "AUTO"
        item.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_direction_b():
    clear_scene()
    scene = setup_render()
    scene.camera.data.ortho_scale = 6.2
    paper = material("Paper evidence", PAPER, roughness=0.66)
    fiber_mats = [material("Fiber lender", FIBER, roughness=0.38), material("Fiber title", FIBER2, roughness=0.45), material("Fiber insurance", FIBER3, roughness=0.42)]
    core = material("Evidence core", (0.92, 0.90, 0.83, 1), roughness=0.5)
    red = material("Mismatch knot red", RED, metallic=0.1, roughness=0.36, emission=RED)
    human = material("Independent human gate", (0.86, 0.78, 0.59, 1), metallic=0.18, roughness=0.42)
    cube("Committed paired evidence", (-0.62, 0.0, -0.25), (0.75, 1.75, 0.12), paper)
    cube("Proposed paired evidence", (0.62, 0.0, -0.25), (0.75, 1.75, 0.12), paper)
    sphere("Evidence core", (0, 0, 0), 0.23, core)
    braid = []
    for strand in range(3):
        phase = strand * (2 * math.pi / 3)
        points = []
        for i in range(13):
            t = i / 12
            angle = phase + t * math.pi * 3.2
            x = math.cos(angle) * 1.45
            y = math.sin(angle) * 1.45
            z = -1.35 + t * 2.7
            points.append((x, y, z))
        obj = bezier_curve(f"Braid strand {strand + 1}", points, fiber_mats[strand])
        braid.append(obj)
    knot = sphere("Mismatch knot", (1.28, 0.0, 0.65), 0.18, red)
    gate = cube("Independent human gate", (0, 0, 1.55), (1.2, 1.2, 0.12), human, rotation=(0, 0, math.radians(45)))
    cube("No funding closed base", (0, 0, -1.55), (2.8, 2.8, 0.12), material("Closed base", INK, roughness=0.55))
    root = bpy.data.objects.new("EvidenceBraid", None)
    bpy.context.collection.objects.link(root)
    for obj in list(braid) + [knot, gate]:
        obj.parent = root
    # Export semantic, procedural GLB before rendering states.
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "direction-b.blend"))
    os.makedirs(os.path.join(ROOT, "direction-b", "rendered"), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "direction-b", "rendered", "evidence-braid.glb"), export_format="GLB", export_apply=True)
    # Keep unrelated scenery out of the state renders.
    for obj in (knot, gate):
        obj.hide_render = False
    for state in range(4):
        tighten = 0.08 * state
        for index, obj in enumerate(braid):
            obj.scale = (1.0 - tighten, 1.0 - tighten, 1.0)
        knot.location.z = 0.65 + (0.12 if state >= 2 else 0.0)
        knot.hide_render = state < 2
        gate.hide_render = state < 3
        render_state(scene, "direction-b", "b", state)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "direction-b.blend"))


def build_direction_c():
    clear_scene()
    scene = setup_render()
    scene.camera.location = (7.2, -7.0, 6.2)
    scene.camera.rotation_euler = (1.02, 0.0, 0.78)
    scene.camera.data.ortho_scale = 7.0
    concrete = material("Concrete", CONCRETE, roughness=0.82)
    dark_concrete = material("Dark concrete", (0.20, 0.22, 0.22, 1), roughness=0.78)
    paper = material("Section paper", PAPER, roughness=0.7)
    ink = material("Ink", INK, roughness=0.6)
    red = material("Fault red", RED, roughness=0.4, emission=RED)
    human = material("Review layer", (0.86, 0.78, 0.59, 1), roughness=0.5)
    cube("Closed base", (0, 0, -1.25), (4.8, 3.4, 0.28), dark_concrete)
    committed = cube("Committed stratum", (0, 0, -0.85), (4.2, 2.7, 0.32), concrete)
    proposed = cube("Proposed stratum", (0.12, 0.1, -0.48), (4.0, 2.5, 0.18), paper)
    finding = cube("Finding stratum", (-0.1, -0.05, -0.12), (3.6, 2.1, 0.14), ink)
    human_layer = cube("Independent review stratum", (0.05, 0.05, 0.18), (3.3, 1.8, 0.12), human)
    fault = cube("Discrepancy fault", (0.8, -0.2, 0.28), (0.12, 2.25, 0.55), red, rotation=(0, math.radians(8), 0))
    fault.hide_render = False
    human_layer.hide_render = True
    # Fine hatch marks, not gratuitous cards or glow.
    for i in range(10):
        cube(f"Hatch {i}", (-1.65 + i * 0.36, 1.24, -0.1 + i * 0.005), (0.18, 0.03, 0.04), ink, rotation=(0, math.radians(45), 0))
    for state in range(4):
        proposed.location.x = 0.12 + state * 0.025
        finding.location.z = -0.12 + state * 0.025
        fault.scale = (1.0 + state * 0.08, 1.0, 1.0 + state * 0.08)
        human_layer.hide_render = state < 3
        render_state(scene, "direction-c", "c", state)
    proposed.location.x = 0.12
    finding.location.z = -0.12
    fault.scale = (1, 1, 1)
    human_layer.hide_render = True
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "direction-c.blend"))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    build_direction_a()
    build_direction_b()
    build_direction_c()
    print("DONE", ROOT)
