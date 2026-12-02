"""Read-only Blender scene/Cycles inspection; emits sanitized JSON to a caller-selected local file."""
from __future__ import annotations
import json
import sys
from pathlib import Path
import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = Path(args[0]).resolve() if args else Path("scene-inspection.json").resolve()
scene = bpy.context.scene
cycles = scene.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.refresh_devices()
except Exception:
    pass

devices = []
for device in prefs.devices:
    devices.append({
        "name": device.name,
        "type": device.type,
        "use": bool(device.use),
        "id": device.id,
    })

def mat_info(mat):
    if mat is None:
        return None
    result = {
        "name": mat.name,
        "use_nodes": bool(getattr(mat, "use_nodes", False)),
        "diffuse_color": list(mat.diffuse_color),
        "metallic": float(mat.metallic),
        "roughness": float(mat.roughness),
    }
    if mat.use_nodes and mat.node_tree:
        result["nodes"] = [{"name": n.name, "type": n.type} for n in mat.node_tree.nodes]
    return result

def vec(v):
    return [float(x) for x in v]

objects = []
for obj in bpy.data.objects:
    item = {
        "name": obj.name,
        "type": obj.type,
        "location": vec(obj.location),
        "rotation_euler": vec(obj.rotation_euler),
        "scale": vec(obj.scale),
        "matrix_world": [list(row) for row in obj.matrix_world],
        "hide_render": bool(obj.hide_render),
        "hide_viewport": bool(obj.hide_viewport),
        "visible_camera": bool(getattr(obj, "visible_camera", True)),
        "visible_diffuse": bool(getattr(obj, "visible_diffuse", True)),
        "visible_glossy": bool(getattr(obj, "visible_glossy", True)),
        "visible_transmission": bool(getattr(obj, "visible_transmission", True)),
        "visible_volume_scatter": bool(getattr(obj, "visible_volume_scatter", True)),
        "parent": obj.parent.name if obj.parent else None,
        "materials": [m.name if m else None for m in obj.data.materials] if obj.type == "MESH" and obj.data else [],
    }
    if obj.type == "LIGHT":
        item["light"] = {
            "light_type": obj.data.type,
            "energy": float(obj.data.energy),
            "color": vec(obj.data.color),
            "size": float(getattr(obj.data, "size", 0.0)),
            "size_y": float(getattr(obj.data, "size_y", 0.0)),
            "spot_size": float(getattr(obj.data, "spot_size", 0.0)),
            "shadow_soft_size": float(getattr(obj.data, "shadow_soft_size", 0.0)),
        }
    if obj.type == "CAMERA":
        item["camera"] = {
            "camera_type": obj.data.type,
            "lens": float(obj.data.lens),
            "sensor_width": float(obj.data.sensor_width),
            "sensor_fit": obj.data.sensor_fit,
            "shift_x": float(obj.data.shift_x),
            "shift_y": float(obj.data.shift_y),
            "clip_start": float(obj.data.clip_start),
            "clip_end": float(obj.data.clip_end),
            "dof_use_dof": bool(obj.data.dof.use_dof),
        }
    objects.append(item)

world = scene.world
world_info = None
if world:
    world_info = {
        "name": world.name,
        "color": vec(world.color),
        "use_nodes": bool(world.use_nodes),
        "nodes": [{"name": n.name, "type": n.type} for n in world.node_tree.nodes] if world.use_nodes and world.node_tree else [],
    }

report = {
    "blender_version": bpy.app.version_string,
    "scene": scene.name,
    "render_engine": scene.render.engine,
    "scene_cycles_device": cycles.device,
    "compute_device_type": prefs.compute_device_type,
    "cycles_devices": devices,
    "optix_device_count": sum(1 for d in devices if d["type"] == "OPTIX" and d["use"]),
    "camera": scene.camera.name if scene.camera else None,
    "resolution": [scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage],
    "film_transparent": bool(scene.render.film_transparent),
    "pixel_aspect": [scene.render.pixel_aspect_x, scene.render.pixel_aspect_y],
    "world": world_info,
    "view_settings": {
        "view_transform": scene.view_settings.view_transform,
        "look": scene.view_settings.look,
        "exposure": float(scene.view_settings.exposure),
        "gamma": float(scene.view_settings.gamma),
    },
    "color_management_display": scene.display_settings.display_device,
    "fps": scene.render.fps,
    "frame_start": scene.frame_start,
    "frame_end": scene.frame_end,
    "frame_current": scene.frame_current,
    "object_count": len(bpy.data.objects),
    "mesh_count": sum(1 for o in bpy.data.objects if o.type == "MESH"),
    "renderable_mesh_count": sum(1 for o in bpy.data.objects if o.type == "MESH" and not o.hide_render and o.visible_camera),
    "material_count": len(bpy.data.materials),
    "materials": [mat_info(m) for m in bpy.data.materials],
    "image_count": len(bpy.data.images),
    "images": [{"name": i.name, "filepath": i.filepath, "packed": bool(i.packed_file), "size": list(i.size)} for i in bpy.data.images],
    "actions": [{"name": a.name, "frame_range": list(a.frame_range), "slots": len(getattr(a, "slots", []))} for a in bpy.data.actions],
    "nla_track_count": sum(len(o.animation_data.nla_tracks) if o.animation_data else 0 for o in bpy.data.objects),
    "objects": objects,
}
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps({k: report[k] for k in ["blender_version", "render_engine", "scene_cycles_device", "compute_device_type", "optix_device_count", "camera", "renderable_mesh_count", "world", "view_settings", "actions", "nla_track_count"]}, indent=2))
print("INSPECTION_JSON=" + str(out))
