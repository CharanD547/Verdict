"""Round 11 advanced motion: engineered instrument cinematography.

    blender -b --factory-startup --python tools/motion_r11/build.py -- --scene a01v2 --stage diag

Each scene is a deterministic construction of machined parts with hierarchically
parented mechanisms, one motivated key plus rim, shallow depth of field and measured
type. Diagnostics are cheap; sequences are only rendered after the stills are judged.

Scenes
  a01v2  Precision Lock      rail carriage, locating fixture, slotted gauge head,
                             feeler arm, ratchet pawl, micrometer dial, inspection hood
  a02    Optical Bench       lamphouse, condenser, document stage, projection lens with
                             knurled focus ring, bellows, ground-glass screen, rack focus
  a05v2  Financial Typography machined dimensional numerals arriving on carriers in a
                             channel: 495 + 120 = 615
  a03v2  Structural Section  half-depth steel portal, bolted connections, tension rods
  a06    Ledger Loom         tensioned filament loom carrying engraved plates

Stages: diag | stills | preview | master | portrait
Nothing is claimed beyond files that exist; receipts are written after ffprobe.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import cine_kit as K  # noqa: E402

OUT = ROOT / "var" / "motion" / "r11"
CC0 = ROOT / "frontend" / "artwork-v4" / "assets-cc0" / "ambientcg"
HDRI = ROOT / "frontend" / "dossier" / "assets" / "hdri" / "studio_small_09_2k.exr"
FONT_PATH = Path("C:/Windows/Fonts/bahnschrift.ttf")
FPS = 24

FONT = None


# ───────────────────────────── materials ─────────────────────────────
def _image(folder: Path, suffix: str):
    return next((p for p in folder.glob(f"*_{suffix}.*") if p.suffix.lower() in {".jpg", ".png", ".exr"}), None)


def pbr(name, folder, metallic=0.0, rough=0.5, normal=0.55, aniso=0.0):
    """CC0 surface with colour, roughness and normal maps."""
    m = K.mat(name, (0.34, 0.34, 0.35), metallic, rough)
    base = CC0 / folder
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    color = _image(base, "Color") if base.exists() else None
    if color:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(color), check_existing=True)
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    rm = _image(base, "Roughness") if base.exists() else None
    if rm:
        img = bpy.data.images.load(str(rm), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        rtex = nodes.new("ShaderNodeTexImage")
        rtex.image = img
        mul = nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = rough
        links.new(rtex.outputs["Color"], mul.inputs[0])
        links.new(mul.outputs["Value"], bsdf.inputs["Roughness"])
    nm = _image(base, "NormalGL") if base.exists() else None
    if nm and normal > 0:
        img = bpy.data.images.load(str(nm), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        ntex = nodes.new("ShaderNodeTexImage")
        ntex.image = img
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal
        links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if aniso and "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = aniso
    return m


def anodised(name, rgb=(0.030, 0.033, 0.038), rough=0.30, metallic=0.85):
    m = K.mat(name, rgb, metallic, rough)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.22
        bsdf.inputs["Coat Roughness"].default_value = 0.16
    return m


def brass(name="brass"):
    m = K.mat(name, (0.52, 0.36, 0.14), 1.0, 0.22)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = 0.35
    return m


def glass(name, tint=(0.90, 0.95, 0.98), rough=0.02, ior=1.52):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*tint, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Transmission Weight"].default_value = 1.0
    b.inputs["IOR"].default_value = ior
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = 1.0
        b.inputs["Coat Roughness"].default_value = 0.03
    return m


def emissive(name, rgb, strength=8.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emi = nodes.new("ShaderNodeEmission")
    emi.inputs["Color"].default_value = (*rgb, 1)
    emi.inputs["Strength"].default_value = strength
    links.new(emi.outputs[0], out.inputs["Surface"])
    return m


def machined(name, rgb=(0.44, 0.46, 0.50), rough=0.30, aniso=0.35, bump=0.05):
    """Neutral machined steel: no tinted albedo, fine micro-surface, soft anisotropy."""
    m = K.mat(name, rgb, 0.96, rough)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = aniso
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 240.0
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.55
    bmp = nodes.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = bump
    bmp.inputs["Distance"].default_value = 0.0004
    links.new(noise.outputs["Fac"], bmp.inputs["Height"])
    links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def crimson(name="crimson", rgb=(0.24, 0.010, 0.022)):
    return anodised(name, rgb, 0.30, 0.75)


# ───────────────────────────── geometry ─────────────────────────────
def box(name, size, loc, mat, bevel=0.004, rot=(0, 0, 0)):
    sx, sy, sz = (s / 2 for s in size)
    verts = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
             (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
    return obj


def cyl(name, radius, depth, loc, mat, axis="Z", verts=48, bevel=0.0, rot_extra=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.object
    obj.name = name
    if axis == "X":
        obj.rotation_euler = (0, math.radians(90), 0)
    elif axis == "Y":
        obj.rotation_euler = (math.radians(90), 0, 0)
    if rot_extra:
        obj.rotation_euler.rotate_axis("Z", rot_extra)
    obj.data.materials.append(mat)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
    except Exception:  # noqa: BLE001
        bpy.ops.object.shade_smooth()
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    return obj


def ring(name, major, minor, loc, mat, axis="Z", major_seg=64, minor_seg=12):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                     major_segments=major_seg, minor_segments=minor_seg,
                                     location=loc)
    obj = bpy.context.object
    obj.name = name
    if axis == "X":
        obj.rotation_euler = (0, math.radians(90), 0)
    elif axis == "Y":
        obj.rotation_euler = (math.radians(90), 0, 0)
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return obj


def sphere(name, radius, loc, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return obj


def knurl(name, radius, width, loc, mat, axis="X", ribs=44, rib=0.0016, length=0.010):
    """A knurled collar: a ring of tiny raised ribs. Reads as machined grip."""
    made = [ring(f"{name}-collar", radius, width * 0.5, loc, mat, axis=axis, major_seg=72, minor_seg=10)]
    for i in range(ribs):
        a = 2 * math.pi * i / ribs
        if axis == "X":
            p = (loc[0], loc[1] + math.cos(a) * radius, loc[2] + math.sin(a) * radius)
            obj = box(f"{name}-rib-{i}", (length, rib, rib * 1.4), p, mat, bevel=0.0002,
                      rot=(a, 0, 0))
        elif axis == "Y":
            p = (loc[0] + math.cos(a) * radius, loc[1], loc[2] + math.sin(a) * radius)
            obj = box(f"{name}-rib-{i}", (rib, length, rib * 1.4), p, mat, bevel=0.0002,
                      rot=(0, a, 0))
        else:
            p = (loc[0] + math.cos(a) * radius, loc[1] + math.sin(a) * radius, loc[2])
            obj = box(f"{name}-rib-{i}", (rib, rib * 1.4, length), p, mat, bevel=0.0002,
                      rot=(0, 0, a))
        made.append(obj)
    return made


def hexbolt(name, loc, mat, r=0.008, depth=0.006, axis="Z", washer=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=r, depth=depth, location=loc)
    head = bpy.context.object
    head.name = name
    if axis == "X":
        head.rotation_euler = (0, math.radians(90), 0)
    elif axis == "Y":
        head.rotation_euler = (math.radians(90), 0, 0)
    head.data.materials.append(mat)
    if washer:
        ring(name + "-washer", r * 1.18, depth * 0.22, (loc[0], loc[1], loc[2] - depth * 0.55), mat, axis=axis,
             major_seg=32, minor_seg=8)
    return head


def i_beam(name, height, length, loc, mat, axis="Z", web=0.016, flange=0.062, bevel=0.003):
    """Built-up section: two flanges and a web, welded. Reads as steel, not a bar."""
    parts = []
    if axis == "Z":
        specs = [((flange, length, web), (0, 0, 0)),
                 ((web, length, flange * 0.42), (0, 0, height / 2)),
                 ((web, length, flange * 0.42), (0, 0, -height / 2))]
    else:
        specs = [((length, flange, web), (0, 0, 0)),
                 ((length, web, flange * 0.42), (0, 0, height / 2)),
                 ((length, web, flange * 0.42), (0, 0, -height / 2))]
    for index, (size, offset) in enumerate(specs):
        parts.append(box(f"{name}-{index}", size,
                         (loc[0] + offset[0], loc[1] + offset[1], loc[2] + offset[2]),
                         mat, bevel=bevel))
    return parts


def tube(name, points, radius, mat, resolution=12):
    curve = bpy.data.curves.new(name, type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.resolution_u = resolution
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, co in zip(spline.bezier_points, points):
        point.co = co
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


# ───────────────────────────── type ─────────────────────────────
def text3d(name, body, size, loc, mat, face=None, extrude=0.006, bevel=0.0012,
           align_x="CENTER", align_y="BOTTOM", flat=False):
    curve = bpy.data.curves.new(name, type="FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.bevel_depth = bevel
    curve.bevel_resolution = 2
    curve.resolution_u = 6
    if FONT is not None:
        curve.font = FONT
    curve.align_x = align_x
    curve.align_y = align_y
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    if not flat:
        target = face or (loc[0], loc[1] - 1.0, loc[2])
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat("Z", "Y")
    obj.data.materials.append(mat)
    bpy.context.view_layer.update()
    return obj


def measured_row(items, gap, loc, mat_lookup, face=None, z=0.0):
    """items: [(body, size, material_key, drop)] laid out from measured widths."""
    made = []
    for body, size, key, drop in items:
        obj = text3d(body, body, size, (0, loc[1], loc[2]), mat_lookup[key], face=face,
                     extrude=0.012, bevel=0.0016)
        made.append((obj, size, drop))
    widths = [obj.dimensions.x for obj, _, _ in made]
    total = sum(widths) + gap * (len(made) - 1)
    cursor = loc[0] - total / 2
    for (obj, size, drop), width in zip(made, widths):
        obj.location.x = cursor + width / 2
        obj.location.z = loc[2] + drop
        cursor += width + gap
    return made


# ───────────────────────────── staging ─────────────────────────────
def studio_world(scene, refl=0.55, bg=(0.010, 0.011, 0.014), bg_strength=0.55):
    scene.world.use_nodes = True
    nt = scene.world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    mix = nt.nodes.new("ShaderNodeMixShader")
    lp = nt.nodes.new("ShaderNodeLightPath")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs[0].default_value = (*bg, 1)
    bg_cam.inputs[1].default_value = bg_strength
    bg_env = nt.nodes.new("ShaderNodeBackground")
    bg_env.inputs[1].default_value = refl
    if HDRI.exists():
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(HDRI), check_existing=True)
        nt.links.new(env.outputs["Color"], bg_env.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(bg_env.outputs[0], mix.inputs[1])
    nt.links.new(bg_cam.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])


def backdrop(scene, mat, floor=True, wall_y=1.25, height=1.7):
    if floor:
        K.plane("floor", (6, 6), (0, 0, -0.001), mat)
    K.box("backdrop", (4.2, 0.03, height), (0, wall_y, height / 2 - 0.15), mat, bevel=0.0)


def setup_scene(frames, exposure=-0.7, refl=0.5, bg_strength=0.5, dof=False):
    global FONT
    scene = K.setup(frames, fps=FPS, width=960, height=540, samples=32, exposure=exposure, world=0.3)
    if FONT is None and FONT_PATH.exists():
        try:
            FONT = bpy.data.fonts.load(str(FONT_PATH))
        except Exception as exc:  # noqa: BLE001
            print("font load failed", exc, flush=True)
    studio_world(scene, refl=refl, bg_strength=bg_strength)
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.max_bounces = 6
    scene.cycles.transmission_bounces = 10
    scene.cycles.transparent_max_bounces = 8
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.32
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    return scene


def lamp(name, loc, energy, size=0.6, colour=(1, 1, 1), target=(0, 0, 0.2), shape="RECTANGLE",
         size_y=None):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = shape
    if shape == "RECTANGLE":
        data.size = size
        data.size_y = size_y or size
    else:
        data.size = size
    data.color = colour
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    K.aim(obj, target)
    return obj


def strip(name, loc, energy, length=0.7, width=0.045, colour=(1, 0.96, 0.9), target=(0, 0, 0.3)):
    return lamp(name, loc, energy, size=length, size_y=width, colour=colour, target=target)


def camera(scene, path, lens=55, fstop=5.6, focus=None, blades=7):
    data = bpy.data.cameras.new("cam")
    data.lens = lens
    data.sensor_width = 36
    data.dof.use_dof = bool(fstop)
    data.dof.aperture_fstop = fstop or 8.0
    data.dof.aperture_blades = blades
    cam = bpy.data.objects.new("cam", data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for frame, loc, target in path:
        cam.location = loc
        K.aim(cam, target)
        cam.keyframe_insert("location", frame=frame)
        cam.keyframe_insert("rotation_euler", frame=frame)
        if focus is not None:
            point = focus(frame) if callable(focus) else focus
            data.dof.focus_distance = (Vector(point) - Vector(loc)).length
            data.keyframe_insert("dof.focus_distance", frame=frame)
    return cam


def anim(obj, frame, location=None, rotation=None, scale=None):
    if location is not None:
        obj.location = location
        obj.keyframe_insert("location", frame=frame)
    if rotation is not None:
        obj.rotation_euler = rotation
        obj.keyframe_insert("rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert("scale", frame=frame)


def rig(name, loc):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.empty_display_size = 0.02
    return obj


def attach(obj, parent):
    """Parent while preserving the object's current world transform."""
    bpy.context.view_layer.update()
    obj.parent = parent
    obj.matrix_parent_inverse = parent.matrix_world.inverted()


