from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json

ROOT = Path(__file__).resolve().parent
OUT = ROOT
EXCLUDE_NAMES = {"blender-production-result.json", "artifact-manifest.json", "artifact-hashes.json", "__pycache__"}

def sha(path: Path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def read(name, default=None):
    path = OUT / name
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default

technical = read("technical-checks.json", {})
execution = read("execution-receipt.json", {})
render = read("render-settings.json", {})
motion = read("motion/motion-metrics.json", {})
video = read("motion/video-metadata.json", {})
glb = OUT / "mortgage-closing-instrument-web.glb"
blend = OUT / "mortgage-closing-instrument-production.blend"
renders = sorted((OUT / "_renders").glob("*.png"))
frames = sorted((OUT / "motion/frames").glob("frame_*.png"))

files = []
for path in sorted(OUT.rglob("*")):
    if not path.is_file() or any(part in EXCLUDE_NAMES for part in path.parts) or "__pycache__" in path.parts:
        continue
    files.append({"path": path.relative_to(OUT).as_posix(), "bytes": path.stat().st_size, "sha256": sha(path)})

hashes = {item["path"]: item["sha256"] for item in files}
artifact_manifest = {"task_id": "mortgage-blender-production-20261202a", "root": str(OUT), "file_count": len(files), "total_bytes": sum(item["bytes"] for item in files), "files": files, "sha256": hashes, "self_excluded": True}
(OUT / "artifact-manifest.json").write_text(json.dumps(artifact_manifest, indent=2) + "\n", encoding="utf-8")
(OUT / "artifact-hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf-8")

actual_paths = {
    "blend": str(blend), "glb": str(glb), "preview": str(OUT / "preview.html"), "source": str(OUT / "build_production.py"),
    "production_result": str(OUT / "blender-production-result.json"), "execution_receipt": str(OUT / "execution-receipt.json"),
    "render_settings": str(OUT / "render-settings.json"), "technical_checks": str(OUT / "technical-checks.json"),
    "threejs_camera": str(OUT / "threejs-camera.json"), "node_roles": str(OUT / "node-roles.json"),
    "motion_evidence": str(OUT / "motion/motion-evidence.mp4"), "motion_metrics": str(OUT / "motion/motion-metrics.json"),
    "motion_frames": str(OUT / "motion/frames"), "video_metadata": str(OUT / "motion/video-metadata.json"),
    "renders": [str(p) for p in renders], "provenance_json": str(OUT / "PROVENANCE.json"), "provenance_md": str(OUT / "PROVENANCE.md"),
    "artifact_manifest": str(OUT / "artifact-manifest.json"), "artifact_hashes": str(OUT / "artifact-hashes.json"), "readme": str(OUT / "README.md"),
}
result = {
    "task_id": "mortgage-blender-production-20261202a", "status": "completed_not_accepted", "accepted": False, "production_ready": False,
    "deadline_utc": "2026-12-02T16:39:11Z", "finished_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "output_dir": str(OUT), "actual_paths": actual_paths,
    "execution_receipts": {"real_blender_execution": execution.get("real_blender_execution") is True, "blender_version": execution.get("blender_version"), "gpu": execution.get("gpu"), "execution_receipt_path": str(OUT / "execution-receipt.json"), "render_settings_path": str(OUT / "render-settings.json"), "nonblocking_warnings": ["Blender HIPEW initialization failed: Error opening HIP dynamic library", "Material.use_nodes deprecation"], "no_cpu_fallback": True, "no_permission_bypass": True},
    "render_settings": render,
    "technical_checks": technical,
    "asset_measurements": {"glb_bytes": glb.stat().st_size, "old_round1_glb_bytes": 31168468, "size_reduction_vs_old_round1_percent": round((1 - glb.stat().st_size / 31168468) * 100, 2), "blend_bytes": blend.stat().st_size, "render_count": len(renders), "motion_frame_count": len(frames), "motion": motion, "video": video, "actual_world_bounds_gltf": technical.get("gltf_actual_world_bounds"), "named_animation_clips": technical.get("animations"), "named_roles": technical.get("named_roles"), "named_roles_present": technical.get("named_roles_present"), "extensionsRequired": technical.get("extensionsRequired"), "extensionsUsed": technical.get("extensionsUsed"), "stone_platform_removed": technical.get("stone_platform_removed")},
    "threejs_calibration": {"path": str(OUT / "threejs-camera.json"), "coordinate_system": "glTF/Three.js Y-up", "measured_bounds": technical.get("gltf_actual_world_bounds"), "not_copied_blender_coordinates": True},
    "factual_synthetic_m495": {"loan_id": "M-495", "synthetic": True, "box_a_minor": 49500, "excess_minor": 12000, "held_cure_minor": 61500, "formula": "495 + 120 = 615", "separate_finance_charge_understatement_minor": 49500, "apr_original_pct": "7.1163", "apr_computed_pct": "7.1288", "status": "PENDING_REVIEW", "human_auth": "independent APPROVE/REJECT", "release_allowed": False, "funding_available": False, "no_payment_or_disclosure_delivery": True, "no_production_funding": True},
    "blockers": ["Independent image-capable visual inspection/Jury not performed; model cannot inspect images.", "No production/factual/legal approval or real backend/human authorization.", "No independent visual quality score claimed.", "EXT_meshopt_compression consumer must provide decoder; no universal no-decoder claim.", "No browser-level camera test in this assignment; no UI changes."],
    "visual_judgment": {"claimed": False, "independent_jury": False, "score": None, "measured_render_evidence": True, "preview_for_independent_inspection": str(OUT / "preview.html")},
    "provenance": {"original_sources_untouched": True, "only_new_output_written": True, "no_downloads_installs_paid_permission_git_deploy_delegation": True, "path": str(OUT / "PROVENANCE.md")},
}
(OUT / "blender-production-result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"result": str(OUT / "blender-production-result.json"), "files": len(files), "glb_bytes": glb.stat().st_size, "render_count": len(renders), "motion_frame_count": len(frames), "animations": technical.get("animations"), "gpu": execution.get("gpu", {}).get("devices"), "status": result["status"]}, indent=2))
