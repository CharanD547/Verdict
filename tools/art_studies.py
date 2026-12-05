"""Eighteen original Cycles artwork studies, three per creative family.

Each study builds its own scene from primitives (no reconstructed dossier
geometry), lights it, frames it, saves an isolated .blend and renders a PNG with
a receipt. Nothing here writes to production media.

    blender -b --factory-startup --python tools/art_studies.py -- --out var/art/studies [--only p1,o2]

Studies
    p1-p3 photoreal documents        a1-a3 architectural models
    o1-o3 examination optics         e1-e3 editorial print
    s1-s3 sculptural evidence        x1-x3 experimental forms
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
from mathutils import Euler, Vector

STUDIES: dict[str, dict] = {}


def study(ident: str, family: str, name: str, note: str, camera: tuple, lens: float = 55.0):
    def register(fn):
        STUDIES[ident] = {
            "id": ident, "family": family, "name": name, "note": note,
            "camera": camera, "lens": lens, "build": fn,
        }
        return fn
    return register


# ---------------------------------------------------------------- helpers

def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPTIX"
    except TypeError:
        pass
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 1000
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"


def mat(name: str, color: tuple, roughness: float = 0.45, metallic: float = 0.0,
        transmission: float = 0.0, ior: float = 1.45, emission: tuple | None = None,
        sheen: float = 0.0, noise: float | None = None) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if transmission:
        bsdf.inputs["Transmission Weight"].default_value = transmission
        bsdf.inputs["IOR"].default_value = ior
    if sheen:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    if noise is not None:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = noise
        tex.inputs["Detail"].default_value = 6.0
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.22
        material.node_tree.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        material.node_tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return material


def box(size, location=(0, 0, 0), rotation=(0, 0, 0), material=None, name="box", bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.scale = size
    obj.name = name
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 3
    if material:
        obj.data.materials.append(material)
    return obj


def cyl(radius, depth, location=(0, 0, 0), rotation=(0, 0, 0), material=None, name="cyl", verts=64):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth,
                                        location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    return obj


def sph(radius, location=(0, 0, 0), material=None, name="sph"):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=location, segments=48, ring_count=24)
    obj = bpy.context.object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    return obj


def torus(major, minor, location=(0, 0, 0), rotation=(0, 0, 0), material=None, name="torus"):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                     location=location, rotation=rotation,
                                     major_segments=64, minor_segments=16)
    obj = bpy.context.object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    return obj


def text(body: str, size: float, location=(0, 0, 0), rotation=(0, 0, 0), extrude=0.002,
         material=None, name="text", align="CENTER"):
    curve = bpy.data.curves.new(name, type="FONT")
    curve.body = body
    curve.size = size
    curve.align_x = align
    curve.align_y = "CENTER"
    curve.extrude = extrude
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = Euler(rotation)
    if material:
        obj.data.materials.append(material)
    return obj


def area_light(location, energy, size, rotation=(0, 0, 0), color=(1, 1, 1), name="key"):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy * 0.62
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = Euler(rotation)
    return obj


def aim(obj, target=(0, 0, 0)) -> None:
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def stage_floor(material, size=40.0, z=0.0):
    return box((size, size, 0.2), (0, 0, z - 0.1), material=material, name="stage")


FIT = True


def mesh_bounds():
    low = Vector((1e9, 1e9, 1e9))
    high = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        # The studio stage is tens of units wide; including it would frame the
        # set instead of the subject.
        if max(obj.dimensions) > 8.0:
            continue
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            low = Vector((min(low[i], point[i]) for i in range(3)))
            high = Vector((max(high[i], point[i]) for i in range(3)))
    return low, high


def camera(location, target, lens):
    """Frame the built geometry automatically: the tuple is a viewing direction,
    not a distance, so a study cannot stare past its own subject."""
    data = bpy.data.cameras.new("Cam")
    data.lens = lens
    data.sensor_width = 36
    obj = bpy.data.objects.new("Cam", data)
    bpy.context.scene.collection.objects.link(obj)
    low, high = mesh_bounds()
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 0.05)
    if FIT:
        horizontal = 2 * math.atan(18 / lens)
        vertical = 2 * math.atan((18 / 1.4) / lens)
        distance = radius / math.tan(min(horizontal, vertical) / 2) * 1.14
        direction = Vector(location) - centre
        if direction.length < radius * 1.2:
            direction = Vector((0.55, -1.0, 0.45))
        direction.normalize()
        obj.location = centre + direction * distance
        aim(obj, centre)
    else:
        obj.location = location
        aim(obj, target)
    bpy.context.scene.camera = obj
    return obj


def world(color=(0.006, 0.008, 0.013), strength=1.0):
    scene = bpy.context.scene
    w = bpy.data.worlds.new("W")
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength
    scene.world = w


# ---------------------------------------------------------------- family 1: photoreal documents

@study("p1", "photoreal", "Arrestor on Slate",
       "A machined brass arrestor pinning a sheaf of closing paper to a slate bench; macro three-quarter view.",
       camera=(0.62, -1.55, 0.72), lens=85)
def p1():
    world((0.004, 0.005, 0.008))
    slate = mat("slate", (0.055, 0.062, 0.075), 0.62, noise=120)
    brass = mat("brass", (0.72, 0.55, 0.26), 0.24, 1.0, noise=200)
    paper = mat("paper", (0.86, 0.82, 0.72), 0.85, noise=340)
    ink = mat("ink", (0.02, 0.02, 0.03), 0.7)
    stage_floor(slate, 30)
    for i in range(7):
        box((0.5, 0.62 - i * 0.004, 0.012), (i * 0.002, i * 0.003, 0.012 * (i + 1)),
            (0, 0, i * 0.03), paper, f"sheet{i}", bevel=0.002)
    text("$615.00", 0.07, (0.02, -0.06, 0.098), (0, 0, 0.06), 0.0008, ink, "figure")
    text("SPECIMEN M\u00b7495", 0.026, (0.02, 0.16, 0.098), (0, 0, 0.06), 0.0006, ink, "label")
    cyl(0.055, 0.16, (0.06, 0.1, 0.2), (0, 0, 0), brass, "post")
    torus(0.19, 0.028, (0.06, 0.1, 0.14), (0, 0, 0), brass, "collar")
    torus(0.13, 0.016, (0.06, 0.1, 0.235), (0, 0, 0), brass, "cap")
    cyl(0.012, 0.42, (0.22, 0.22, 0.2), (0.5, 0.2, 0), brass, "needle")
    area_light((-1.4, -1.9, 2.2), 900, 2.2, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.1))
    area_light((1.8, -0.6, 1.1), 260, 1.6, color=(0.8, 0.88, 1.0), name="rim")
    aim(bpy.data.objects["rim"], (0, 0, 0.1))


@study("p2", "photoreal", "Carved Ledger Stone",
       "A sandstone slab with numerals cut into it, lit raking so the incisions read as depth.",
       camera=(1.35, -1.15, 0.34), lens=70)
def p2():
    world((0.003, 0.004, 0.006))
    stone = mat("sandstone", (0.52, 0.45, 0.34), 0.78, noise=60)
    carve = mat("carve", (0.16, 0.14, 0.11), 0.9, noise=90)
    stage_floor(stone, 30)
    box((1.5, 0.9, 0.16), (0, 0, 0.08), material=stone, name="slab", bevel=0.012)
    text("615", 0.42, (0, 0.02, 0.175), (0, 0, 0), 0.006, carve, "big")
    text("CURE HELD", 0.075, (0, -0.3, 0.168), (0, 0, 0), 0.004, carve, "sub")
    text("495", 0.13, (0.63, 0.42, 0.168), (0, 0, 0), 0.004, carve, "small")
    area_light((-1.9, -0.5, 0.28), 420, 0.5, color=(1.0, 0.93, 0.82), name="rake")
    aim(bpy.data.objects["rake"], (0, 0, 0.14))
    area_light((0.6, 1.6, 1.2), 120, 2.0, color=(0.7, 0.8, 1.0), name="fill")
    aim(bpy.data.objects["fill"], (0, 0, 0.14))


@study("p3", "photoreal", "Wax-Sealed Linen Folio",
       "Macro of a linen-bound folio closed with a crimson wax seal and brass corner tabs.",
       camera=(0.55, -1.0, 0.55), lens=100)
def p3():
    world((0.005, 0.006, 0.009))
    linen = mat("linen", (0.10, 0.11, 0.14), 0.92, noise=520)
    brass = mat("brass2", (0.70, 0.54, 0.28), 0.28, 1.0, noise=180)
    wax = mat("wax", (0.42, 0.045, 0.06), 0.42, 0.0, 0.12, 1.5, noise=200)
    stage_floor(mat("bench", (0.03, 0.033, 0.04), 0.7, noise=200), 24)
    box((0.62, 0.86, 0.09), (0, 0, 0.045), material=linen, name="folio", bevel=0.008)
    for x, y in ((-0.29, 0.41), (0.29, 0.41), (-0.29, -0.41), (0.29, -0.41)):
        box((0.07, 0.07, 0.006), (x, y, 0.092), material=brass, name="tab", bevel=0.004)
    cyl(0.075, 0.022, (0.0, -0.02, 0.098), material=wax, name="seal", verts=96)
    text("M", 0.055, (0.0, -0.02, 0.112), (0, 0, 0), 0.004, brass, "sealmark")
    cyl(0.012, 0.12, (0.22, -0.12, 0.12), (0, 0, 0.9), brass, "pencil")
    area_light((-0.9, -1.2, 1.3), 520, 1.1, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.06))
    area_light((0.9, 0.6, 0.8), 180, 1.2, color=(1.0, 0.86, 0.72), name="warm")
    aim(bpy.data.objects["warm"], (0, 0, 0.06))


# ---------------------------------------------------------------- family 2: architecture

@study("a1", "architecture", "Section A\u2013A",
       "A cut section model in white card: piers, floor plates and a void where a room should be.",
       camera=(1.6, -2.2, 1.25), lens=50)
def a1():
    world((0.02, 0.024, 0.03), 0.6)
    card = mat("card", (0.82, 0.80, 0.74), 0.7, noise=400)
    cut = mat("cut", (0.55, 0.52, 0.47), 0.85, noise=300)
    floor = mat("modelfloor", (0.09, 0.1, 0.12), 0.6)
    stage_floor(floor, 30)
    for i, x in enumerate((-0.9, -0.3, 0.3, 0.9)):
        h = (0.7, 1.15, 0.95, 0.55)[i]
        box((0.16, 0.9, h), (x, 0, h / 2 + 0.1), material=card, name=f"pier{i}", bevel=0.004)
    for z in (0.42, 0.78):
        box((2.1, 0.9, 0.05), (0, 0, z), material=card, name=f"plate{z}", bevel=0.003)
    box((0.5, 0.9, 0.36), (0.62, 0, 0.6), material=cut, name="void", bevel=0.003)
    box((2.2, 0.02, 0.5), (0, 0.46, 0.4), material=cut, name="sectionface")
    text("A\u2013A", 0.1, (-0.95, -0.52, 0.1), (1.5708, 0, 0), 0.002, cut, "bubble")
    area_light((-1.8, -2.4, 2.6), 900, 2.4, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.6))
    area_light((1.6, 1.4, 1.9), 300, 2.0, color=(0.85, 0.9, 1.0), name="fill")
    aim(bpy.data.objects["fill"], (0, 0, 0.6))


@study("a2", "architecture", "Suspended Plates",
       "Four framed plates hanging on brass rods above a plinth, each rotated on its own axis.",
       camera=(1.25, -1.9, 1.05), lens=60)
def a2():
    world((0.008, 0.01, 0.016))
    frame = mat("framebrass", (0.62, 0.47, 0.24), 0.32, 1.0, noise=220)
    plate = mat("plate", (0.16, 0.18, 0.22), 0.55, noise=380)
    stone = mat("plinth", (0.07, 0.075, 0.085), 0.65, noise=150)
    stage_floor(stone, 30)
    box((0.9, 0.9, 0.12), (0, 0, 0.06), material=stone, name="plinth", bevel=0.008)
    for i in range(4):
        z = 0.35 + i * 0.24
        angle = -0.22 + i * 0.15
        box((0.78, 0.02, 0.5), (0, 0.12 + i * 0.01, z), (0, 0, angle), frame, f"plate{i}", bevel=0.006)
        box((0.7, 0.006, 0.42), (0, 0.10 + i * 0.01, z), (0, 0, angle), plate, f"face{i}")
        cyl(0.004, 0.9, (0.0, 0.16 + i * 0.01, z + 0.45), material=frame, name=f"rod{i}", verts=16)
    area_light((-1.2, -1.6, 1.8), 620, 1.6, name="key")
    aim(bpy.data.objects["key"], (0, 0.1, 0.7))
    area_light((1.4, 0.8, 1.0), 220, 1.4, color=(1.0, 0.88, 0.75), name="warm")
    aim(bpy.data.objects["warm"], (0, 0.1, 0.7))


@study("a3", "architecture", "Corridor of Authority",
       "A one-point corridor of doors in a plaster model; the last door is walled shut.",
       camera=(0, -0.15, 0.62), lens=28)
def a3():
    world((0.012, 0.014, 0.02), 0.5)
    plaster = mat("plaster", (0.72, 0.70, 0.66), 0.82, noise=500)
    wood = mat("doorwood", (0.14, 0.1, 0.08), 0.55, noise=260)
    shut = mat("shut", (0.55, 0.10, 0.10), 0.8)
    stage_floor(plaster, 30)
    box((1.1, 3.6, 0.04), (0, 1.7, 0.02), material=plaster, name="ground")
    for side in (-1, 1):
        box((0.05, 3.6, 1.4), (side * 0.55, 1.7, 0.72), material=plaster, name=f"wall{side}")
    for i in range(5):
        y = 0.5 + i * 0.62
        box((0.03, 0.34, 0.62), (0.0, y, 0.33), material=wood, name=f"door{i}", bevel=0.004)
    box((1.1, 0.06, 1.4), (0, 3.3, 0.72), material=shut, name="wallshut")
    text("RELEASE", 0.09, (0, 3.22, 1.0), (1.5708, 0, 0), 0.002, plaster, "sign")
    area_light((0, 0.2, 1.9), 420, 1.4, name="key")
    aim(bpy.data.objects["key"], (0, 1.8, 0.4))
    area_light((0.4, 3.0, 1.2), 120, 0.8, color=(1.0, 0.75, 0.6), name="end")
    aim(bpy.data.objects["end"], (0, 3.2, 0.6))


# ---------------------------------------------------------------- family 3: optics

@study("o1", "optics", "Meniscus Over Evidence",
       "A thick glass meniscus bending the printed figure beneath it, with a caustic hotspot.",
       camera=(0.35, -0.95, 0.5), lens=90)
def o1():
    world((0.004, 0.005, 0.008))
    glass = mat("glass", (0.92, 0.95, 1.0), 0.02, 0.0, 1.0, 1.52)
    paper = mat("page", (0.88, 0.85, 0.76), 0.88, noise=420)
    ink = mat("pageink", (0.03, 0.03, 0.04), 0.75)
    stage_floor(mat("desk", (0.04, 0.045, 0.055), 0.55, noise=180), 26)
    box((1.1, 0.8, 0.008), (0, 0, 0.004), material=paper, name="page")
    text("$615.00", 0.085, (0.0, 0.06, 0.011), (0, 0, 0.03), 0.0008, ink, "fig")
    text("SEPARATE $495.00", 0.038, (0.0, -0.14, 0.011), (0, 0, 0.03), 0.0006, ink, "sub")
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.2, location=(0.05, 0.02, 0.2))
    lens = bpy.context.object
    lens.scale = (1.0, 1.0, 0.32)
    lens.data.materials.append(glass)
    lens.name = "meniscus"
    area_light((-0.7, -1.0, 1.4), 800, 0.9, name="key")
    aim(bpy.data.objects["key"], (0.05, 0.02, 0.05))
    area_light((1.0, 0.7, 0.5), 160, 0.8, color=(0.7, 0.85, 1.0), name="cool")
    aim(bpy.data.objects["cool"], (0.05, 0.02, 0.05))


@study("o2", "optics", "Spectral Split",
       "A glass prism breaking a slit of light into bands across a printed tolerance strip.",
       camera=(0.55, -1.15, 0.45), lens=75)
def o2():
    world((0.002, 0.003, 0.005))
    glass = mat("prism", (0.95, 0.97, 1.0), 0.01, 0.0, 1.0, 1.6)
    paper = mat("strip", (0.05, 0.055, 0.07), 0.7)
    stage_floor(mat("opticsbench", (0.02, 0.024, 0.03), 0.5), 24)
    box((1.1, 0.6, 0.02), (0, 0, 0.01), material=paper, name="bench")
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.22, depth=0.36, location=(0.0, 0.06, 0.2))
    prism = bpy.context.object
    prism.rotation_euler = Euler((math.radians(96), 0, math.radians(24)))
    prism.data.materials.append(glass)
    prism.name = "prism"
    spectrum = [(0.95, 0.15, 0.1), (0.95, 0.55, 0.12), (0.9, 0.85, 0.2),
                (0.25, 0.8, 0.35), (0.2, 0.55, 0.95), (0.45, 0.25, 0.85)]
    for i, color in enumerate(spectrum):
        glow = mat(f"band{i}", color, 0.4, 0.0, 0.0, 1.45, emission=color)
        box((0.34, 0.012 + i * 0.004, 0.004), (0.42, -0.22 + i * 0.05, 0.022),
            (0, 0, -0.5), glow, f"band{i}")
    bar = mat("slit", (1, 1, 1), 0.3, 0.0, 0.0, 1.45, emission=(1, 1, 1))
    box((0.02, 0.3, 0.02), (-0.55, 0.08, 0.16), (0, 0, 0), bar, "slit")
    area_light((-0.9, -0.9, 1.2), 500, 0.8, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.1))
    area_light((0.6, 0.9, 0.7), 120, 0.7, color=(0.7, 0.8, 1.0), name="fill")
    aim(bpy.data.objects["fill"], (0, 0, 0.1))


@study("o3", "optics", "Caliper Jaws",
       "Macro on machined caliper jaws closing on a paper edge; shallow depth of field.",
       camera=(0.28, -0.62, 0.3), lens=110)
def o3():
    world((0.004, 0.005, 0.008))
    steel = mat("steel", (0.55, 0.57, 0.6), 0.22, 1.0, noise=260)
    paper = mat("edgepaper", (0.85, 0.8, 0.7), 0.9, noise=500)
    stage_floor(mat("mat", (0.03, 0.032, 0.04), 0.6, noise=200), 20)
    box((0.9, 0.22, 0.06), (0, -0.18, 0.06), material=steel, name="jawL", bevel=0.004)
    box((0.9, 0.22, 0.06), (0, 0.18, 0.06), material=steel, name="jawR", bevel=0.004)
    box((0.32, 0.005, 0.5), (0.02, 0.02, 0.3), (0, 0, 0.02), paper, "sheet", bevel=0.001)
    for i in range(9):
        box((0.006, 0.16, 0.004), (-0.36 + i * 0.09, -0.18, 0.093), material=steel, name=f"tickL{i}")
    cyl(0.03, 0.36, (0.42, 0, 0.05), (0, 1.5708, 0), steel, "beam", verts=48)
    text("0.5", 0.045, (0.02, 0.42, 0.02), (1.5708, 0, 0), 0.001, steel, "reading")
    area_light((-0.5, -0.7, 0.9), 480, 0.5, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.1))
    area_light((0.7, 0.4, 0.6), 140, 0.6, color=(0.75, 0.85, 1.0), name="rim")
    aim(bpy.data.objects["rim"], (0, 0, 0.1))


# ---------------------------------------------------------------- family 4: editorial print

@study("e1", "editorial", "Letterpress Forme",
       "A printer's forme of type blocks under raking light, one block inked crimson.",
       camera=(1.1, -1.4, 0.95), lens=55)
def e1():
    world((0.006, 0.007, 0.01))
    woodblock = mat("forme", (0.22, 0.17, 0.13), 0.8, noise=240)
    lead = mat("lead", (0.62, 0.63, 0.66), 0.35, 1.0, noise=180)
    crimson = mat("crimson", (0.5, 0.05, 0.07), 0.55)
    stage_floor(mat("pressbed", (0.05, 0.05, 0.06), 0.7, noise=200), 26)
    box((1.2, 0.9, 0.06), (0, 0, 0.03), material=woodblock, name="forme", bevel=0.004)
    for row in range(4):
        for col in range(6):
            material = crimson if (row == 2 and col in (2, 3)) else lead
            box((0.14, 0.14, 0.12), (-0.42 + col * 0.17, -0.3 + row * 0.17, 0.12),
                (0, 0, 0.04 * ((row + col) % 3 - 1)), material, f"block{row}{col}", bevel=0.004)
    cyl(0.09, 0.5, (0, 0.55, 0.12), (0, 1.5708, 0), lead, "roller", verts=64)
    text("HELD", 0.12, (-0.42, -0.3, 0.19), (0, 0, 0), 0.002, lead, "word")
    area_light((-1.3, -1.3, 1.2), 760, 1.2, color=(1.0, 0.94, 0.84), name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.1))
    area_light((1.0, 1.0, 0.9), 200, 1.2, color=(0.8, 0.86, 1.0), name="fill")
    aim(bpy.data.objects["fill"], (0, 0, 0.1))


@study("e2", "editorial", "Inked Roller",
       "A steel roller laying a thick ink film on an engraved plate, ink meniscus at the edge.",
       camera=(0.5, -1.05, 0.62), lens=80)
def e2():
    world((0.004, 0.005, 0.008))
    plate = mat("plateengrave", (0.32, 0.33, 0.36), 0.45, 0.9, noise=300)
    ink = mat("ink2", (0.02, 0.02, 0.024), 0.12, 0.0, 0.0, 1.5, noise=400)
    stage_floor(mat("bench2", (0.03, 0.032, 0.04), 0.6, noise=200), 24)
    box((1.2, 0.7, 0.02), (0, 0, 0.01), material=plate, name="plate", bevel=0.003)
    for i in range(6):
        box((0.9, 0.006, 0.002), (0, -0.24 + i * 0.09, 0.023), material=ink, name=f"engrave{i}")
    cyl(0.12, 0.86, (0, -0.05, 0.135), (0, 1.5708, 0), plate, "roller2", verts=96)
    cyl(0.122, 0.86, (0, -0.05, 0.135), (0, 1.5708, 0), ink, "inkfilm", verts=96)
    area_light((-0.8, -0.9, 1.1), 700, 0.9, name="key")
    aim(bpy.data.objects["key"], (0, -0.05, 0.12))
    area_light((0.8, 0.5, 0.7), 180, 0.7, color=(1.0, 0.9, 0.8), name="warm2")
    aim(bpy.data.objects["warm2"], (0, -0.05, 0.12))


@study("e3", "editorial", "Broadsheet Stack",
       "A folded broadsheet stack with a crimson overprint, photographed as a still life.",
       camera=(0.9, -1.3, 0.75), lens=65)
def e3():
    world((0.005, 0.006, 0.009))
    news = mat("newsprint", (0.80, 0.78, 0.72), 0.92, noise=520)
    crimson = mat("overprint", (0.55, 0.06, 0.08), 0.7)
    stage_floor(mat("table", (0.06, 0.06, 0.07), 0.6, noise=220), 26)
    for i in range(6):
        box((0.9, 1.1, 0.012), (i * 0.004, i * 0.006, 0.008 + i * 0.013),
            (0, 0, 0.02 * i), news, f"sheet{i}", bevel=0.002)
    text("THE RECORD", 0.09, (0.0, 0.1, 0.09), (0, 0, 0.12), 0.0006, crimson, "head")
    text("HELD", 0.26, (0.1, -0.25, 0.088), (0, 0, 0.35), 0.0006, crimson, "stamp")
    area_light((-1.1, -1.2, 1.4), 640, 1.4, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.06))
    area_light((1.1, 0.9, 0.6), 200, 1.0, color=(1.0, 0.88, 0.75), name="fill2")
    aim(bpy.data.objects["fill2"], (0, 0, 0.06))


# ---------------------------------------------------------------- family 5: sculptural

@study("s1", "sculpture", "Monolith with Void",
       "Polished stone monolith with a rectangular aperture; light passes through the cut.",
       camera=(1.2, -1.75, 0.95), lens=50)
def s1():
    world((0.008, 0.009, 0.014))
    stone = mat("polished", (0.09, 0.095, 0.105), 0.28, 0.0, 0.0, 1.45, noise=90)
    brass = mat("inlay", (0.62, 0.47, 0.24), 0.3, 1.0, noise=200)
    stage_floor(mat("plinth2", (0.05, 0.052, 0.06), 0.6), 30)
    outer = box((0.62, 0.3, 1.4), (0, 0, 0.8), material=stone, name="monolith", bevel=0.01)
    cut = box((0.26, 0.4, 0.5), (0, 0, 1.0), material=stone, name="cutter")
    boolean = outer.modifiers.new("cut", "BOOLEAN")
    boolean.operation = "DIFFERENCE"
    boolean.object = cut
    bpy.context.view_layer.objects.active = outer
    bpy.ops.object.modifier_apply(modifier="cut")
    cut.hide_render = True
    box((0.3, 0.012, 0.02), (0, -0.152, 1.28), material=brass, name="inlay")
    area_light((-1.4, -1.6, 2.0), 700, 1.6, color=(1.0, 0.95, 0.88), name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.9))
    area_light((0.2, 1.6, 1.4), 900, 1.2, color=(0.65, 0.8, 1.0), name="back")
    aim(bpy.data.objects["back"], (0, 0, 1.0))


@study("s2", "sculpture", "Suspended Counterweights",
       "Three machined masses hung on cables over a plinth; the lightest floats highest.",
       camera=(1.05, -1.5, 0.85), lens=52)
def s2():
    world((0.006, 0.007, 0.012))
    steel = mat("mass", (0.30, 0.31, 0.34), 0.35, 1.0, noise=260)
    cable = mat("cable", (0.55, 0.55, 0.58), 0.5, 1.0)
    crimson = mat("float", (0.45, 0.05, 0.07), 0.3, 0.6, noise=120)
    stage_floor(mat("plinth3", (0.06, 0.062, 0.072), 0.6), 30)
    box((0.7, 0.7, 0.1), (0, 0, 0.05), material=steel, name="base", bevel=0.008)
    for i, (x, z, r, m) in enumerate(((-0.3, 0.55, 0.16, steel), (0.05, 0.95, 0.12, crimson), (0.35, 0.4, 0.19, steel))):
        sph(r, (x, 0, z), m, f"mass{i}")
        cyl(0.004, 1.9 - z, (x, 0, z + (1.9 - z) / 2 + r), material=cable, name=f"cable{i}", verts=12)
    area_light((-1.2, -1.4, 1.9), 640, 1.4, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.7))
    area_light((1.2, 0.9, 1.2), 260, 1.2, color=(1.0, 0.85, 0.7), name="rim2")
    aim(bpy.data.objects["rim2"], (0, 0, 0.7))


@study("s3", "sculpture", "Threads of Record",
       "A warp and weft of tensioned threads with a single crimson fault thread.",
       camera=(0.75, -1.5, 0.55), lens=60)
def s3():
    world((0.005, 0.006, 0.01))
    thread = mat("thread", (0.72, 0.70, 0.66), 0.75, 0.0, 0.0, 1.45, noise=600)
    fault = mat("fault", (0.55, 0.06, 0.08), 0.6)
    stage_floor(mat("floor3", (0.055, 0.058, 0.068), 0.6), 30)
    for i in range(15):
        x = -0.7 + i * 0.1
        cyl(0.0028, 1.4, (x, 0, 0.7), (0, 0, 0), fault if i == 9 else thread, f"warp{i}", verts=8)
    for j in range(11):
        z = 0.12 + j * 0.12
        cyl(0.0028, 1.5, (0, 0, z), (0, 1.5708, 0), thread, f"weft{j}", verts=8)
    for i in (0, 14):
        cyl(0.02, 1.5, (-0.78 if i == 0 else 0.78, 0, 0.7), material=thread, name=f"post{i}", verts=24)
    area_light((-0.9, -1.3, 1.4), 520, 1.0, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.7))
    area_light((0.9, 1.2, 1.2), 420, 1.2, color=(1.0, 0.9, 0.8), name="back2")
    aim(bpy.data.objects["back2"], (0, 0, 0.7))


# ---------------------------------------------------------------- family 6: experimental

@study("x1", "experimental", "Lattice Volume",
       "A cubic lattice of glass nodes suspended in a dark field, one node lit crimson.",
       camera=(1.5, -1.9, 1.1), lens=60)
def x1():
    world((0.004, 0.005, 0.009))
    glass = mat("nodeglass", (0.9, 0.94, 1.0), 0.05, 0.0, 0.9, 1.5)
    field = mat("nodelit", (0.6, 0.07, 0.09), 0.3, 0.0, 0.4, 1.5, emission=(0.7, 0.06, 0.08))
    stage_floor(mat("void", (0.02, 0.022, 0.028), 0.5), 30)
    for i in range(4):
        for j in range(4):
            for k in range(3):
                p = (-0.45 + i * 0.3, -0.45 + j * 0.3, 0.3 + k * 0.3)
                sph(0.045, p, field if (i, j, k) == (2, 1, 1) else glass, f"n{i}{j}{k}")
    for i in range(4):
        for j in range(4):
            cyl(0.006, 1.0, (-0.45 + i * 0.3, -0.45 + j * 0.3, 0.6), material=glass, name=f"w{i}{j}", verts=12)
    area_light((-1.6, -1.8, 2.2), 900, 1.8, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.6))
    area_light((1.4, 1.2, 1.6), 500, 1.4, color=(0.6, 0.75, 1.0), name="back3")
    aim(bpy.data.objects["back3"], (0, 0, 0.6))


@study("x2", "experimental", "Cast and Cooled",
       "A poured metal form with a glowing seam, cooled from amber to steel along its length.",
       camera=(0.85, -1.35, 0.7), lens=68)
def x2():
    world((0.006, 0.006, 0.01))
    cast = mat("castiron", (0.16, 0.16, 0.18), 0.42, 1.0, noise=180)
    hot = mat("seam", (0.9, 0.35, 0.05), 0.5, 0.0, 0.0, 1.45, emission=(1.0, 0.35, 0.05))
    stage_floor(mat("sand", (0.09, 0.085, 0.075), 0.95, noise=400), 30)
    for i in range(7):
        sph(0.1 + i * 0.008, (-0.5 + i * 0.17, 0, 0.16 + i * 0.012), cast, f"pour{i}")
    box((1.15, 0.02, 0.02), (0, 0, 0.2), (0, 0, 0.04), hot, "seam")
    area_light((-1.0, -1.2, 1.6), 420, 1.2, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0.2))
    area_light((0.9, 1.0, 0.9), 300, 1.0, color=(0.7, 0.8, 1.0), name="fill3")
    aim(bpy.data.objects["fill3"], (0, 0, 0.2))


@study("x3", "experimental", "Field Study",
       "Iron filings standing along a magnetic field around a brass core; top-down composition.",
       camera=(0.0, -0.05, 1.35), lens=45)
def x3():
    world((0.008, 0.009, 0.014))
    filing = mat("filing", (0.30, 0.30, 0.32), 0.55, 1.0, noise=240)
    core = mat("core", (0.66, 0.5, 0.25), 0.3, 1.0, noise=200)
    stage_floor(mat("board", (0.05, 0.05, 0.06), 0.8, noise=300), 24)
    cyl(0.07, 0.07, (0, 0, 0.06), material=core, name="core", verts=64)
    for ring, radius in enumerate((0.28, 0.46, 0.64, 0.82)):
        count = 40 + ring * 10
        for i in range(count):
            angle = (i / count) * math.tau
            x, y = math.cos(angle) * radius, math.sin(angle) * radius
            length = 0.05 + ring * 0.012
            box((0.004, length, 0.004), (x, y, 0.012), (0, 0, angle + 1.5708), filing, f"f{ring}{i}")
    area_light((0.6, -0.8, 1.5), 700, 1.6, name="key")
    aim(bpy.data.objects["key"], (0, 0, 0))
    area_light((-0.7, 0.8, 1.2), 260, 1.2, color=(0.8, 0.88, 1.0), name="fill4")
    aim(bpy.data.objects["fill4"], (0, 0, 0))


# ---------------------------------------------------------------- run

def sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/art/studies")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=48)
    args = parser.parse_args(argv)

    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    wanted = [s.strip() for s in args.only.split(",") if s.strip()] or list(STUDIES)

    receipt_path = out / "receipts.json"
    receipts = json.loads(receipt_path.read_text(encoding="utf-8")) if receipt_path.exists() else []

    for ident in wanted:
        spec = STUDIES.get(ident)
        if not spec:
            print(f"SKIP {ident}: unknown study")
            continue
        started = time.perf_counter()
        entry = {"id": ident, "family": spec["family"], "name": spec["name"], "note": spec["note"]}
        try:
            reset()
            bpy.context.scene.cycles.samples = args.samples
            spec["build"]()
            lens = spec["lens"]
            camera(spec["camera"], (0, 0, 0.55), lens)
            png = out / f"{ident}.png"
            blend = out / f"{ident}.blend"
            bpy.context.scene.render.filepath = str(png)
            bpy.ops.wm.save_as_mainfile(filepath=str(blend))
            bpy.ops.render.render(write_still=True)
            entry.update({
                "status": "rendered",
                "png": str(png), "png_bytes": png.stat().st_size, "png_sha256": sha(png),
                "blend": str(blend), "blend_bytes": blend.stat().st_size,
                "resolution": [bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y],
                "samples": args.samples,
                "camera_lens": lens,
                "objects": len(bpy.data.objects),
                "seconds": round(time.perf_counter() - started, 2),
            })
        except Exception as error:  # one bad study must not stop the batch
            entry.update({"status": "failed", "error": f"{type(error).__name__}: {error}",
                          "trace": traceback.format_exc()[-900:]})
        receipts = [r for r in receipts if r["id"] != ident] + [entry]
        receipt_path.write_text(json.dumps(receipts, indent=2) + "\n", encoding="utf-8")
        print("STUDY " + json.dumps({k: entry.get(k) for k in ("id", "status", "seconds", "png_bytes", "error")}))

    done = [r for r in receipts if r.get("status") == "rendered"]
    print(f"BATCH {len(done)}/{len(wanted)} rendered")


if __name__ == "__main__":
    main()