def child(obj, parent):
    """Parent an object that was already built in the parent's local space."""
    obj.parent = parent


def ease_all():
    for action in bpy.data.actions:
        curves = []
        try:
            curves = list(action.fcurves)
        except AttributeError:
            for layer in getattr(action, "layers", []):
                for strip_ in getattr(layer, "strips", []):
                    for bag in getattr(strip_, "channelbags", []):
                        curves.extend(bag.fcurves)
        for fc in curves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"


# ───────────────────────────── render ─────────────────────────────
def enable_gpu():
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        bpy.context.scene.cycles.device = "GPU"
        print("devices", [(d.name, d.type, d.use) for d in prefs.devices if d.use], flush=True)
    except Exception as exc:  # noqa: BLE001
        print("gpu setup failed", exc, flush=True)


def render_still(scene, frame, path: Path, width, height, samples):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.frame_set(frame)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return path


def render_sequence(scene, out: Path, frames, width, height, samples, label, crf=20):
    frames_dir = out / f"_frames_{label}"
    frames_dir.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    started = time.time()
    for index, frame in enumerate(frames, 1):
        target = frames_dir / f"n{index:04d}.png"
        if target.exists() and target.stat().st_size > 20000:
            continue
        scene.frame_set(frame)
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True)
        if index % 12 == 0 or index == 1:
            elapsed = time.time() - started
            rate = elapsed / index
            print(f"  {label} {index}/{len(frames)}  {rate:.2f}s/f  eta {(len(frames)-index)*rate/60:.1f}min",
                  flush=True)
    mp4 = out / f"{label}.mp4"
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS),
        "-i", str(frames_dir / "n%04d.png"), "-c:v", "libx264", "-preset", "slow",
        "-pix_fmt", "yuv420p", "-crf", str(crf), "-movflags", "+faststart", str(mp4),
    ], check=True)
    seconds = round(time.time() - started, 1)
    shutil.rmtree(frames_dir, ignore_errors=True)
    return mp4, seconds


def probe(path: Path):
    out = subprocess.run([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames:format=duration,size",
        "-of", "json", str(path),
    ], capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    stream = data["streams"][0]
    return {
        "width": stream["width"], "height": stream["height"],
        "fps": stream["r_frame_rate"], "frames": stream.get("nb_frames"),
        "duration_s": round(float(data["format"]["duration"]), 2),
        "bytes": int(data["format"]["size"]),
    }


def web_version(src: Path, dst: Path, width, height, crf=27):
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
        "-vf", f"scale={width}:{height}:flags=lanczos", "-c:v", "libx264",
        "-preset", "slow", "-crf", str(crf), "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-an", str(dst),
    ], check=True)
    return dst


def poster(src: Path, dst: Path, at=1.0):
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-ss", str(at), "-i", str(src),
        "-frames:v", "1", "-q:v", "4", str(dst),
    ], check=True)
    return dst


