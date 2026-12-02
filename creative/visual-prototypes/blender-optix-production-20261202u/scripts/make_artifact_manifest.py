#!/usr/bin/env python3
"""Measured local artifact hashes; writes only receipts/artifact-hashes.json."""
from __future__ import annotations
import hashlib,json
from pathlib import Path
O=Path(__file__).resolve().parent.parent
OUT=O/"receipts"/"artifact-hashes.json"
EXCLUDE={"_cache","_temp","_blender-config","_blender-scripts","_blender-extensions","__pycache__"}
EXTENSIONS={".png",".mp4",".glb",".blend",".json",".md",".js",".mjs",".html",".css",".py",".cmd",".ps1"}
artifacts=[];rendered=[];source=[];scripts=[]
for p in sorted(O.rglob("*")):
    if not p.is_file() or p==OUT or any(part in EXCLUDE for part in p.parts):continue
    if p.suffix.lower() not in EXTENSIONS:continue
    rel=p.relative_to(O).as_posix();data=p.read_bytes();row={"path":rel,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()};artifacts.append(row)
    if rel.startswith("renders/") or rel.startswith("motion/") or rel.startswith("assets/") or rel.startswith("site/assets/"):rendered.append(row)
    if rel.startswith("source/"):source.append(row)
    if rel.startswith("scripts/"):scripts.append(row)
report={"schema":"mortgage-artifact-hashes-v1","task":"mortgage-blender-optix-production-20261202u","hash_algorithm":"SHA-256","artifact_count":len(artifacts),"artifacts":artifacts,"rendered_outputs":rendered,"source_artifacts":source,"scripts":scripts,"not_self_referential":True}
OUT.parent.mkdir(exist_ok=True);OUT.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8");print(json.dumps({"status":"PASS","artifact_count":len(artifacts),"rendered_outputs":len(rendered),"receipt":str(OUT)},indent=2))
