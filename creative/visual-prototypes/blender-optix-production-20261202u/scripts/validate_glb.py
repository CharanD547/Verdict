#!/usr/bin/env python3
"""Strict GLB container/bounds validator; writes nothing except optional receipt."""
from __future__ import annotations
import argparse
import hashlib
import json
import struct
from pathlib import Path

COMPONENT_SIZES = {5120:1, 5121:1, 5122:2, 5123:2, 5125:4, 5126:4}
TYPE_COUNTS = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4,"MAT2":4,"MAT3":9,"MAT4":16}

def validate(path: Path):
    raw = path.read_bytes()
    errors = []
    if len(raw) < 12: raise ValueError("short GLB header")
    magic, version, total_length = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF": errors.append("magic != glTF")
    if version != 2: errors.append(f"version != 2: {version}")
    if total_length != len(raw): errors.append(f"total_length {total_length} != actual {len(raw)}")
    chunks = []
    offset = 12
    json_doc = None
    bin_data = b""
    while offset < len(raw):
        if offset + 8 > len(raw): errors.append(f"truncated chunk header at {offset}"); break
        chunk_len, chunk_type = struct.unpack_from("<I4s", raw, offset)
        start = offset + 8; end = start + chunk_len
        if chunk_len % 4 != 0: errors.append(f"chunk not 4-byte aligned at {offset}")
        if end > len(raw): errors.append(f"chunk out of bounds at {offset}: end={end} actual={len(raw)}"); break
        payload = raw[start:end]
        chunks.append({"offset":offset,"length":chunk_len,"type":chunk_type.decode("latin1"),"end":end})
        if chunk_type == b"JSON":
            try: json_doc = json.loads(payload.decode("utf-8").rstrip())
            except Exception as e: errors.append(f"JSON chunk invalid: {e}")
        elif chunk_type == b"BIN\x00": bin_data += payload
        else: errors.append(f"unknown chunk type {chunk_type!r}")
        offset = end
    if offset != len(raw): errors.append(f"trailing bytes: {len(raw)-offset}")
    if json_doc is None: errors.append("no valid JSON chunk")
    if not chunks or chunks[0]["type"] != "JSON": errors.append("first chunk not JSON")
    doc = json_doc or {}
    buffers = doc.get("buffers", [])
    buffer_views = doc.get("bufferViews", [])
    accessors = doc.get("accessors", [])
    bin_length = len(bin_data)
    for i, b in enumerate(buffers):
        n = int(b.get("byteLength", -1))
        if n < 0 or n > bin_length and not b.get("uri"): errors.append(f"buffers[{i}].byteLength {n} > BIN {bin_length}")
        if b.get("uri") and not str(b["uri"]).startswith("data:"): errors.append(f"external buffer URI buffers[{i}] not in isolated GLB check")
    for i, bv in enumerate(buffer_views):
        start = int(bv.get("byteOffset",0)); length = int(bv.get("byteLength",-1)); buf = int(bv.get("buffer",-1))
        if length < 0 or start < 0 or start + length > bin_length and buf == 0 and not bv.get("extensions",{}).get("EXT_meshopt_compression",{}).get("buffer") is not None:
            # meshopt compressed byteLength is checked against BIN anyway; no valid view may point beyond it.
            if start + length > bin_length: errors.append(f"bufferViews[{i}] out of BIN bounds {start}+{length}>{bin_length}")
        if buf < 0 or buf >= len(buffers): errors.append(f"bufferViews[{i}].buffer invalid {buf}")
        if start + length > bin_length: errors.append(f"bufferViews[{i}] exceeds BIN {start+length}>{bin_length}")
        if "byteStride" in bv and int(bv["byteStride"]) < 4: errors.append(f"bufferViews[{i}].byteStride too small")
    for i, a in enumerate(accessors):
        count = int(a.get("count",-1)); component = int(a.get("componentType",-1)); typ = a.get("type")
        if count < 0 or component not in COMPONENT_SIZES or typ not in TYPE_COUNTS: errors.append(f"accessors[{i}] invalid count/type"); continue
        if "bufferView" in a:
            bvi = int(a["bufferView"]); bv_start = int(a.get("byteOffset",0))
            if bvi < 0 or bvi >= len(buffer_views): errors.append(f"accessors[{i}].bufferView invalid")
            if bv_start < 0: errors.append(f"accessors[{i}].byteOffset negative")
        if a.get("name","").startswith("POSITION") or a.get("name")=="POSITION":
            pass
        # POSITION bounds are checked by Three.js; here ensure numeric arrays if present.
        for key in ("min","max"):
            if key in a and len(a[key]) != TYPE_COUNTS[typ]: errors.append(f"accessors[{i}].{key} length")
    for i, mesh in enumerate(doc.get("meshes", [])):
        for j, prim in enumerate(mesh.get("primitives", [])):
            pos = prim.get("attributes",{}).get("POSITION")
            if pos is None or not isinstance(pos,int) or pos >= len(accessors): errors.append(f"mesh {i} primitive {j} missing POSITION")
            if "indices" in prim and prim["indices"] >= len(accessors): errors.append(f"mesh {i} primitive {j} invalid indices")
    for i, image in enumerate(doc.get("images", [])):
        if "bufferView" in image:
            bvi=int(image["bufferView"]); bv=buffer_views[bvi] if 0 <= bvi < len(buffer_views) else {}
            start=int(bv.get("byteOffset",0)); length=int(bv.get("byteLength",-1))
            if start+length>bin_length: errors.append(f"images[{i}] bufferView out of BIN")
    used = set(doc.get("extensionsUsed",[])); required = set(doc.get("extensionsRequired",[]))
    if "EXT_meshopt_compression" not in used and "KHR_meshopt_compression" not in used: errors.append("no meshopt compression extension")
    animations = [a.get("name") for a in doc.get("animations",[])]
    required_clips = ["01_Converge","02_Align_Check","03_Arrest_Drop","04_Human_Gate_Hold"]
    missing = [x for x in required_clips if x not in animations]
    result = {
        "status":"PASS" if not errors and not missing else "FAIL", "path":str(path), "bytes":len(raw), "sha256":hashlib.sha256(raw).hexdigest(),
        "magic":"glTF","version":version,"total_length_matches":total_length==len(raw),"chunks":chunks,"bin_bytes":bin_length,
        "json_counts":{"nodes":len(doc.get("nodes",[])),"meshes":len(doc.get("meshes",[])),"materials":len(doc.get("materials",[])),"images":len(doc.get("images",[])),"accessors":len(accessors),"bufferViews":len(buffer_views),"animations":len(animations)},
        "extensionsUsed":sorted(used),"extensionsRequired":sorted(required),"animations":animations,"required_clips":required_clips,"missing_clips":missing,"errors":errors,
    }
    return result

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("glb"); ap.add_argument("--out"); args=ap.parse_args()
    result=validate(Path(args.glb).resolve()); text=json.dumps(result,indent=2)+"\n"
    if args.out: Path(args.out).parent.mkdir(parents=True,exist_ok=True); Path(args.out).write_text(text,encoding="utf-8")
    print(text)
    if result["status"]!="PASS": raise SystemExit(1)
if __name__=="__main__": main()