# ═════════════════════════════ A01v2 · PRECISION LOCK ═════════════════════════════
def build_a01(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.25, refl=0.30, bg_strength=0.26)

    graphite = anodised("graphite", (0.022, 0.024, 0.028), 0.30)
    ally = machined("ally", (0.36, 0.38, 0.42), 0.34, 0.35)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.35)
    brassm = brass()
    white = K.mat("chalk", (0.86, 0.85, 0.80), 0.0, 0.44)
    red = K.mat("red-mark", (0.52, 0.018, 0.028), 0.15, 0.30)
    redglow = emissive("gap-glow", (1.0, 0.05, 0.08), 7.0)
    glassm = glass("gauge-glass", (0.88, 0.93, 0.97), 0.02)

    wall = K.mat("wall", (0.008, 0.009, 0.011), 0.0, 0.94)
    backdrop(scene, wall, floor=False, wall_y=0.95, height=1.5)
    K.plane("bench", (2.6, 1.6), (0, 0, -0.002), K.mat("bench-dark", (0.016, 0.017, 0.020), 0.0, 0.78))
    box("bench-mat", (1.70, 1.05, 0.008), (0, 0, 0.002), K.mat("mat", (0.010, 0.011, 0.013), 0, 0.88), bevel=0.004)

    # Base and bed ------------------------------------------------------------
    box("base", (1.10, 0.46, 0.072), (0, 0, 0.036), graphite, bevel=0.009)
    box("base-lip", (1.14, 0.50, 0.010), (0, 0, 0.007), darksteel, bevel=0.003)
    box("bed", (1.02, 0.39, 0.014), (0, 0, 0.079), darksteel, bevel=0.004)
    for x in (-0.47, 0.0, 0.47):
        hexbolt(f"base-bolt-{x}", (x, -0.216, 0.042), ally, r=0.008, depth=0.006, axis="Y")

    # Twin ways and a visible leadscrew --------------------------------------
    for side in (-1, 1):
        box(f"way-{side}", (0.94, 0.022, 0.016), (0, side * 0.128, 0.096), ally, bevel=0.0022)
        for x in (-0.40, 0.04, 0.38):
            box(f"way-block-{side}-{x}", (0.040, 0.038, 0.010), (x, side * 0.128, 0.087),
                graphite, bevel=0.002)
    screw_rig = rig("leadscrew-rig", (0, 0.172, 0.100))
    shaft = cyl("leadscrew", 0.009, 0.92, (0, 0.172, 0.100), ally, axis="X", verts=32)
    key = box("leadscrew-key", (0.92, 0.0018, 0.0035), (0, 0.172, 0.109), darksteel, bevel=0.0004)
    wheel = cyl("handwheel", 0.048, 0.018, (0.500, 0.172, 0.100), ally, axis="X", verts=48)
    knob = knurl("handwheel-knurl", 0.048, 0.016, (0.500, 0.172, 0.100), ally, axis="X", ribs=44,
                 rib=0.0013, length=0.014)
    hub = cyl("wheel-hub", 0.014, 0.026, (0.503, 0.172, 0.100), brassm, axis="X", verts=24)
    spoke_a = box("wheel-spoke-a", (0.012, 0.004, 0.076), (0.509, 0.172, 0.100), ally, bevel=0.001)
    spoke_b = box("wheel-spoke-b", (0.012, 0.076, 0.004), (0.509, 0.172, 0.100), ally, bevel=0.001)
    for part in [shaft, key, wheel, *knob, hub, spoke_a, spoke_b]:
        attach(part, screw_rig)
    cyl("screw-bearing", 0.020, 0.018, (0.470, 0.172, 0.100), graphite, axis="X", verts=28)

    # Traveling carriage ------------------------------------------------------
    carriage = rig("carriage-rig", (0.60, 0, 0))
    parts = [box("carriage", (0.22, 0.28, 0.034), (0.60, 0, 0.121), ally, bevel=0.005),
             box("carriage-top", (0.235, 0.265, 0.012), (0.60, 0, 0.144), graphite, bevel=0.003),
             box("carriage-nut", (0.080, 0.045, 0.022), (0.60, 0.172, 0.102), brassm, bevel=0.003)]
    rollers = []
    for dx in (-0.075, 0.075):
        for side in (-1, 1):
            roller_rig = rig(f"roller-rig-{dx}-{side}", (0.60 + dx, side * 0.128, 0.096))
            roller = cyl(f"roller-{dx}-{side}", 0.012, 0.020, (0.60 + dx, side * 0.128, 0.096),
                         darksteel, axis="Y", verts=24)
            marker = box(f"roller-mark-{dx}-{side}", (0.0028, 0.0014, 0.021),
                         (0.60 + dx, side * 0.128 - 0.0112, 0.096), red, bevel=0.0)
            attach(roller, roller_rig)
            attach(marker, roller_rig)
            rollers.append(roller_rig)
    for part in parts:
        attach(part, carriage)

    # Cradle and the upright evidence plate ----------------------------------
    cradle = box("cradle", (0.275, 0.105, 0.018), (0.60, 0.010, 0.155), graphite, bevel=0.003)
    back = box("cradle-back", (0.290, 0.016, 0.150), (0.60, 0.072, 0.225), ally, bevel=0.003)
    for part in (cradle, back):
        attach(part, carriage)

    plate_rig = rig("plate-rig", (0.60, 0.010, 0.255))
    plate_rig.rotation_euler = (math.radians(7), 0, 0)
    attach(plate_rig, carriage)
    plate = box("record-plate", (0.235, 0.015, 0.162), (0, 0, 0), ally, bevel=0.0018)
    child(plate, plate_rig)
    shoulder = box("record-shoulder", (0.235, 0.017, 0.008), (0, 0, 0.083), graphite, bevel=0.001)
    child(shoulder, plate_rig)
    inlay = box("plate-inlay", (0.175, 0.0022, 0.036), (0, -0.0088, -0.044), graphite, bevel=0.001)
    child(inlay, plate_rig)
    for name, body, size, loc, mat in (
        ("plate-line", "1,645.68", 0.034, (0, -0.0088, 0.020), white),
        ("plate-cap", "AS RECORDED", 0.0095, (0, -0.0088, -0.002), white),
        ("plate-delta", "+495.00", 0.024, (0, -0.0102, -0.044), red),
    ):
        obj = text3d(name, body, size, (0, 0, 0), mat, extrude=0.0008, bevel=0.0002,
                     align_x="CENTER", align_y="CENTER", flat=True)
        obj.rotation_euler = (math.radians(90), 0, 0)
        obj.parent = plate_rig
        obj.location = loc
    # Hinged side jaws close on the plate once the carriage parks.
    for side in (-1, 1):
        jaw_pivot = rig(f"jaw-pivot-{side}", (0.60 + side * 0.146, -0.005, 0.200))
        attach(jaw_pivot, carriage)
        jaw = box(f"jaw-{side}", (0.016, 0.070, 0.090), (0, 0, 0), ally, bevel=0.002)
        child(jaw, jaw_pivot)
        anim(jaw_pivot, 1, rotation=(0, 0, math.radians(side * 18)))
        anim(jaw_pivot, 96, rotation=(0, 0, math.radians(side * 18)))
        anim(jaw_pivot, 114, rotation=(0, 0, 0))

    # Gauge head, slot lips, guides and micrometer ---------------------------
    head = rig("gauge-head-rig", (0.10, 0, 0.395))
    head_body = box("gauge-body", (0.275, 0.195, 0.055), (0.10, 0, 0.395), graphite, bevel=0.006)
    head_face = box("gauge-face", (0.240, 0.165, 0.006), (0.10, 0, 0.424), ally, bevel=0.002)
    lips = []
    for side in (-1, 1):
        lips.append(box(f"slot-lip-{side}", (0.190, 0.021, 0.020), (0.10, side * 0.0175, 0.361),
                        brassm, bevel=0.002))
    for part in [head_body, head_face, *lips]:
        attach(part, head)
    for side in (-1, 1):
        cyl(f"guide-rod-{side}", 0.008, 0.300, (0.10 + side * 0.104, 0.070, 0.240),
            ally, axis="Z", verts=24)
        bush = cyl(f"guide-bush-{side}", 0.015, 0.028, (0.10 + side * 0.104, 0.070, 0.380),
                   brassm, axis="Z", verts=28)
        attach(bush, head)

    dial = rig("dial-rig", (0.10, -0.108, 0.395))
    attach(dial, head)
    dial_case = cyl("dial-case", 0.030, 0.009, (0, 0, 0), darksteel, axis="Y", verts=48)
    dial_face = cyl("dial-face", 0.025, 0.003, (0, -0.0055, 0), K.mat("dial-paper", (0.55, 0.55, 0.52), 0, 0.5),
                    axis="Y", verts=48)
    child(dial_case, dial)
    child(dial_face, dial)
    for i in range(30):
        a = 2 * math.pi * i / 30
        tick = box(f"dial-tick-{i}", (0.0012, 0.0010, 0.0042 if i % 5 else 0.0068),
                   (math.cos(a) * 0.020, -0.0072, math.sin(a) * 0.020), graphite, bevel=0.0,
                   rot=(0, -a, 0))
        child(tick, dial)
    needle_pivot = rig("needle-pivot", (0.10, -0.115, 0.395))
    attach(needle_pivot, head)
    needle = box("needle", (0.0016, 0.0012, 0.021), (0, 0, 0.0095), red, bevel=0.0)
    child(needle, needle_pivot)
    anim(needle_pivot, 1, rotation=(0, 0, 0))
    anim(needle_pivot, 140, rotation=(0, 0, 0))
    anim(needle_pivot, 160, rotation=(0, -math.radians(212), 0))
    anim(needle_pivot, 178, rotation=(0, -math.radians(198), 0))


    # Feeler arm: a hardened blade tries the slot mouth and stops on the plate.
    feeler = rig("feeler-rig", (0.360, -0.075, 0.355))
    feeler_arm = box("feeler-arm", (0.130, 0.014, 0.009), (-0.065, 0, 0), darksteel, bevel=0.0015)
    blade = box("feeler-blade", (0.050, 0.0030, 0.0055), (-0.155, 0, -0.001), ally, bevel=0.0004)
    for part in (feeler_arm, blade):
        child(part, feeler)
    bracket = box("feeler-bracket", (0.130, 0.026, 0.016), (0.300, -0.075, 0.370),
                  graphite, bevel=0.002)
    attach(bracket, head)
    bpy.context.view_layer.update()
    attach(feeler, head)
    anim(feeler, 1, rotation=(0, 0, math.radians(42)))
    anim(feeler, 168, rotation=(0, 0, math.radians(42)))
    anim(feeler, 188, rotation=(0, 0, math.radians(0)))
    anim(feeler, 198, rotation=(0, 0, math.radians(5)))

    # Crimson light in the unseated slot.
    box("gap-light", (0.170, 0.0020, 0.0020), (0.10, -0.030, 0.3505), redglow, bevel=0.0)
    gap = bpy.data.lights.new("gap-point", type="POINT")
    gap.color = (1.0, 0.05, 0.08)
    gap.shadow_soft_size = 0.015
    gap_obj = bpy.data.objects.new("gap-point", gap)
    scene.collection.objects.link(gap_obj)
    gap_obj.location = (0.10, -0.055, 0.352)
    gap.energy = 0.0
    gap.keyframe_insert("energy", frame=1)
    gap.keyframe_insert("energy", frame=168)
    gap.energy = 18.0
    gap.keyframe_insert("energy", frame=190)
    gap.keyframe_insert("energy", frame=216)

    text3d("head-mark", "VERDICT · 04", 0.0075, (0.175, -0.084, 0.4255), white,
           face=(-0.30, -1.0, 0.42), extrude=0.0004, bevel=0.0001,
           align_x="CENTER", align_y="CENTER")

    # Instrument engraving and scale
    face_cam = (-0.62, -1.20, 0.40)
    text3d("legend", "TOLERANCE COMPARATOR  ·  SERIES 04", 0.0125, (-0.18, -0.234, 0.050),
           white, face=face_cam, extrude=0.0012, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    text3d("legend-2", "CERTIFIED SLOT  0.014", 0.0090, (0.28, -0.234, 0.050), white,
           face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    held = text3d("legend-3", "HELD  ·  SLOT NOT SEATED", 0.0100, (0.10, -0.234, 0.026), red,
                  face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    anim(held, 1, scale=(0.001, 1, 1))
    anim(held, 178, scale=(0.001, 1, 1))
    anim(held, 196, scale=(1, 1, 1))
    box("scale-rule", (0.80, 0.010, 0.0014), (0, -0.196, 0.0885), darksteel, bevel=0.0)
    for i in range(27):
        box(f"tick-{i}", (0.0012, 0.006 if i % 5 else 0.010, 0.0010),
            (-0.39 + i * 0.030, -0.196, 0.0898), white, bevel=0.0)

    # Mechanism motion
    anim(carriage, 1, location=(0.60, 0, 0))
    anim(carriage, 34, location=(0.60, 0, 0))
    anim(carriage, 96, location=(0.10, 0, 0))
    anim(carriage, 104, location=(0.098, 0, 0))
    anim(carriage, 112, location=(0.10, 0, 0))
    anim(screw_rig, 34, rotation=(0, 0, 0))
    anim(screw_rig, 96, rotation=(math.radians(470), 0, 0))
    for roller_rig in rollers:
        anim(roller_rig, 34, rotation=(0, 0, 0))
        anim(roller_rig, 96, rotation=(0, math.radians(-390), 0))
    anim(head, 1, location=(0.10, 0, 0.500))
    anim(head, 128, location=(0.10, 0, 0.500))
    anim(head, 158, location=(0.10, 0, 0.395))
    anim(head, 166, location=(0.10, 0, 0.397))
    anim(head, 176, location=(0.10, 0, 0.3955))

    # Light: one raking key, a cool rim, a small kick on the plate.
    strip("key", (-0.52, -0.44, 0.78), 34, length=0.55, width=0.060, colour=(0.94, 0.96, 1.0),
          target=(0.02, 0, 0.22))
    lamp("rim", (0.46, 0.28, 0.46), 18, size=0.28, colour=(0.62, 0.76, 1.0), target=(0.10, 0, 0.24))
    lamp("fill", (0.02, -0.80, 0.24), 6, size=0.8, colour=(0.92, 0.95, 1.0), target=(0.08, 0, 0.18))
    strip("plate-kick", (0.10, -0.34, 0.30), 5, length=0.22, width=0.012,
          colour=(1.0, 0.90, 0.80), target=(0.10, 0, 0.27))

    if portrait:
        camera(scene, [
            (1, (-0.48, -1.12, 0.58), (0.10, 0, 0.28)),
            (96, (-0.42, -1.02, 0.52), (0.10, 0, 0.26)),
            (160, (-0.34, -0.94, 0.44), (0.10, 0, 0.27)),
            (216, (-0.28, -0.80, 0.36), (0.10, 0, 0.27)),
        ], lens=66, fstop=4.0, focus=lambda f: (0.10, 0, 0.28 if f > 150 else 0.20))
    else:
        camera(scene, [
            (1, (-0.78, -1.52, 0.62), (0.06, 0, 0.20)),
            (96, (-0.70, -1.42, 0.57), (0.08, 0, 0.22)),
            (158, (-0.58, -1.28, 0.48), (0.10, 0, 0.25)),
            (216, (-0.34, -0.92, 0.37), (0.10, 0, 0.268)),
        ], lens=58, fstop=4.0, focus=lambda f: (0.10, 0, 0.27 if f > 150 else 0.20))

    ease_all()
    return scene, "a01v2"


# ═════════════════════════════ A02 · OPTICAL CROSS-EXAMINATION ═════════════════════════════
def build_a02(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.30, refl=0.28, bg_strength=0.24)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.32)
    ally = machined("ally", (0.48, 0.50, 0.55), 0.28, 0.30)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.4)
    brassm = brass()
    leather = K.mat("bellows", (0.012, 0.012, 0.014), 0.0, 0.70)
    optical = glass("optical", (0.93, 0.96, 1.0), 0.008, 1.52)
    white = K.mat("chalk", (0.88, 0.88, 0.84), 0.0, 0.40)
    red = crimson()
    screen_mat = K.mat("screen", (0.020, 0.022, 0.026), 0.0, 0.55)
    screen_glow = emissive("screen-glow", (0.30, 0.34, 0.37), 0.18)
    lamp_glow = emissive("lamp-filament", (1.0, 0.78, 0.50), 30.0)

    wall = K.mat("wall", (0.007, 0.008, 0.010), 0.0, 0.95)
    backdrop(scene, wall, floor=False, wall_y=0.95, height=1.5)
    K.plane("bench", (2.4, 1.5), (0, 0, -0.002), pbr("bench", "Concrete048", 0.0, 0.82, normal=0.4))

    # Optical bench ----------------------------------------------------------
    box("rail-base", (1.04, 0.34, 0.028), (0.04, 0.03, 0.014), graphite, bevel=0.005)
    box("rail-top", (1.02, 0.32, 0.007), (0.04, 0.03, 0.0315), darksteel, bevel=0.002)
    for ix in range(10):
        for iy in range(3):
            cyl(f"hole-{ix}-{iy}", 0.0048, 0.0018, (-0.42 + ix * 0.102, -0.06 + iy * 0.09, 0.0355),
                graphite, axis="Z", verts=12)
    for x in (-0.42, 0.50):
        hexbolt(f"base-bolt-{x}", (x, -0.135, 0.020), ally, r=0.007, depth=0.005, axis="Y")

    # Lamphouse --------------------------------------------------------------
    box("lamp-foot", (0.085, 0.085, 0.012), (-0.365, 0.035, 0.040), ally, bevel=0.003)
    cyl("lamp-post", 0.011, 0.110, (-0.365, 0.035, 0.101), ally, axis="Z", verts=24)
    box("lamp-bracket", (0.045, 0.060, 0.045), (-0.365, 0.035, 0.155), graphite, bevel=0.004)
    cyl("lamp-body", 0.050, 0.135, (-0.355, 0.035, 0.205), graphite, axis="X", verts=48)
    cyl("lamp-cap", 0.044, 0.014, (-0.424, 0.035, 0.205), ally, axis="X", verts=40)
    cyl("lamp-nose", 0.038, 0.026, (-0.281, 0.035, 0.205), brassm, axis="X", verts=40)
    sphere("condenser", 0.036, (-0.270, 0.035, 0.205), optical, scale=(0.22, 1, 1))
    for i in range(6):
        ring(f"lamp-fin-{i}", 0.052, 0.0028, (-0.404 + i * 0.019, 0.035, 0.205), darksteel,
             axis="X", major_seg=48, minor_seg=8)
    cyl("lamp-emitter", 0.026, 0.005, (-0.288, 0.035, 0.205), lamp_glow, axis="X", verts=32)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        hexbolt(f"lamp-foot-bolt-{i}", (-0.365 + math.cos(a) * 0.030, 0.035 + math.sin(a) * 0.030,
                                        0.047), ally, r=0.005, depth=0.004)
    tube("lamp-cable", [(-0.390, 0.070, 0.160), (-0.330, 0.140, 0.070), (-0.190, 0.115, 0.036),
                        (-0.040, 0.095, 0.034)], 0.0040, K.mat("rubber", (0.006, 0.006, 0.007), 0, 0.62))

    # Document stage with the engraved fee line ------------------------------
    box("stage-foot", (0.080, 0.080, 0.012), (-0.020, 0.030, 0.040), ally, bevel=0.003)
    cyl("stage-post", 0.010, 0.120, (-0.020, 0.030, 0.102), ally, axis="Z", verts=24)
    box("stage-frame", (0.026, 0.165, 0.140), (-0.020, 0.010, 0.190), graphite, bevel=0.004)
    box("stage-platen", (0.003, 0.130, 0.105), (-0.004, 0.010, 0.190), optical, bevel=0.0006)
    box("stage-cap", (0.020, 0.175, 0.012), (-0.020, 0.010, 0.266), ally, bevel=0.003)
    box("document", (0.0016, 0.095, 0.082), (-0.001, 0.010, 0.192),
        K.mat("paper", (0.55, 0.54, 0.49), 0, 0.74), bevel=0.0002)
    text3d("doc-line-a", "1,150.68", 0.012, (0.001, 0.010, 0.208),
           K.mat("ink", (0.015, 0.015, 0.015), 0, 0.6), face=(1.0, 0.01, 0.208),
           extrude=0.0002, bevel=0.0, align_x="CENTER", align_y="CENTER")
    text3d("doc-line-b", "1,645.68", 0.012, (0.001, 0.010, 0.180),
           K.mat("ink2", (0.015, 0.015, 0.015), 0, 0.6), face=(1.0, 0.01, 0.18),
           extrude=0.0002, bevel=0.0, align_x="CENTER", align_y="CENTER")

    # Projection lens on a dovetail carriage ---------------------------------
    lens_x = 0.150
    box("lens-carriage", (0.115, 0.135, 0.022), (lens_x, 0.025, 0.045), ally, bevel=0.004)
    box("lens-dovetail", (0.135, 0.050, 0.014), (lens_x, 0.025, 0.061), darksteel, bevel=0.002)
    cyl("lens-post", 0.012, 0.115, (lens_x, 0.025, 0.125), ally, axis="Z", verts=24)
    box("lens-saddle", (0.032, 0.055, 0.060), (lens_x, 0.025, 0.190), graphite, bevel=0.004)
    cyl("lens-barrel", 0.048, 0.080, (lens_x, 0.025, 0.193), graphite, axis="X", verts=48)
    ring("lens-rim-a", 0.048, 0.005, (lens_x - 0.040, 0.025, 0.193), brassm, axis="X", major_seg=64)
    ring("lens-rim-b", 0.049, 0.004, (lens_x + 0.040, 0.025, 0.193), darksteel, axis="X", major_seg=64)
    sphere("front-element", 0.041, (lens_x + 0.045, 0.025, 0.193), optical, scale=(0.20, 1, 1))
    sphere("rear-element", 0.036, (lens_x - 0.045, 0.025, 0.193), optical, scale=(0.20, 1, 1))
    focus_rig = rig("focus-rig", (lens_x + 0.016, 0.025, 0.193))
    focus_parts = knurl("focus-ring", 0.051, 0.018, (lens_x + 0.016, 0.025, 0.193), ally, axis="X",
                        ribs=46, rib=0.0013, length=0.015)
    for part in focus_parts:
        attach(part, focus_rig)
    ring("aperture-ring", 0.050, 0.0035, (lens_x - 0.020, 0.025, 0.193), brassm, axis="X", major_seg=64)
    for i in range(16):
        a = 2 * math.pi * i / 16
        box(f"aperture-tick-{i}", (0.002, 0.0014, 0.0014),
            (lens_x - 0.020, 0.025 + math.cos(a) * 0.049, 0.193 + math.sin(a) * 0.049),
            white, bevel=0.0, rot=(a, 0, 0))


    # Ground-glass screen, hood and projected figures ------------------------
    screen_rig = rig("screen-rig", (0.345, 0.010, 0.205))
    screen_rig.rotation_euler = (math.radians(90), 0, math.radians(-24))
    screen_parts = [box("screen-panel", (0.245, 0.185, 0.007), (0, 0, 0), screen_mat, bevel=0.002),
                    box("screen-face", (0.228, 0.168, 0.001), (0, 0, 0.0045), screen_glow, bevel=0.0),
                    box("screen-frame-t", (0.265, 0.016, 0.018), (0, 0.092, 0.010), graphite, bevel=0.003),
                    box("screen-frame-b", (0.265, 0.016, 0.018), (0, -0.092, 0.010), graphite, bevel=0.003),
                    box("screen-frame-l", (0.016, 0.200, 0.018), (-0.130, 0, 0.010), graphite, bevel=0.003),
                    box("screen-frame-r", (0.016, 0.200, 0.018), (0.130, 0, 0.010), graphite, bevel=0.003),
                    box("screen-hood-t", (0.245, 0.030, 0.012), (0, 0.096, 0.018), graphite, bevel=0.003),
                    box("screen-hood-b", (0.245, 0.026, 0.012), (0, -0.092, -0.014), graphite, bevel=0.003)]
    for part in screen_parts:
        child(part, screen_rig)

    screen_text = {}
    for key, body, size, pos, mat in (
        ("a", "1,150.68", 0.044, (0, 0.010, 0.0055), white),
        ("b", "1,645.68", 0.044, (0, 0.010, 0.0055), white),
        ("delta", "+495.00", 0.034, (0, -0.062, 0.0055), red),
        ("cap_a", "AS DISCLOSED", 0.0105, (0, 0.070, 0.0055), white),
        ("cap_b", "AS RECORDED", 0.0105, (0, 0.070, 0.0055), white),
        ("cap_delta", "ZERO TOLERANCE", 0.0095, (0, -0.094, 0.0055), red),
    ):
        obj = text3d(f"screen-{key}", body, size, pos, mat, extrude=0.0006, bevel=0.0002,
                     align_x="CENTER", align_y="CENTER", flat=True)
        child(obj, screen_rig)
        screen_text[key] = obj

    for key in screen_text:
        anim(screen_text[key], 1, scale=(0.001, 0.001, 0.001))
    anim(screen_text["a"], 66, scale=(1, 1, 1))
    anim(screen_text["cap_a"], 74, scale=(1, 1, 1))
    anim(screen_text["a"], 128, scale=(0.001, 0.001, 0.001))
    anim(screen_text["cap_a"], 128, scale=(0.001, 0.001, 0.001))
    anim(screen_text["b"], 146, scale=(1, 1, 1))
    anim(screen_text["cap_b"], 152, scale=(1, 1, 1))
    anim(screen_text["delta"], 168, scale=(1, 1, 1))
    anim(screen_text["cap_delta"], 174, scale=(1, 1, 1))

    # Projector spot for the screen face.
    spot = bpy.data.lights.new("projector", type="SPOT")
    spot.spot_size = math.radians(26)
    spot.spot_blend = 0.6
    spot.color = (1.0, 0.90, 0.76)
    spot_obj = bpy.data.objects.new("projector", spot)
    scene.collection.objects.link(spot_obj)
    spot_obj.location = (lens_x + 0.060, 0.025, 0.193)
    K.aim(spot_obj, (0.372, 0.010, 0.205))
    spot.energy = 0.0
    spot.keyframe_insert("energy", frame=1)
    spot.energy = 0.0
    spot.keyframe_insert("energy", frame=40)
    spot.energy = 2.4
    spot.keyframe_insert("energy", frame=90)
    spot.keyframe_insert("energy", frame=216)

    # Focus mechanism: ring and front cell move as the screen is read.
    anim(focus_rig, 60, rotation=(0, 0, 0))
    anim(focus_rig, 132, rotation=(math.radians(150), 0, 0))
    anim(bpy.data.objects["front-element"], 60, location=(lens_x + 0.045, 0.025, 0.193))
    anim(bpy.data.objects["front-element"], 132, location=(lens_x + 0.051, 0.025, 0.193))

    # Lighting: a soft key from the front-left, a cool rim, practical spill.
    lamp("key", (-0.46, -0.62, 0.72), 20, size=0.55, size_y=0.32, colour=(1.0, 0.93, 0.85),
         target=(0.08, 0.02, 0.18))
    strip("rim", (0.36, 0.34, 0.50), 16, length=0.50, width=0.035, colour=(0.60, 0.76, 1.0),
          target=(0.16, 0.02, 0.20))
    lamp("fill", (0.0, -0.86, 0.20), 5, size=0.7, colour=(0.90, 0.94, 1.0), target=(0.05, 0.02, 0.15))
    lamp("lamp-spill", (-0.27, 0.05, 0.24), 6, size=0.12, colour=(1.0, 0.72, 0.45),
         target=(-0.10, 0.02, 0.20))

    if portrait:
        camera(scene, [
            (1, (-0.12, -1.24, 0.40), (0.12, 0.02, 0.20)),
            (70, (-0.10, -1.06, 0.29), (0.18, 0.02, 0.20)),
            (130, (-0.10, -0.92, 0.25), (0.30, 0.01, 0.20)),
            (170, (-0.08, -0.70, 0.21), (0.33, 0.01, 0.205)),
            (216, (-0.10, -0.78, 0.22), (0.32, 0.01, 0.203)),
        ], lens=58, fstop=2.4,
           focus=lambda f: (0.20, 0.02, 0.20) if f < 80 else (0.345 if f < 165 else 0.31, 0.01, 0.205))
    else:
        camera(scene, [
            (1, (-0.24, -1.38, 0.44), (0.10, 0.02, 0.20)),
            (70, (-0.20, -1.20, 0.31), (0.16, 0.02, 0.20)),
            (130, (-0.16, -1.02, 0.26), (0.27, 0.01, 0.20)),
            (170, (-0.10, -0.74, 0.21), (0.33, 0.01, 0.205)),
            (216, (-0.10, -0.82, 0.23), (0.32, 0.01, 0.203)),
        ], lens=52, fstop=2.4,
           focus=lambda f: (0.20, 0.02, 0.20) if f < 80 else (0.345 if f < 165 else 0.31, 0.01, 0.205))

    ease_all()
    return scene, "a02"


# ═════════════════════════════ A05v2 · FINANCIAL TYPOGRAPHY ═════════════════════════════
def build_a05(portrait=False):
    frames = 192
    scene = setup_scene(frames, exposure=-1.15, refl=0.35, bg_strength=0.26)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.26)
    wall_mat = K.mat("wall", (0.005, 0.006, 0.008), 0.0, 0.88)
    steel = machined("steel", (0.23, 0.24, 0.27), 0.26, 0.50)
    alloy = machined("alloy", (0.18, 0.19, 0.22), 0.32, 0.30)
    brassm = brass()
    white = K.mat("chalk", (0.88, 0.87, 0.83), 0.0, 0.38)
    red_type = K.mat("red-type", (0.30, 0.005, 0.012), 0.10, 0.36)

    K.plane("bench", (2.6, 1.5), (0, -0.1, -0.001), pbr("bench", "Metal051A", 1.0, 0.42, normal=0.3))
    box("wall", (3.0, 0.04, 1.20), (0, 0.46, 0.60), wall_mat, bevel=0.002)
    box("wall-gap", (3.0, 0.045, 0.008), (0, 0.446, 0.105),
        K.mat("shadow-gap", (0.003, 0.003, 0.004), 0.0, 0.92), bevel=0.0)

    bodies = ["495.00", "+", "120.00", "=", "615.00"]
    wide_sizes = [0.106, 0.068, 0.106, 0.068, 0.118]
    portrait_sizes = [0.076, 0.050, 0.076, 0.050, 0.086]

    temp = []
    for body, size in zip(bodies, wide_sizes):
        temp.append(text3d(f"measure-{body}", body, size, (0, 0, 0), white, extrude=0.02, bevel=0.0012))
    wide_widths = [obj.dimensions.x for obj in temp]
    for obj in temp:
        bpy.data.objects.remove(obj, do_unlink=True)
    temp = []
    for body, size in zip(bodies, portrait_sizes):
        temp.append(text3d(f"measure-p-{body}", body, size, (0, 0, 0), white, extrude=0.02, bevel=0.0012))
    portrait_widths = [obj.dimensions.x for obj in temp]
    for obj in temp:
        bpy.data.objects.remove(obj, do_unlink=True)

    gap = 0.042
    base_z = 0.210

    if portrait:
        # Portrait composition: a vertical type magazine. Each carrier is pushed
        # forward out of its slot, so the equation assembles top to bottom.
        sizes = portrait_sizes
        widths = portrait_widths
        stack_z = [0.660, 0.552, 0.452, 0.344, 0.232]
        positions = [(0.0, z) for z in stack_z]
        box("pframe-base", (0.70, 0.30, 0.110), (0, 0.02, 0.055), graphite, bevel=0.008)
        box("pframe-base-lip", (0.74, 0.33, 0.012), (0, 0.02, 0.006), steel, bevel=0.003)
        for side in (-1, 1):
            cyl(f"ppost-{side}", 0.011, 0.720, (side * 0.185, 0.020, 0.470), steel, axis="Z", verts=28)
            box(f"ppost-foot-{side}", (0.060, 0.060, 0.018), (side * 0.185, 0.020, 0.118), alloy, bevel=0.003)
            hexbolt(f"ppost-bolt-{side}", (side * 0.185, -0.010, 0.118), steel, r=0.007, depth=0.005, axis="Y")
        box("prail-top", (0.430, 0.055, 0.026), (0, 0.02, 0.828), graphite, bevel=0.004)
        box("prail-bottom", (0.430, 0.055, 0.018), (0, 0.02, 0.128), graphite, bevel=0.004)
        box("magazine", (0.400, 0.100, 0.640), (0, 0.115, 0.490), graphite, bevel=0.006)
        for index, z in enumerate(stack_z):
            box(f"mag-slot-{index}", (0.360, 0.006, 0.026), (0, 0.063, z),
                K.mat(f"slot-{index}", (0.004, 0.004, 0.005), 0.0, 0.9), bevel=0.0)
        label_positions = None
    else:
        sizes = wide_sizes
        widths = wide_widths
        total = sum(widths) + gap * 4
        cursor = -total / 2
        positions = []
        for width in widths:
            positions.append((cursor + width / 2, base_z))
            cursor += width + gap
        box("plinth", (1.78, 0.24, 0.185), (0, 0.02, 0.0925), graphite, bevel=0.008)
        box("plinth-lip", (1.84, 0.28, 0.012), (0, 0.02, 0.006), alloy, bevel=0.003)
        box("channel", (1.64, 0.105, 0.016), (0, -0.010, 0.190),
            K.mat("channel", (0.006, 0.006, 0.008), 0.0, 0.72), bevel=0.002)
        for x in (-0.72, 0.72):
            hexbolt(f"plinth-bolt-{x}", (x, -0.115, 0.070), steel, r=0.008, depth=0.006, axis="Y")
        label_positions = positions

    groups = {}
    for index, (body, size, (px, pz), width) in enumerate(zip(bodies, sizes, positions, widths)):
        material = red_type if index == 4 else steel
        g = rig(f"carrier-{index}", (px, 0, pz))
        if index in (1, 3):
            sign = box(f"insert-{index}", (0.052, 0.022, 0.068 if index == 1 else 0.040),
                       (px, -0.006, pz + (0.030 if index == 1 else 0.018)), graphite, bevel=0.002)
            gl = text3d(f"sign-{index}", body, size, (px, -0.019, pz + 0.012), white,
                        face=(px, -1.0, pz), extrude=0.003, bevel=0.0006,
                        align_x="CENTER", align_y="CENTER")
            attach(sign, g)
            attach(gl, g)
            if portrait:
                anim(g, 1, location=(px, 0.105, pz))
                anim(g, 70 if index == 1 else 138, location=(px, 0.105, pz))
                anim(g, 86 if index == 1 else 152, location=(px, 0.005, pz))
                anim(g, 90 if index == 1 else 156, location=(px, 0.0, pz))
            else:
                anim(g, 1, location=(px, 0, pz - 0.40))
                anim(g, 54 if index == 1 else 118, location=(px, 0, pz - 0.40))
                anim(g, 78 if index == 1 else 140, location=(px, 0, pz + 0.004))
                anim(g, 84 if index == 1 else 146, location=(px, 0, pz))
            groups[index] = g
            continue
        carrier = box(f"carrier-block-{index}", (width + 0.038, 0.062, 0.016),
                      (px, 0.010, pz - 0.004),
                      K.mat(f"carrier-mat-{index}", (0.008, 0.009, 0.011), 0.0, 0.58), bevel=0.002)
        collar_a = cyl(f"collar-{index}-a", 0.016, 0.020, (px - width / 2 - 0.030, 0.020, pz),
                       alloy, axis="Z", verts=20)
        collar_b = cyl(f"collar-{index}-b", 0.016, 0.020, (px + width / 2 + 0.030, 0.020, pz),
                       alloy, axis="Z", verts=20)
        obj = text3d(f"figure-{index}", body, size, (px, -0.004, pz), material,
                     face=(px, -1.0, pz), extrude=0.024 if index != 4 else 0.030,
                     bevel=0.0016, align_x="CENTER", align_y="BOTTOM")
        for part in (carrier, collar_a, collar_b, obj):
            attach(part, g)
        groups[index] = g


    p0 = groups[0]
    if portrait:
        anim(p0, 1, location=(positions[0][0], 0.105, positions[0][1]))
        anim(p0, 20, location=(positions[0][0], 0.105, positions[0][1]))
        anim(p0, 38, location=(positions[0][0], 0.005, positions[0][1]))
        anim(p0, 44, location=(positions[0][0], 0.0, positions[0][1]))
    else:
        anim(p0, 1, location=(positions[0][0] - 0.18, 0, positions[0][1]))
        anim(p0, 16, location=(positions[0][0] - 0.18, 0, positions[0][1]))
        anim(p0, 52, location=(positions[0][0], 0, positions[0][1]))
        anim(p0, 58, location=(positions[0][0] + 0.004, 0, positions[0][1]))
        anim(p0, 64, location=(positions[0][0], 0, positions[0][1]))

    p2 = groups[2]
    if portrait:
        anim(p2, 1, location=(positions[2][0], 0.105, positions[2][1]))
        anim(p2, 92, location=(positions[2][0], 0.105, positions[2][1]))
        anim(p2, 110, location=(positions[2][0], 0.005, positions[2][1]))
        anim(p2, 116, location=(positions[2][0], 0.0, positions[2][1]))
    else:
        anim(p2, 1, location=(positions[2][0] + 0.66, 0, positions[2][1]))
        anim(p2, 74, location=(positions[2][0] + 0.66, 0, positions[2][1]))
        anim(p2, 104, location=(positions[2][0], 0, positions[2][1]))
        anim(p2, 110, location=(positions[2][0] - 0.003, 0, positions[2][1]))
        anim(p2, 116, location=(positions[2][0], 0, positions[2][1]))

    p4 = groups[4]
    if portrait:
        anim(p4, 1, location=(positions[4][0], 0.105, positions[4][1]))
        anim(p4, 158, location=(positions[4][0], 0.105, positions[4][1]))
        anim(p4, 172, location=(positions[4][0], 0.005, positions[4][1]))
        anim(p4, 178, location=(positions[4][0], 0.0, positions[4][1]))
        anim(p4, 184, location=(positions[4][0], 0.0, positions[4][1] - 0.0015))
        anim(p4, 190, location=(positions[4][0], 0.0, positions[4][1]))
    else:
        anim(p4, 1, location=(positions[4][0] + 0.78, 0, positions[4][1]))
        anim(p4, 148, location=(positions[4][0] + 0.78, 0, positions[4][1]))
        anim(p4, 172, location=(positions[4][0], 0, positions[4][1]))
        anim(p4, 180, location=(positions[4][0] + 0.004, 0, positions[4][1]))
        anim(p4, 186, location=(positions[4][0], 0, positions[4][1]))


    # Lighting: a raking strip reveals the bevels; a cool rim separates the wall.
    key = strip("rake", (-0.46, -0.78, 0.56), 46, length=0.90, width=0.030,
                colour=(1.0, 0.98, 0.95), target=(0.02, 0, 0.26))
    anim(key, 1, location=(-0.30, -0.86, 0.58))
    anim(key, 40, location=(-0.20, -0.80, 0.55))
    strip("rim", (0.46, 0.26, 0.55), 38, length=0.60, width=0.028,
          colour=(0.58, 0.74, 1.0), target=(0.05, 0, 0.24))
    lamp("ambient", (0.0, -1.20, 0.62), 6, size=1.2, colour=(1.0, 0.96, 0.92),
         target=(0.0, 0, 0.24))

    if portrait:
        camera(scene, [
            (1, (0.02, -1.26, 0.41), (0.0, 0.02, 0.45)),
            (96, (0.00, -1.19, 0.40), (0.0, 0.02, 0.44)),
            (192, (-0.02, -1.13, 0.39), (0.0, 0.02, 0.43)),
        ], lens=50, fstop=4.0, focus=lambda f: (0, 0.0, 0.46))
    else:
        camera(scene, [
            (1, (-0.317, -1.02, 0.49), (-0.317, 0.0, 0.262)),
            (54, (-0.317, -1.00, 0.48), (-0.317, 0.0, 0.260)),
            (96, (-0.001, -0.98, 0.48), (-0.001, 0.0, 0.260)),
            (148, (0.152, -0.96, 0.48), (0.152, 0.0, 0.260)),
            (168, (0.315, -0.95, 0.47), (0.315, 0.0, 0.282)),
            (192, (0.315, -0.88, 0.46), (0.315, 0.0, 0.290)),
        ], lens=60, fstop=4.0, focus=lambda f: (0.315 if f > 168 else 0.0, 0.0, 0.275))

    ease_all()
    return scene, "a05v2"


