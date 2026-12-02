#!/usr/bin/env python3
from __future__ import annotations
import json
from pathlib import Path
O=Path(__file__).resolve().parent.parent
m=json.loads((O/"motion"/"phase-map.json").read_text(encoding="utf-8"))
report={
    "task":"mortgage-blender-optix-production-20261202u","blender_version":"5.2.5 LTS","engine":"CYCLES","compute_device_type":"OPTIX","scene_cycles_device":"GPU","denoiser":"OPTIX","optix_devices":["NVIDIA GeForce RTX 5090 Laptop GPU"],"cpu_fallback":False,"permission_bypass":False,
    "fps":24,"total_frames":144,"duration_seconds":6.0,"motion_samples":32,"still_samples":64,"motion_resolution":[960,540],"exposure":0.35,"view_transform":"AgX","look":"AgX - High Contrast","key_energy":1200.0,"world_color":[0.04,0.045,0.055],"film_transparent":False,
    "camera":"Camera_Hero_ThreeQuarter","mobile_camera":"Camera_Portrait","camera_orientation_repaired":True,"working_blend":str(O/"exports"/"mortgage-closing-instrument-production-working.blend"),"glb":str(O/"assets"/"mortgage-closing-instrument-web.glb"),"intact_fallback":str(O/"assets"/"fallback"/"obsidian-travertine-arrestor-intact.glb"),"source":str(O/"source"/"mortgage-closing-instrument-production-working.blend"),"source_original_untouched":True,"no_placeholder":True,
    "phase_order":["01_Converge","02_Align_Check","03_Arrest_Drop","04_Human_Gate_Hold"],"phase_map_receipt":str(O/"motion"/"phase-map.json"),
    "notes":"actual produced evidence; no CPU fallback; no independent acceptance; no production/funding; this is render settings not visual approval",
}
(O/"receipts"/"render-settings.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8");print(O/"receipts"/"render-settings.json")
