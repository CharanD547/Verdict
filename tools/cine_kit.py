"""Shared helpers for the Round 7 cinematic diagnostics (A05, A07)."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import bpy
from mathutils import Vector


def setup(frames: int, fps: int = 24, width: int = 960, height: int = 600,
          samples: int = 24, exposure: float = -0.45, world: float = 0.55):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.fps = fps
    scene.frame_start = 1
    scene.frame_end = frames
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = exposure
    env = bpy.data.worlds.new("set")
    env.use_nodes = True
    env.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.014, 0.019, 1)
    env.node_tree.nodes["Background"].inputs["Strength"].default_value = world
    scene.world = env
    return scene


def mat(name: str, rgb, metallic: float = 0.0, roughness: float = 0.5, sheen: float = 0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    return material


def box(name, size, location, material, rotation=(0, 0, 0), bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    obj.data.materials.append(material)
    modifier = obj.modifiers.new("bevel", "BEVEL")
    modifier.width = bevel
    modifier.segments = 3
    return obj


def plane(name, size, location, material):
    bpy.ops.mesh.primitive_plane_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (size[0], size[1], 1)
    obj.data.materials.append(material)
    return obj


def text(body: str, size: float, centre, cam_pos, material, extrude=0.004, bevel=0.0012):
    """Type whose front face is turned toward the given camera position, so it reads
    correctly in frame instead of depending on the viewer's handedness."""
    curve = bpy.data.curves.new(body, type="FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.bevel_depth = bevel
    curve.bevel_resolution = 2
    obj = bpy.data.objects.new(body, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = (Vector(cam_pos) - Vector(centre)).to_track_quat("Z", "Y")
    obj.location = centre
    obj.data.materials.append(material)
    return obj


def label_plane(name, size, location, rotation, image_path, mirror=False, flip_v=False):
    """A printed sheet: the Chrome-rendered label as an image texture on a plane.
    `mirror` flips U, the one reliable knob for a texture that renders backwards."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (size[0], size[1], 1)
    material = bpy.data.materials.new(name + "-mat")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.62
    image = bpy.data.images.load(str(image_path), check_existing=True)
    image.colorspace_settings.name = "sRGB"
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (-1 if mirror else 1, -1 if flip_v else 1, 1)
    mapping.inputs["Location"].default_value = (1 if mirror else 0, 1 if flip_v else 0, 0)
    uv = nodes.new("ShaderNodeTexCoord")
    links.new(uv.outputs["UV"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    obj.data.materials.append(material)
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def camera(path, lens=45, fstop=8.0, focus=None):
    data = bpy.data.cameras.new("cam")
    data.lens = lens
    if fstop:
        data.dof.use_dof = True
        data.dof.aperture_fstop = fstop
        if focus:
            data.dof.focus_object = focus
    cam = bpy.data.objects.new("cam", data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    for frame, location, target in path:
        cam.location = location
        aim(cam, target)
        cam.keyframe_insert("location", frame=frame)
        cam.keyframe_insert("rotation_euler", frame=frame)
    return cam


def lamp(name, location, energy, size=0.6, colour=(1, 1, 1), target=(0, 0, 0)):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.size = size
    data.color = colour
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


def still(scene, frame: int, path: Path):
    scene.frame_set(frame)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return path.stat().st_size


def encode(frames_dir: Path, out_mp4: Path, step: int, fps: int):
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True, exist_ok=True)
    return frames_dir


def number_and_encode(scene, out: Path, frames: list[int], step: int, fps: int, width: int, height: int):
    frames_dir = out / "_frames"
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    index = 0
    for frame in frames:
        index += 1
        scene.frame_set(frame)
        scene.render.filepath = str(frames_dir / f"n{index:04d}.png")
        bpy.ops.render.render(write_still=True)
    preview = out / "preview.mp4"
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps // step),
        "-i", str(frames_dir / "n%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-crf", "23", str(preview),
    ], check=True)
    return preview


def receipt(out: Path, payload: dict):
    (out / "receipt.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