# ═════════════════════════════ A06 · LEDGER LOOM ═════════════════════════════
def build_a06(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.15, refl=0.30, bg_strength=0.24)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.30)
    ally = machined("ally", (0.40, 0.42, 0.46), 0.32, 0.40)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.35)
    brassm = brass()
    white = K.mat("chalk", (0.86, 0.86, 0.82), 0.0, 0.42)
    red = K.mat("red-mark", (0.44, 0.012, 0.020), 0.18, 0.34)
    plate_mat = machined("plate", (0.19, 0.20, 0.23), 0.36, 0.30)
    redglow = emissive("loom-glow", (1.0, 0.05, 0.08), 5.0)

    wall = K.mat("wall", (0.007, 0.008, 0.010), 0.0, 0.92)
    backdrop(scene, wall, floor=False, wall_y=0.85, height=1.35)
    K.plane("bench", (2.2, 1.4), (0, 0, -0.002), pbr("bench", "Concrete048", 0.0, 0.82, normal=0.4))

    # Loom frame ------------------------------------------------------------
    box("loom-base", (0.80, 0.24, 0.050), (0, 0, 0.025), graphite, bevel=0.006)
    box("loom-base-lip", (0.84, 0.27, 0.010), (0, 0, 0.005), darksteel, bevel=0.002)
    for side in (-1, 1):
        box(f"upright-{side}", (0.032, 0.060, 0.690), (side * 0.300, 0, 0.395), graphite, bevel=0.004)
        box(f"upright-foot-{side}", (0.075, 0.090, 0.016), (side * 0.300, 0, 0.058), ally, bevel=0.003)
        for dy in (-0.030, 0.030):
            hexbolt(f"foot-bolt-{side}-{dy}", (side * 0.300, dy, 0.068), ally, r=0.006, depth=0.005)
    box("loom-head", (0.660, 0.060, 0.040), (0, 0, 0.750), graphite, bevel=0.005)
    box("loom-sill", (0.660, 0.060, 0.028), (0, 0, 0.120), graphite, bevel=0.004)
    box("anchor-bar", (0.600, 0.026, 0.014), (0, 0, 0.722), ally, bevel=0.002)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)

    # Thirteen tensioned filaments and their hanging plates -----------------
    xs = [-0.240 + i * 0.040 for i in range(13)]
    plates = []
    for index, x in enumerate(xs):
        crimson = index == 7
        mat = red if crimson else ally
        turn = cyl(f"turnbuckle-{index}", 0.007, 0.018, (x, 0, 0.710), brassm, axis="Z", verts=16)
        filament = cyl(f"filament-{index}", 0.0022, 0.575, (x, 0, 0.440), mat, axis="Z", verts=10)
        collar = cyl(f"collar-{index}", 0.006, 0.008, (x, 0, 0.480), brassm, axis="Z", verts=16)
        plate = box(f"plate-{index}", (0.034, 0.005, 0.024), (x, -0.010, 0.400),
                    red if crimson else plate_mat, bevel=0.0012)
        edge = box(f"plate-edge-{index}", (0.0345, 0.0015, 0.0030), (x, -0.0130, 0.411),
                   brassm, bevel=0.0003)
        tab = box(f"tab-{index}", (0.012, 0.010, 0.010), (x, 0.0, 0.414), darksteel, bevel=0.001)
        for part in (plate, edge, tab):
            part.rotation_euler = (0, math.radians(4), 0)
        plates.append((index, x, plate, tab, crimson))

    # One crimson record sits out of register: lower and twisted.
    crimson_plate = plates[7][2]
    crimson_tab = plates[7][3]
    crimson_plate.location.z = 0.388
    crimson_tab.location.z = 0.402
    crimson_plate.rotation_euler = (0, math.radians(6), 0)

    # Shuttle rail and the travelling shuttle --------------------------------
    cyl("shuttle-rail", 0.0045, 0.760, (0, -0.035, 0.490), ally, axis="X", verts=20)
    shuttle = rig("shuttle-rig", (-0.300, -0.035, 0.447))
    shuttle_body = box("shuttle", (0.090, 0.038, 0.026), (-0.300, -0.035, 0.447), graphite, bevel=0.004)
    shuttle_nose = box("shuttle-nose", (0.030, 0.020, 0.016), (-0.252, -0.030, 0.443), brassm, bevel=0.002)
    finger = box("shuttle-finger", (0.005, 0.005, 0.034), (-0.246, -0.030, 0.421), darksteel, bevel=0.0005)
    for part in (shuttle_body, shuttle_nose, finger):
        attach(part, shuttle)
    box("shuttle-stop", (0.014, 0.040, 0.020), (0.078, -0.030, 0.447), red, bevel=0.002)

    # The tension weight on the crimson filament: it swings when the row jams.
    weight_pivot = rig("weight-pivot", (xs[7], 0, 0.108))
    rod = cyl("weight-rod", 0.003, 0.080, (xs[7], 0, 0.070), ally, axis="Z", verts=12)
    child(rod, weight_pivot)
    weight = cyl("weight", 0.017, 0.044, (xs[7], 0, 0.020), darksteel, axis="Z", verts=28)
    child(weight, weight_pivot)
    for y in (-0.012, 0.012):
        hexbolt(f"weight-bolt-{y}", (xs[7], y, 0.020), brassm, r=0.004, depth=0.004, axis="X")
    box("loom-glow", (0.030, 0.002, 0.004), (xs[7], -0.020, 0.380), redglow, bevel=0.0)

    # Motion: the shuttle aligns each record until the crimson one jams ------
    anim(shuttle, 1, location=(-0.300, -0.035, 0.447))
    anim(shuttle, 34, location=(-0.300, -0.035, 0.447))
    anim(shuttle, 156, location=(0.040, -0.035, 0.447))
    anim(shuttle, 164, location=(0.046, -0.035, 0.447))
    anim(shuttle, 178, location=(0.038, -0.035, 0.447))
    anim(shuttle, 216, location=(0.038, -0.035, 0.447))

    for index, x, plate, tab, crimson in plates:
        hit = 34 + (x + 0.300) / 0.00272
        if index == 7:
            continue
        if index < 7:
            anim(plate, 1, rotation=(0, math.radians(4), 0))
            anim(plate, max(1, hit - 2), rotation=(0, math.radians(4), 0))
            anim(plate, hit + 4, rotation=(0, math.radians(-1.2), 0))
            anim(plate, hit + 10, rotation=(0, 0, 0))
            anim(plate, 1, location=(x, -0.010, 0.400))
            anim(plate, max(1, hit - 2), location=(x, -0.010, 0.400))
            anim(plate, hit + 4, location=(x, -0.010, 0.4105))
            anim(plate, hit + 12, location=(x, -0.010, 0.409))
            anim(tab, 1, rotation=(0, math.radians(4), 0))
            anim(tab, hit + 10, rotation=(0, 0, 0))
        else:
            # The row after the jam never receives its alignment pass.
            anim(plate, 1, rotation=(0, math.radians(4), 0))
            anim(plate, 216, rotation=(0, math.radians(4), 0))

    anim(crimson_plate, 156, rotation=(0, math.radians(6), 0))
    anim(crimson_plate, 168, rotation=(0, math.radians(8.5), 0))
    anim(crimson_plate, 216, rotation=(0, math.radians(7.2), 0))
    anim(crimson_plate, 156, location=(xs[7], -0.010, 0.388))
    anim(crimson_plate, 168, location=(xs[7], -0.010, 0.384))
    anim(crimson_plate, 216, location=(xs[7], -0.010, 0.3845))
    anim(weight_pivot, 1, rotation=(0, 0, 0))
    anim(weight_pivot, 158, rotation=(0, 0, 0))
    anim(weight_pivot, 182, rotation=(0, 0, math.radians(-7)))
    anim(weight_pivot, 202, rotation=(0, 0, math.radians(4)))
    anim(weight_pivot, 216, rotation=(0, 0, math.radians(-1.5)))

    # Engraved legend on the base.
    face_cam = (0.02, -0.65, 0.34)
    text3d("loom-legend", "LEDGER LOOM  ·  REGISTER OF RECORDS", 0.010, (0, -0.122, 0.028),
           white, face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    text3d("loom-count", "07 OF 13 ALIGNED  ·  HOLD", 0.0075, (0.20, -0.122, 0.012),
           red, face=face_cam, extrude=0.0006, bevel=0.0001, align_x="CENTER", align_y="CENTER")

    # Light: a hard backlight makes the filaments read; a low warm key on the plates.
    strip("backlight", (0.0, 0.42, 0.52), 60, length=0.70, width=0.028,
          colour=(0.66, 0.80, 1.0), target=(0.0, 0, 0.45))
    lamp("key", (-0.48, -0.52, 0.50), 18, size=0.40, size_y=0.20, colour=(1.0, 0.92, 0.82),
         target=(0.0, -0.02, 0.42))
    lamp("fill", (0.20, -0.60, 0.20), 4, size=0.60, colour=(0.90, 0.94, 1.0), target=(0.0, 0, 0.35))

    if portrait:
        camera(scene, [
            (1, -0.22, -0.78, 0.47), (0.0, 0, 0.405),
            (80, 0.0, -0.64, 0.45), (0.02, 0, 0.405),
            (156, 0.08, -0.52, 0.44), (0.04, 0, 0.40),
            (216, 0.06, -0.48, 0.43), (0.042, 0, 0.398),
        ], lens=72, fstop=2.8, focus=lambda f: (0.04, 0, 0.40))
    else:
        camera(scene, [
            (1, -0.30, -0.86, 0.49), (0.0, 0, 0.405),
            (80, -0.04, -0.70, 0.46), (0.02, 0, 0.405),
            (156, 0.06, -0.56, 0.44), (0.04, 0, 0.40),
            (216, 0.048, -0.50, 0.435), (0.042, 0, 0.398),
        ], lens=68, fstop=2.8, focus=lambda f: (0.04, 0, 0.40))

    ease_all()
    return scene, "a06"



BUILDERS = {"a01v2": build_a01, "a02": build_a02, "a05v2": build_a05, "a06": build_a06}


# ───────────────────────────── main ─────────────────────────────
def main():
    global FONT
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True, choices=sorted(BUILDERS))
    parser.add_argument("--stage", default="diag",
                        choices=["diag", "stills", "preview", "master", "portrait", "web"])
    parser.add_argument("--width", type=int)
    parser.add_argument("--height", type=int)
    parser.add_argument("--samples", type=int)
    parser.add_argument("--portrait", action="store_true")
    parser.add_argument("--crf", type=int, default=20)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)

    FONT = None

    scene, name = BUILDERS[args.scene](portrait=args.portrait)
    enable_gpu()
    out = OUT / name
    out.mkdir(parents=True, exist_ok=True)
    frames = list(range(1, scene.frame_end + 1))
    started = time.time()

    if args.stage == "diag":
        width, height, samples = 800, 450, 24
        tags = [("open", 1), ("mid", int(scene.frame_end * 0.62)), ("climax", int(scene.frame_end * 0.78)),
                ("settled", scene.frame_end - 1)]
        for tag, frame in tags:
            path = render_still(scene, frame, out / f"diag-{tag}.png", width, height, samples)
            print("diag", path, path.stat().st_size, flush=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-diag.blend"))
        print("diag_seconds", round(time.time() - started, 1), flush=True)
        return

    if args.stage == "stills":
        width, height, samples = args.width or 1280, args.height or 720, args.samples or 48
        for tag, frame in (("opening", 1), ("climax", int(scene.frame_end * 0.82)),
                           ("settled", scene.frame_end - 1)):
            render_still(scene, frame, out / f"{tag}-{width}x{height}.png", width, height, samples)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-hero.blend"))
        return

    if args.stage == "web":
        # Re-encode delivery files from existing renders; nothing is rendered here.
        report = {"scene": name, "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        preview = out / "preview.mp4"
        masters = sorted(out.glob("master-*.mp4"))
        portraits = sorted(out.glob("portrait-*.mp4"))
        best = masters[-1] if masters else (preview if preview.exists() else None)
        if best is not None:
            web_version(best, out / "web-960x540.mp4", 960, 540, 25)
            poster(best, out / "poster-960x540.jpg", 5.0)
            report["web_960x540"] = probe(out / "web-960x540.mp4")
        if masters:
            web_version(masters[-1], out / "web-1280x720.mp4", 1280, 720, 27)
            poster(masters[-1], out / "poster-1280x720.jpg", 5.5)
            report["web_1280x720"] = probe(out / "web-1280x720.mp4")
        if portraits:
            web_version(portraits[-1], out / "web-720x1280.mp4", 720, 1280, 27)
            poster(portraits[-1], out / "poster-720x1280.jpg", 5.5)
            report["web_720x1280"] = probe(out / "web-720x1280.mp4")
        (out / "web-receipt.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, indent=2), flush=True)
        return

    # Sequence stages
    if args.stage == "preview":
        width, height, samples = args.width or 960, args.height or 540, args.samples or 32
        label = "preview"
        crf = args.crf
    elif args.stage == "master":
        width, height, samples = args.width or 1920, args.height or 1080, args.samples or 56
        label = f"master-{width}x{height}"
        crf = args.crf
    elif args.stage == "portrait":
        width, height, samples = args.width or 1080, args.height or 1920, args.samples or 48
        label = f"portrait-{width}x{height}"
        crf = args.crf
    else:
        raise SystemExit("unknown stage")

    mp4, seconds = render_sequence(scene, out, frames, width, height, samples, label, crf)
    meta = probe(mp4)
    stills = {}
    still_w, still_h = (720, 1280) if "1080x1920" in label else (1280, 720)
    for tag, frame in (("opening", 1), ("climax", int(scene.frame_end * 0.88)),
                       ("settled", scene.frame_end - 1)):
        path = render_still(scene, frame, out / f"{label}-{tag}.png", still_w, still_h, 40)
        stills[tag] = str(path.relative_to(ROOT)).replace("\\", "/")
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-{label}.blend"))

    receipt_path = out / "receipt.json"
    receipt = json.loads(receipt_path.read_text()) if receipt_path.exists() else {"scene": name, "renders": {}}
    receipt.update({"scene": name, "frames_total": len(frames), "fps": FPS, "source_build": "tools/motion_r11/build.py",
                    "font": str(FONT_PATH) if FONT_PATH.exists() else "Blender default"})
    receipt.setdefault("renders", {})[label] = {
        **meta, "samples": samples, "render_seconds": seconds, "stills": stills,
        "path": str(mp4.relative_to(ROOT)).replace("\\", "/"),
    }
    receipt["defects"] = [
        "Diagnostics judged by the production agent; defects listed in var/motion/r11/DIAGNOSTICS.md.",
    ]
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print("DONE", json.dumps({"mp4": str(mp4), **meta, "seconds": seconds}, indent=2), flush=True)


if __name__ == "__main__":
    main()
