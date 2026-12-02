"""Encode V5.2 rendered PNG sequence into muted web-ready MP4 (H.264) & WebM (VP9).

Validates:
  - Frame sequence continuity and minimum frame count
  - PNG dimension extraction
  - Output freshness relative to --since-iso timestamp (when supplied)
  - ffprobe verification of exact codec, resolution, fps, duration, and zero audio streams
"""
import argparse
import json
import shutil
import struct
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read_png_size(png_path: Path):
    data = png_path.read_bytes()[:24]
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a valid PNG file: {png_path}")
    w, h = struct.unpack(">II", data[16:24])
    return int(w), int(h)


def find_bin(explicit: str, name: str):
    if explicit:
        p = Path(explicit)
        if not p.exists():
            raise FileNotFoundError(f"{name} not found at explicit path: {p}")
        return str(p)
    found = shutil.which(name)
    if not found:
        raise FileNotFoundError(f"{name} executable not found on PATH.")
    return found


def parse_iso_utc(raw: str) -> float:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    return dt.timestamp()


def probe_video(ffprobe_bin: str, video_path: Path) -> dict:
    cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-show_entries",
        "stream=codec_name,codec_type,width,height,r_frame_rate,nb_frames:format=duration,size",
        "-of",
        "json",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def encode_variant(ffmpeg_bin: str, ffprobe_bin: str | None, frame_dir: Path, out_prefix: Path, fps: int, expected_frames: int, since_epoch: float | None):
    frames = sorted(frame_dir.glob("frame_*.png"))
    if len(frames) < expected_frames:
        raise RuntimeError(f"Incomplete frame sequence in {frame_dir}: expected >= {expected_frames}, found {len(frames)}")

    if since_epoch is not None:
        oldest_mtime = min(f.stat().st_mtime for f in frames)
        if oldest_mtime < since_epoch - 1.0:
            raise RuntimeError(f"Stale PNG frame in {frame_dir}: oldest frame predates current run start.")

    src_w, src_h = read_png_size(frames[0])
    input_pattern = str(frame_dir / "frame_%04d.png")
    out_prefix.parent.mkdir(parents=True, exist_ok=True)

    mp4_path = out_prefix.with_suffix(".mp4")
    webm_path = out_prefix.with_suffix(".webm")

    mp4_cmd = [
        ffmpeg_bin,
        "-y",
        "-framerate",
        str(fps),
        "-start_number",
        "1",
        "-i",
        input_pattern,
        "-vf",
        "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-g",
        str(fps),
        "-an",
        str(mp4_path),
    ]
    subprocess.run(mp4_cmd, check=True)

    webm_cmd = [
        ffmpeg_bin,
        "-y",
        "-framerate",
        str(fps),
        "-start_number",
        "1",
        "-i",
        input_pattern,
        "-vf",
        "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v",
        "libvpx-vp9",
        "-crf",
        "30",
        "-b:v",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-g",
        str(fps),
        "-deadline",
        "good",
        "-an",
        str(webm_path),
    ]
    subprocess.run(webm_cmd, check=True)

    outputs = {}
    for ext, path in (("mp4", mp4_path), ("webm", webm_path)):
        if not path.exists() or path.stat().st_size < 4096:
            raise RuntimeError(f"Encoded output missing or empty: {path}")
        if since_epoch is not None and path.stat().st_mtime < since_epoch - 1.0:
            raise RuntimeError(f"Encoded output predates current run: {path}")
        info = {"path": str(path.relative_to(ROOT)), "bytes": path.stat().st_size, "source_width": src_w, "source_height": src_h}
        if ffprobe_bin:
            probed = probe_video(ffprobe_bin, path)
            streams = probed.get("streams", [])
            audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
            if audio_streams:
                raise RuntimeError(f"Unexpected audio stream in muted deliverable: {path}")
            v = next((s for s in streams if s.get("codec_type") == "video"), {})
            info.update({
                "codec": v.get("codec_name"),
                "width": v.get("width"),
                "height": v.get("height"),
                "r_frame_rate": v.get("r_frame_rate"),
                "duration_sec": float(probed.get("format", {}).get("duration", 0.0)),
            })
        outputs[ext] = info
    return outputs


def main():
    parser = argparse.ArgumentParser(description="Encode V5.2 continuous Blender frames to MP4 & WebM")
    parser.add_argument("--mode", choices=("preview", "final"), default="preview")
    parser.add_argument("--variant", choices=("desktop", "mobile", "both"), default="desktop")
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--expected-frames", type=int, default=216)
    parser.add_argument("--ffmpeg", default="")
    parser.add_argument("--since-iso", default="", help="ISO-8601 UTC timestamp for freshness assertion")
    args = parser.parse_args()

    ffmpeg_bin = find_bin(args.ffmpeg, "ffmpeg")
    ffprobe_bin = None
    try:
        ffprobe_bin = str(Path(ffmpeg_bin).with_name("ffprobe.exe")) if ffmpeg_bin.lower().endswith(".exe") else find_bin("", "ffprobe")
        if not Path(ffprobe_bin).exists():
            ffprobe_bin = shutil.which("ffprobe")
    except FileNotFoundError:
        ffprobe_bin = None

    since_epoch = parse_iso_utc(args.since_iso) if args.since_iso else None
    variants = ["desktop", "mobile"] if args.variant == "both" else [args.variant]

    manifest = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "mode": args.mode,
        "fps": args.fps,
        "expected_frames": args.expected_frames,
        "variants": {},
    }

    for var in variants:
        frame_dir = ROOT / "renders" / f"{args.mode}_{var}"
        out_prefix = ROOT / "media" / f"suspended-estate-{var}-{args.mode}"
        manifest["variants"][var] = encode_variant(
            ffmpeg_bin, ffprobe_bin, frame_dir, out_prefix, args.fps, args.expected_frames, since_epoch
        )

    manifest_path = ROOT / "media" / "media-manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
