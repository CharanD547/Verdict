#!/usr/bin/env python3
"""Verify every actual rendered final still + fallback; no image-input/acceptance claim."""
from __future__ import annotations
import hashlib,json,os,shutil,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import png_stats
ffmpeg=shutil.which("ffmpeg.exe" if os.name=="nt" else "ffmpeg");ffprobe=shutil.which("ffprobe.exe" if os.name=="nt" else "ffprobe")
if not ffmpeg or not ffprobe:raise SystemExit("existing FFmpeg/FFprobe not found")
files=sorted((ROOT/"renders"/"final").glob("*.png"))+sorted((ROOT/"assets"/"stills").glob("*.png"))
rows=[]
for p in files:
    info=png_stats.probe(ffprobe,p);s=(info.get("streams") or [{}])[0];w,h=int(s["width"]),int(s["height"]);stats=png_stats.stats_for(png_stats.raw_rgb(ffmpeg,p),w,h)
    if not stats["not_pitch_black"] or not stats["not_solid"]:raise SystemExit(f"invalid rendered pixels {p}")
    rows.append({"path":str(p.relative_to(ROOT)),"bytes":p.stat().st_size,"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"width":w,"height":h,"pixels":stats})
report={"status":"PASS","kind":"ACTUAL_RENDERED_STILL_PIXEL_VERIFICATION","count":len(rows),"files":rows,"not_image_input":True,"not_independent_acceptance":True}
out=ROOT/"receipts"/"stills-pixels.json";out.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8");print(json.dumps({"status":"PASS","count":len(rows),"receipt":str(out)},indent=2))
