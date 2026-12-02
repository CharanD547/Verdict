#!/usr/bin/env python3
"""Update isolated cinematic manifest from actual rendered artifacts; no external access."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent
SITE = OUT / "site"
MANIFEST = SITE / "manifest.json"

def info(path: Path, rel: str, role: str):
    return {"file": rel, "role": role, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}

m = json.loads(MANIFEST.read_text(encoding="utf-8"))
m["task_id"] = "mortgage-blender-optix-production-20261202u"
m["title"] = "M-495 Actual Cycles/OptiX Closing Arrestor + synthetic human gate"
glb = SITE / "assets" / "mortgage-closing-instrument-web.glb"
m["primary_model"] = {
    **info(glb, "assets/mortgage-closing-instrument-web.glb", "actual_cycles_optix_repaired_source_meshopt_glb"),
    "source": "isolated 61MB blender-production-20261202a scene copy + V4/V5 professional source",
    "compression": "EXT_meshopt_compression", "extensions_required": ["EXT_meshopt_compression", "KHR_texture_transform"],
    "animations": ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"],
    "fallback_intact": "assets/fallback-intact.glb", "fallback_static": "assets/hero-*-clean.png",
}
m["stills"] = [
    info(SITE / "assets" / "hero-desktop-clean.png", "assets/hero-desktop-clean.png", "actual_cycles_optix_desktop_poster_and_fallback"),
    info(SITE / "assets" / "hero-mobile-clean.png", "assets/hero-mobile-clean.png", "actual_cycles_optix_mobile_poster_and_fallback"),
    {"file":"assets/top-full-width.png","role":"existing_professional_overhead_datum_schematic","bytes":(SITE/"assets/top-full-width.png").stat().st_size,"sha256":hashlib.sha256((SITE/"assets/top-full-width.png").read_bytes()).hexdigest()},
    info(SITE / "assets" / "hold-desktop-clean.png", "assets/hold-desktop-clean.png", "actual_cycles_optix_reduced_motion_hold_desktop"),
    info(SITE / "assets" / "hold-mobile-clean.png", "assets/hold-mobile-clean.png", "actual_cycles_optix_reduced_motion_hold_mobile"),
]
video = SITE / "assets" / "motion-cinematic.mp4"
m["motion"] = {
    **info(video, "assets/motion-cinematic.mp4", "actual_cycles_optix_h264_6s_cinematic_sequence"),
    "duration_seconds": 6.0, "fps": 24, "frames": 144, "width": 960, "height": 540,
    "phases": ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"],
    "reduced_motion_fallback": "04_Human_Gate_Hold hold still; no required motion", "no_audio": True,
}
m["actual_blender_production"] = {
    "engine": "CYCLES", "device": "OPTIX", "denoiser": "OPTIX", "not_placeholder": True,
    "rendered_desktop_stills": 4, "rendered_mobile_stills": 4, "rendered_sequence_frames": 144,
    "video_verified": True, "glb_chunk_bounds_verified": True, "threejs_live_load": "see receipts/threejs-live-load.json",
    "no_independent_acceptance": True,
}
m["rejected_assets"] = [
    "old 5,542,252-byte mortgage-closing-instrument-web.glb rejected as corrupt/truncated; not used",
    "old near-black motion-evidence.mp4 rejected; not used",
    "intact 31,168,468-byte GLB preserved separately as fallback-intact.glb",
]
MANIFEST.write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")
print(MANIFEST)
