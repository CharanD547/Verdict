#!/usr/bin/env python3
"""Inspect actual rendered pixels using existing FFmpeg rawvideo output; no Pillow/numpy/install."""
from __future__ import annotations
import argparse
import json
import math
import shutil
import subprocess
from pathlib import Path

FFPROBE_NAME = "ffprobe.exe" if __import__("os").name == "nt" else "ffprobe"
FFMPEG_NAME = "ffmpeg.exe" if __import__("os").name == "nt" else "ffmpeg"

def find_tool(name, explicit=None):
    if explicit and Path(explicit).is_file():
        return str(Path(explicit).resolve())
    found = shutil.which(name)
    if not found:
        # Windows WinGet path is not assumed; caller can supply exact existing binary.
        raise SystemExit(f"missing existing tool: {name}; pass explicit path")
    return found

def probe(ffprobe, path):
    cmd = [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,pix_fmt,nb_frames,r_frame_rate,duration", "-of", "json", str(path)]
    return json.loads(subprocess.check_output(cmd, text=True))

def raw_rgb(ffmpeg, path):
    return subprocess.check_output([ffmpeg, "-v", "error", "-i", str(path), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stderr=subprocess.DEVNULL)

def stats_for(data, width, height, pixels_per_channel=1):
    if len(data) < width * height * 3:
        raise ValueError(f"short raw buffer {len(data)} < {width*height*3}")
    n = width * height
    channels = [data[0::3], data[1::3], data[2::3]]
    means = [sum(c) / n for c in channels]
    luma_values = []
    mins = [255, 255, 255]; maxs = [0, 0, 0]
    for i in range(0, n * 3, 3):
        r, g, b = data[i], data[i+1], data[i+2]
        luma_values.append(0.2126*r + 0.7152*g + 0.0722*b)
        mins[0] = min(mins[0], r); mins[1] = min(mins[1], g); mins[2] = min(mins[2], b)
        maxs[0] = max(maxs[0], r); maxs[1] = max(maxs[1], g); maxs[2] = max(maxs[2], b)
    mean_luma = sum(luma_values) / n
    variance = sum((x - mean_luma) ** 2 for x in luma_values) / n
    # Sample all RGB triplets; this is a real pixel set, not a synthetic/placeholder check.
    triplets = set(zip(channels[0], channels[1], channels[2]))
    black_pixels = sum(1 for i in range(0, n*3, 3) if data[i] == data[i+1] == data[i+2] == 0)
    white_pixels = sum(1 for i in range(0, n*3, 3) if data[i] == data[i+1] == data[i+2] == 255)
    near_black = sum(1 for x in luma_values if x < 2.0)
    return {
        "pixels": n, "raw_bytes": len(data), "channel_mean": means,
        "channel_min": mins, "channel_max": maxs, "luma_mean": mean_luma,
        "luma_stddev": math.sqrt(variance), "luma_min": min(luma_values), "luma_max": max(luma_values),
        "black_pixel_ratio": black_pixels / n, "white_pixel_ratio": white_pixels / n,
        "near_black_ratio": near_black / n, "unique_rgb_triplets": len(triplets),
        "unique_byte_values": len(set(data)), "not_pitch_black": mean_luma > 2.0 and len(triplets) > 8,
        "not_solid": len(triplets) > 8 and variance > 0.01,
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--ffmpeg")
    ap.add_argument("--ffprobe")
    ap.add_argument("--out")
    args = ap.parse_args()
    path = Path(args.image).resolve()
    ffmpeg = find_tool(FFMPEG_NAME, args.ffmpeg)
    ffprobe = find_tool(FFPROBE_NAME, args.ffprobe)
    info = probe(ffprobe, path)
    stream = (info.get("streams") or [{}])[0]
    width, height = int(stream["width"]), int(stream["height"])
    data = raw_rgb(ffmpeg, path)
    result = {"path": str(path), "probe": stream, "stats": stats_for(data, width, height)}
    text = json.dumps(result, indent=2)
    if args.out:
        out = Path(args.out); out.parent.mkdir(parents=True, exist_ok=True); out.write_text(text + "\n", encoding="utf-8")
    print(text)

if __name__ == "__main__":
    main()
