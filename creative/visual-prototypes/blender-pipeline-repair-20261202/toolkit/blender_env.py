"""Blender environment locator, strict GPU (OptiX/CUDA) verifier, and camera validator.

Supports two execution modes:
  1. Host Python CLI: locates portable/system Blender, queries version, and runs an
     isolated `--background --factory-startup --python-exit-code 1` probe inside Blender
     to prove GPU OptiX/CUDA availability (fails non-zero instead of falling back to CPU).
  2. Imported inside Blender Python (`import bpy` succeeds): provides
     `verify_and_configure_gpu(...)` and `validate_scene_cameras(...)`.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

DEFAULT_BLENDER_CANDIDATES = [
    os.environ.get("BLENDER_EXE", ""),
    r"C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe",
    "blender",
]

try:
    import bpy  # type: ignore

    IN_BLENDER = True
except ImportError:
    bpy = None  # type: ignore
    IN_BLENDER = False


def locate_blender(explicit: str | None = None) -> Path:
    """Locate Blender executable or raise FileNotFoundError loudly."""
    candidates = [explicit] if explicit else DEFAULT_BLENDER_CANDIDATES
    for raw in candidates:
        if not raw:
            continue
        p = Path(raw)
        if p.is_file():
            return p.resolve()
        found = shutil.which(raw)
        if found:
            return Path(found).resolve()
    raise FileNotFoundError(
        "Blender executable not found. Checked explicit path, BLENDER_EXE, "
        r"C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe, and PATH."
    )


def get_blender_version_string(blender_exe: Path) -> str:
    res = subprocess.run(
        [str(blender_exe), "--version"],
        capture_output=True,
        text=True,
        check=True,
    )
    first = (res.stdout or "").strip().splitlines()
    return first[0].strip() if first else "Unknown"


def verify_and_configure_gpu(
    scene: Any,
    *,
    require: str = "optix",
    prefer_name: str = "RTX 5090",
    denoiser: str | None = "OPTIX",
) -> dict[str, Any]:
    """Verify OptiX/CUDA GPU inside Blender and fail loudly if unavailable.

    Never falls back silently to CPU or NONE compute_device_type.
    """
    if not IN_BLENDER:
        raise RuntimeError("verify_and_configure_gpu() must be called inside Blender Python")

    req = require.lower()
    if req not in ("optix", "cuda", "gpu"):
        raise ValueError(f"Unsupported require mode: {require}")

    scene.render.engine = "CYCLES"
    cycles_addon = bpy.context.preferences.addons.get("cycles")
    if cycles_addon is None:
        raise RuntimeError("Cycles addon is missing or disabled in Blender preferences")

    prefs = cycles_addon.preferences
    available_types: list[str] = []
    probe_order = ["OPTIX", "CUDA"] if req in ("optix", "gpu") else ["CUDA"]
    if req == "optix":
        probe_order = ["OPTIX"]

    selected_type = None
    selected_devices = []
    all_devices_snapshot: list[dict[str, Any]] = []

    for ctype in probe_order:
        try:
            prefs.compute_device_type = ctype
        except Exception as exc:
            if req == "optix" and ctype == "OPTIX":
                raise RuntimeError(f"Blender rejected compute_device_type='OPTIX': {exc}") from exc
            continue
        if hasattr(prefs, "get_devices"):
            prefs.get_devices()
        devices = list(prefs.devices)
        all_devices_snapshot = [
            {
                "name": d.name,
                "type": getattr(d, "type", ""),
                "use": bool(d.use),
                "id": getattr(d, "id", None),
            }
            for d in devices
        ]
        matching = [d for d in devices if getattr(d, "type", "") == ctype]
        if matching:
            available_types.append(ctype)
            preferred = [d for d in matching if prefer_name and prefer_name in d.name]
            selected_devices = preferred or [matching[0]]
            selected_type = ctype
            break

    if not selected_type or not selected_devices:
        raise RuntimeError(
            f"Required Cycles GPU backend ({require.upper()}) is unavailable; "
            f"refusing CPU fallback. Observed devices: {all_devices_snapshot}"
        )

    for d in prefs.devices:
        d.use = d in selected_devices

    scene.cycles.device = "GPU"
    if scene.cycles.device != "GPU":
        raise RuntimeError(f"Failed to set scene.cycles.device='GPU' (got {scene.cycles.device!r})")

    if denoiser is not None:
        eff_denoiser = denoiser
        if eff_denoiser == "OPTIX" and selected_type != "OPTIX":
            eff_denoiser = "OPENIMAGEDENOISE"
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = eff_denoiser

    return {
        "blender_version": bpy.app.version_string,
        "compute_device_type": prefs.compute_device_type,
        "scene_cycles_device": scene.cycles.device,
        "denoiser": scene.cycles.denoiser if scene.cycles.use_denoising else None,
        "active_devices": [d.name for d in selected_devices],
        "devices": [
            {
                "name": d.name,
                "type": getattr(d, "type", ""),
                "use": bool(d.use),
                "id": getattr(d, "id", None),
            }
            for d in prefs.devices
        ],
        "cpu_fallback": False,
    }


def validate_scene_cameras(scene: Any, camera_obj: Any | None = None) -> list[dict[str, Any]]:
    """Inspect cameras for broken constraints (e.g. TRACK_NEGATIVE_Z + UP_Z) or missed center rays."""
    if not IN_BLENDER:
        raise RuntimeError("validate_scene_cameras() must be called inside Blender Python")

    from mathutils import Vector

    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    targets = [camera_obj] if camera_obj is not None else [o for o in scene.objects if o.type == "CAMERA"]
    results: list[dict[str, Any]] = []

    for cam in targets:
        mw = cam.matrix_world
        fwd = mw.to_quaternion() @ Vector((0.0, 0.0, -1.0))
        hit, loc, _norm, _idx, hit_obj, _mat = scene.ray_cast(deps, mw.translation, fwd)
        broken_constraints = []
        constraints_info = []
        for c in cam.constraints:
            info = {
                "name": c.name,
                "type": c.type,
                "is_valid": bool(c.is_valid),
                "enabled": bool(c.enabled),
                "mute": bool(c.mute),
                "track_axis": getattr(c, "track_axis", None),
                "up_axis": getattr(c, "up_axis", None),
                "target": c.target.name if getattr(c, "target", None) else None,
            }
            constraints_info.append(info)
            if c.enabled and not c.mute and not c.is_valid:
                broken_constraints.append(info)

        results.append(
            {
                "camera": cam.name,
                "location": [round(v, 4) for v in mw.translation],
                "forward_world": [round(v, 4) for v in fwd],
                "center_ray_hit": bool(hit),
                "center_ray_obj": hit_obj.name if hit_obj else None,
                "center_ray_loc": [round(v, 4) for v in loc] if hit else None,
                "constraints": constraints_info,
                "broken_constraints": broken_constraints,
            }
        )
    return results


def probe_blender_env(
    blender_exe: Path,
    *,
    require: str = "optix",
    prefer_name: str = "RTX 5090",
) -> dict[str, Any]:
    """Run an isolated Blender probe to verify version + OptiX/CUDA availability."""
    version_line = get_blender_version_string(blender_exe)
    cmd = [
        str(blender_exe),
        "--background",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        str(Path(__file__).resolve()),
        "--",
        "--_in_blender",
        "--require",
        require,
        "--prefer",
        prefer_name,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    marker = "BLENDER_ENV_JSON:"
    payload = None
    for line in (proc.stdout or "").splitlines():
        if line.startswith(marker):
            payload = json.loads(line[len(marker) :])
            break
    if proc.returncode != 0 or payload is None:
        raise RuntimeError(
            f"Blender GPU verification failed (exit={proc.returncode}) for {blender_exe}.\n"
            f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )
    payload["blender_executable"] = str(blender_exe)
    payload["version_banner"] = version_line
    return payload


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Locate Blender and verify OptiX/CUDA GPU availability")
    parser.add_argument("--blender", default=None, help="Explicit path to blender.exe")
    parser.add_argument("--require", choices=("optix", "cuda", "gpu"), default="optix")
    parser.add_argument("--prefer", default="RTX 5090")
    parser.add_argument("--json", action="store_true", help="Print JSON output only")
    parser.add_argument("--receipt", default=None, help="Optional path to write verification JSON")
    parser.add_argument("--_in_blender", action="store_true", help=argparse.SUPPRESS)
    return parser.parse_args(argv)


def main() -> int:
    if IN_BLENDER:
        raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
        args = _parse_args(raw)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        info = verify_and_configure_gpu(
            bpy.context.scene,
            require=args.require,
            prefer_name=args.prefer,
        )
        print("BLENDER_ENV_JSON:" + json.dumps(info))
        return 0

    args = _parse_args(sys.argv[1:])
    blender_exe = locate_blender(args.blender)
    info = probe_blender_env(blender_exe, require=args.require, prefer_name=args.prefer)
    if args.receipt:
        Path(args.receipt).parent.mkdir(parents=True, exist_ok=True)
        Path(args.receipt).write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    if args.json:
        print(json.dumps(info, indent=2))
    else:
        print(f"Blender Executable : {info['blender_executable']}")
        print(f"Blender Version    : {info['version_banner']} ({info['blender_version']})")
        print(f"Cycles Backend     : {info['compute_device_type']} ({info['scene_cycles_device']})")
        print(f"Active GPU(s)      : {', '.join(info['active_devices'])}")
        print(f"Denoiser           : {info['denoiser']}")
        print(f"CPU Fallback       : {info['cpu_fallback']}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
