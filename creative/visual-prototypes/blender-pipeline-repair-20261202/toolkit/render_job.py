"""Headless Blender render wrapper with strict GPU verification and JSON receipts.

Run with host Python (recommended, automatically invokes Blender and measures luminance):
  uv run --with pillow python render_job.py --blend scene.blend --camera Cam --start-frame 1 --end-frame 24 --out-dir out/

Or invoke directly inside Blender:
  blender --background --factory-startup --python-exit-code 1 --python render_job.py -- --blend scene.blend ...
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

TOOLKIT_DIR = Path(__file__).resolve().parent
if str(TOOLKIT_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLKIT_DIR))

import blender_env  # noqa: E402
import qa_frames  # noqa: E402

try:
    import bpy  # type: ignore

    IN_BLENDER = True
except ImportError:
    bpy = None  # type: ignore
    IN_BLENDER = False


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Safe headless Blender render job with GPU guard and JSON receipt")
    p.add_argument("--blend", required=True, help="Input .blend file (opened read-only)")
    p.add_argument("--out-dir", required=True, help="Output directory for rendered images and receipt")
    p.add_argument("--camera", default=None, help="Camera object name (defaults to scene active camera)")
    p.add_argument("--frame", type=int, default=None, help="Single frame to render")
    p.add_argument("--start-frame", type=int, default=None, help="Sequence start frame")
    p.add_argument("--end-frame", type=int, default=None, help="Sequence end frame")
    p.add_argument("--step", type=int, default=1, help="Frame step (default 1)")
    p.add_argument("--prefix", default="frame_", help="Sequence filename prefix (default frame_)")
    p.add_argument("--single-name", default=None, help="Exact PNG filename for single-frame render")
    p.add_argument("--width", type=int, default=None, help="Override render resolution_x")
    p.add_argument("--height", type=int, default=None, help="Override render resolution_y")
    p.add_argument("--res-percent", type=int, default=None, help="Override resolution_percentage (e.g. 50 or 100)")
    p.add_argument("--samples", type=int, default=None, help="Cycles max samples")
    p.add_argument("--adaptive", dest="adaptive", action="store_true", default=True)
    p.add_argument("--no-adaptive", dest="adaptive", action="store_false")
    p.add_argument("--adaptive-threshold", type=float, default=0.03, help="Adaptive sampling noise threshold (default 0.03)")
    p.add_argument("--denoise", dest="denoise", action="store_true", default=True)
    p.add_argument("--no-denoise", dest="denoise", action="store_false")
    p.add_argument("--denoiser", default="OPTIX", choices=("OPTIX", "OPENIMAGEDENOISE"))
    p.add_argument("--require-gpu", default="optix", choices=("optix", "cuda", "gpu"))
    p.add_argument("--prefer-gpu", default="RTX 5090")
    p.add_argument("--view-transform", default=None)
    p.add_argument("--look", default=None)
    p.add_argument("--exposure", type=float, default=None)
    p.add_argument("--film-transparent", choices=("true", "false"), default=None)
    p.add_argument("--color-mode", choices=("RGB", "RGBA"), default="RGBA")
    p.add_argument("--color-depth", choices=("8", "16"), default="8")
    p.add_argument("--allow-invalid-cameras", action="store_true", help="Warn instead of aborting if a camera constraint is invalid")
    p.add_argument("--skip-existing", action="store_true", help="Skip frames whose output file already exists and is non-empty")
    p.add_argument("--receipt", default=None, help="JSON receipt path (default <out-dir>/render-receipt.json)")
    p.add_argument("--blender", default=None, help="Explicit Blender executable path")
    p.add_argument("--_in_blender", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--_worker-out", default=None, help=argparse.SUPPRESS)
    return p.parse_args(argv)


def _resolve_frames(args: argparse.Namespace, scene_start: int, scene_end: int) -> list[int]:
    if args.frame is not None:
        return [args.frame]
    start = args.start_frame if args.start_frame is not None else scene_start
    end = args.end_frame if args.end_frame is not None else scene_end
    if end < start:
        raise ValueError(f"end-frame ({end}) < start-frame ({start})")
    return list(range(start, end + 1, args.step))


def _run_inside_blender(args: argparse.Namespace) -> dict[str, Any]:
    blend_path = Path(args.blend).resolve()
    if not blend_path.is_file():
        raise FileNotFoundError(f"Blend file not found: {blend_path}")

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=str(blend_path))
    scene = bpy.context.scene

    gpu_info = blender_env.verify_and_configure_gpu(
        scene,
        require=args.require_gpu,
        prefer_name=args.prefer_gpu,
        denoiser=args.denoiser if args.denoise else None,
    )

    if args.camera:
        cam = bpy.data.objects.get(args.camera)
        if cam is None or cam.type != "CAMERA":
            available = [o.name for o in bpy.data.objects if o.type == "CAMERA"]
            raise RuntimeError(f"Camera {args.camera!r} not found. Available cameras: {available}")
        scene.camera = cam
    elif scene.camera is None:
        raise RuntimeError("No --camera specified and scene has no active camera")

    cam = scene.camera
    cam_validation = blender_env.validate_scene_cameras(scene, cam)
    if cam_validation[0]["broken_constraints"] and not args.allow_invalid_cameras:
        raise RuntimeError(
            f"Camera {cam.name!r} has invalid constraints (likely TRACK_NEGATIVE_Z + UP_Z): "
            f"{cam_validation[0]['broken_constraints']}"
        )

    if args.width is not None:
        scene.render.resolution_x = args.width
    if args.height is not None:
        scene.render.resolution_y = args.height
    if args.res_percent is not None:
        scene.render.resolution_percentage = args.res_percent

    if args.samples is not None:
        scene.cycles.samples = args.samples
    scene.cycles.use_adaptive_sampling = args.adaptive
    scene.cycles.adaptive_threshold = args.adaptive_threshold
    scene.cycles.use_denoising = args.denoise
    if args.denoise:
        eff_denoiser = args.denoiser
        if eff_denoiser == "OPTIX" and gpu_info["compute_device_type"] != "OPTIX":
            eff_denoiser = "OPENIMAGEDENOISE"
        scene.cycles.denoiser = eff_denoiser

    if args.view_transform is not None:
        scene.view_settings.view_transform = args.view_transform
    if args.look is not None:
        scene.view_settings.look = args.look
    if args.exposure is not None:
        scene.view_settings.exposure = args.exposure
    if args.film_transparent is not None:
        scene.render.film_transparent = args.film_transparent == "true"

    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = args.color_mode
    scene.render.image_settings.color_depth = args.color_depth
    scene.render.use_overwrite = True
    scene.render.use_file_extension = True

    frames = _resolve_frames(args, scene.frame_start, scene.frame_end)
    if args.single_name and len(frames) != 1:
        raise ValueError("--single-name can only be used with a single frame")

    started_utc = datetime.now(timezone.utc).isoformat()
    t0 = time.perf_counter()
    rendered_records: list[dict[str, Any]] = []

    for idx, f in enumerate(frames, start=1):
        if args.single_name:
            target_name = args.single_name if args.single_name.lower().endswith(".png") else f"{args.single_name}.png"
            out_file = out_dir / target_name
        else:
            out_file = out_dir / f"{args.prefix}{f:04d}.png"

        if args.skip_existing and out_file.is_file() and out_file.stat().st_size > 0:
            rendered_records.append(
                {
                    "frame": f,
                    "path": str(out_file),
                    "file": out_file.name,
                    "render_sec": 0.0,
                    "skipped_existing": True,
                }
            )
            continue

        ft0 = time.perf_counter()
        scene.frame_set(f)
        scene.render.filepath = str(out_file)
        bpy.ops.render.render(write_still=True)
        ft1 = time.perf_counter()
        if not out_file.is_file() or out_file.stat().st_size == 0:
            raise RuntimeError(f"Expected rendered output missing or empty: {out_file}")

        elapsed_f = round(ft1 - ft0, 4)
        rendered_records.append(
            {
                "frame": f,
                "path": str(out_file),
                "file": out_file.name,
                "render_sec": elapsed_f,
                "skipped_existing": False,
            }
        )
        print(f"[render_job {idx}/{len(frames)}] frame={f} -> {out_file.name} ({elapsed_f:.2f}s)", flush=True)

    render_elapsed = round(time.perf_counter() - t0, 4)
    finished_utc = datetime.now(timezone.utc).isoformat()

    eff_w = int(scene.render.resolution_x * scene.render.resolution_percentage / 100)
    eff_h = int(scene.render.resolution_y * scene.render.resolution_percentage / 100)

    return {
        "blend_path": str(blend_path),
        "camera": cam.name,
        "camera_validation": cam_validation,
        "gpu": gpu_info,
        "settings": {
            "engine": scene.render.engine,
            "samples": int(scene.cycles.samples),
            "use_adaptive_sampling": bool(scene.cycles.use_adaptive_sampling),
            "adaptive_threshold": float(scene.cycles.adaptive_threshold),
            "use_denoising": bool(scene.cycles.use_denoising),
            "denoiser": scene.cycles.denoiser if scene.cycles.use_denoising else None,
            "resolution_x": int(scene.render.resolution_x),
            "resolution_y": int(scene.render.resolution_y),
            "resolution_percentage": int(scene.render.resolution_percentage),
            "effective_resolution": [eff_w, eff_h],
            "view_transform": scene.view_settings.view_transform,
            "look": scene.view_settings.look,
            "exposure": float(scene.view_settings.exposure),
            "film_transparent": bool(scene.render.film_transparent),
            "fps": int(scene.render.fps),
            "color_mode": scene.render.image_settings.color_mode,
            "color_depth": scene.render.image_settings.color_depth,
        },
        "timing": {
            "started_utc": started_utc,
            "finished_utc": finished_utc,
            "render_elapsed_sec": render_elapsed,
        },
        "frames": rendered_records,
    }


def _enrich_with_luminance_and_finalize(
    worker_payload: dict[str, Any],
    *,
    blend_path: Path,
    blender_exe: Path | None,
    total_elapsed_sec: float,
) -> dict[str, Any]:
    frames = worker_payload["frames"]
    render_times = [f["render_sec"] for f in frames if not f.get("skipped_existing")]
    for rec in frames:
        p = Path(rec["path"])
        metrics = qa_frames.measure_image(p)
        rec.update(
            {
                "width": metrics["width"],
                "height": metrics["height"],
                "bytes": metrics["bytes"],
                "mean_rgb": metrics["mean_rgb"],
                "mean_luminance": metrics["mean_luminance"],
                "stddev_luminance": metrics["stddev_luminance"],
                "min_channel": metrics["min_channel"],
                "max_channel": metrics["max_channel"],
                "clipped_fraction": metrics["clipped_fraction"],
            }
        )

    lums = [f["mean_luminance"] for f in frames]
    worker_payload["blend_sha256"] = file_sha256(blend_path)
    worker_payload["blender_version"] = worker_payload["gpu"]["blender_version"]
    worker_payload["blender_executable"] = str(blender_exe) if blender_exe else None
    worker_payload["device"] = ", ".join(worker_payload["gpu"]["active_devices"])
    worker_payload["samples"] = worker_payload["settings"]["samples"]
    worker_payload["timing"].update(
        {
            "total_elapsed_sec": round(total_elapsed_sec, 4),
            "mean_per_frame_sec": round(sum(render_times) / len(render_times), 4) if render_times else 0.0,
            "min_per_frame_sec": min(render_times) if render_times else 0.0,
            "max_per_frame_sec": max(render_times) if render_times else 0.0,
        }
    )
    worker_payload["summary"] = {
        "frame_count": len(frames),
        "min_mean_luminance": min(lums) if lums else None,
        "max_mean_luminance": max(lums) if lums else None,
        "avg_mean_luminance": round(sum(lums) / len(lums), 4) if lums else None,
        "black_frame_count": sum(1 for f in frames if f["mean_luminance"] < 5.0 and f["max_channel"] <= 32),
    }
    return worker_payload


def main() -> int:
    if IN_BLENDER:
        raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
        args = parse_args(raw)
        payload = _run_inside_blender(args)
        if args._worker_out:
            Path(args._worker_out).write_text(json.dumps(payload, indent=2), encoding="utf-8")
        else:
            final_receipt = _enrich_with_luminance_and_finalize(
                payload,
                blend_path=Path(args.blend).resolve(),
                blender_exe=None,
                total_elapsed_sec=payload["timing"]["render_elapsed_sec"],
            )
            receipt_path = Path(args.receipt) if args.receipt else Path(args.out_dir).resolve() / "render-receipt.json"
            receipt_path.write_text(json.dumps(final_receipt, indent=2) + "\n", encoding="utf-8")
        return 0

    args = parse_args(sys.argv[1:])
    blend_path = Path(args.blend).resolve()
    if not blend_path.is_file():
        raise FileNotFoundError(f"Blend file not found: {blend_path}")

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    receipt_path = Path(args.receipt).resolve() if args.receipt else out_dir / "render-receipt.json"
    worker_tmp = out_dir / ".render_job_worker.tmp.json"

    blender_exe = blender_env.locate_blender(args.blender)
    t0 = time.perf_counter()

    forwarded = list(sys.argv[1:]) + ["--_in_blender", "--_worker-out", str(worker_tmp)]
    cmd = [
        str(blender_exe),
        "--background",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        str(Path(__file__).resolve()),
        "--",
        *forwarded,
    ]
    proc = subprocess.run(cmd)
    if proc.returncode != 0 or not worker_tmp.is_file():
        raise RuntimeError(f"Blender render subprocess failed with exit code {proc.returncode}")

    total_elapsed = time.perf_counter() - t0
    worker_payload = json.loads(worker_tmp.read_text(encoding="utf-8"))
    worker_tmp.unlink(missing_ok=True)

    receipt = _enrich_with_luminance_and_finalize(
        worker_payload,
        blend_path=blend_path,
        blender_exe=blender_exe,
        total_elapsed_sec=total_elapsed,
    )
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")

    s = receipt["summary"]
    t = receipt["timing"]
    print(
        f"RENDER_JOB COMPLETE | frames={s['frame_count']} device={receipt['device']} "
        f"samples={receipt['samples']} total={t['total_elapsed_sec']}s "
        f"per_frame={t['mean_per_frame_sec']}s lum=[{s['min_mean_luminance']}..{s['max_mean_luminance']}] "
        f"receipt={receipt_path}"
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
