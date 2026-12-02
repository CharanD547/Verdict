"""Frame QA validator for headless Blender PNG sequences and stills.

Uses Pillow when available (e.g. `uv run --with pillow python qa_frames.py ...`) and falls
back to a pure-stdlib PNG decoder so it runs cleanly under stock Python as well.

Flags:
  - Missing frames in expected sequence range (start..end)
  - Empty / corrupt PNG files
  - Frame-size mismatches (against explicit WxH or majority/first frame dimensions)
  - Black / blank frames (low mean luminance or near-zero luminance variance)
  - Overexposed / clipped frames (excessive mean luminance or high clipped pixel fraction)
"""
from __future__ import annotations

import argparse
import json
import math
import re
import struct
import sys
import zlib
from collections import Counter
from pathlib import Path
from typing import Any

try:
    from PIL import Image  # type: ignore

    HAS_PILLOW = True
except ImportError:
    Image = None  # type: ignore
    HAS_PILLOW = False


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _decode_png_stdlib(path: Path) -> tuple[int, int, list[int], list[int], list[int]]:
    """Decode non-interlaced 8/16-bit RGB/RGBA/Grayscale PNG using Python stdlib only."""
    data = path.read_bytes()
    if len(data) < 33 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Invalid PNG signature: {path}")

    pos = 8
    width = height = bit_depth = color_type = interlace = 0
    idat_chunks: list[bytes] = []
    saw_ihdr = False
    saw_iend = False

    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk_start = pos + 8
        chunk_end = chunk_start + length
        if chunk_end + 4 > len(data):
            raise ValueError(f"Truncated PNG chunk {ctype!r} in {path}")
        payload = data[chunk_start:chunk_end]
        pos = chunk_end + 4

        if ctype == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", payload)
            if comp != 0 or filt != 0 or interlace != 0:
                raise ValueError(f"Unsupported PNG compression/filter/interlace in {path}")
            if bit_depth not in (8, 16):
                raise ValueError(f"Unsupported PNG bit depth {bit_depth} in {path}")
            saw_ihdr = True
        elif ctype == b"IDAT":
            idat_chunks.append(payload)
        elif ctype == b"IEND":
            saw_iend = True
            break

    if not saw_ihdr or not saw_iend or not idat_chunks:
        raise ValueError(f"Missing IHDR/IDAT/IEND in {path}")

    channels_map = {0: 1, 2: 3, 4: 2, 6: 4}
    if color_type not in channels_map:
        raise ValueError(f"Unsupported PNG color_type={color_type} in {path}")
    channels = channels_map[color_type]
    bps = 2 if bit_depth == 16 else 1
    bpp = channels * bps
    stride = width * bpp

    raw = zlib.decompress(b"".join(idat_chunks))
    expected_len = height * (1 + stride)
    if len(raw) < expected_len:
        raise ValueError(f"Decompressed PNG data too short ({len(raw)} < {expected_len}) in {path}")

    prev = bytearray(stride)
    rs: list[int] = []
    gs: list[int] = []
    bs: list[int] = []

    idx = 0
    for _y in range(height):
        ftype = raw[idx]
        idx += 1
        row = bytearray(raw[idx : idx + stride])
        idx += stride

        if ftype == 0:
            pass
        elif ftype == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + _paeth(left, up, up_left)) & 0xFF
        else:
            raise ValueError(f"Unsupported PNG filter {ftype} in {path}")

        prev = row
        step = bpp
        if bit_depth == 8:
            if channels >= 3:
                rs.extend(row[0::step])
                gs.extend(row[1::step])
                bs.extend(row[2::step])
            else:
                vals = row[0::step]
                rs.extend(vals)
                gs.extend(vals)
                bs.extend(vals)
        else:
            if channels >= 3:
                rs.extend(row[0::step])
                gs.extend(row[2::step])
                bs.extend(row[4::step])
            else:
                vals = row[0::step]
                rs.extend(vals)
                gs.extend(vals)
                bs.extend(vals)

    return width, height, rs, gs, bs


def measure_image(path: Path, *, clip_threshold: int = 253) -> dict[str, Any]:
    """Return dimensions, mean RGB, Rec.709 luminance mean/stddev, min/max, clipped fraction."""
    if not path.is_file() or path.stat().st_size == 0:
        raise ValueError(f"File missing or empty: {path}")

    if HAS_PILLOW:
        with Image.open(path) as im:
            im.load()
            w, h = im.size
            rgb = im.convert("RGB")
            pixels = rgb.get_flattened_data() if hasattr(rgb, "get_flattened_data") else rgb.getdata()
            n = w * h
            sum_r = sum_g = sum_b = 0.0
            sum_lum = sum_lum2 = 0.0
            min_ch = 255
            max_ch = 0
            clipped = 0
            for r, g, b in pixels:
                sum_r += r
                sum_g += g
                sum_b += b
                lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
                sum_lum += lum
                sum_lum2 += lum * lum
                lo = min(r, g, b)
                hi = max(r, g, b)
                if lo < min_ch:
                    min_ch = lo
                if hi > max_ch:
                    max_ch = hi
                if lum >= clip_threshold:
                    clipped += 1
        decoder = "pillow"
    else:
        w, h, rs, gs, bs = _decode_png_stdlib(path)
        n = w * h
        sum_r = float(sum(rs))
        sum_g = float(sum(gs))
        sum_b = float(sum(bs))
        sum_lum = sum_lum2 = 0.0
        min_ch = 255
        max_ch = 0
        clipped = 0
        for r, g, b in zip(rs, gs, bs):
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            sum_lum += lum
            sum_lum2 += lum * lum
            lo = r if r <= g and r <= b else (g if g <= b else b)
            hi = r if r >= g and r >= b else (g if g >= b else b)
            if lo < min_ch:
                min_ch = lo
            if hi > max_ch:
                max_ch = hi
            if lum >= clip_threshold:
                clipped += 1
        decoder = "stdlib-png"

    if n == 0:
        raise ValueError(f"Zero-pixel image: {path}")

    mean_r = sum_r / n
    mean_g = sum_g / n
    mean_b = sum_b / n
    mean_lum = sum_lum / n
    var_lum = max(0.0, (sum_lum2 / n) - (mean_lum * mean_lum))
    std_lum = math.sqrt(var_lum)
    return {
        "file": path.name,
        "path": str(path),
        "width": int(w),
        "height": int(h),
        "bytes": path.stat().st_size,
        "decoder": decoder,
        "mean_rgb": [round(mean_r, 3), round(mean_g, 3), round(mean_b, 3)],
        "mean_luminance": round(mean_lum, 4),
        "stddev_luminance": round(std_lum, 4),
        "min_channel": int(min_ch),
        "max_channel": int(max_ch),
        "clipped_fraction": round(clipped / n, 6),
    }


def _extract_frame_num(name: str) -> int | None:
    matches = re.findall(r"(\d+)", Path(name).stem)
    return int(matches[-1]) if matches else None


def run_qa(
    input_dir: Path,
    *,
    glob_pattern: str = "*.png",
    start_frame: int | None = None,
    end_frame: int | None = None,
    step: int = 1,
    frame_pattern: str = "frame_{:04d}.png",
    expected_width: int | None = None,
    expected_height: int | None = None,
    min_mean_lum: float = 5.0,
    min_stddev_lum: float = 2.0,
    max_mean_lum: float = 240.0,
    max_clipped_fraction: float = 0.25,
    clip_threshold: int = 253,
    require_same_size: bool = True,
) -> dict[str, Any]:
    if not input_dir.is_dir():
        raise FileNotFoundError(f"Input directory not found: {input_dir}")

    files = sorted(input_dir.glob(glob_pattern))
    missing_frames: list[dict[str, Any]] = []
    if start_frame is not None and end_frame is not None:
        for f in range(start_frame, end_frame + 1, step):
            expected_path = input_dir / frame_pattern.format(f)
            if not expected_path.is_file():
                missing_frames.append({"frame": f, "expected_file": expected_path.name})

    records: list[dict[str, Any]] = []
    size_counter: Counter[tuple[int, int]] = Counter()
    decode_errors: list[dict[str, Any]] = []

    for p in files:
        try:
            stat = measure_image(p, clip_threshold=clip_threshold)
            stat["frame_index"] = _extract_frame_num(p.name)
            records.append(stat)
            size_counter[(stat["width"], stat["height"])] += 1
        except Exception as exc:
            decode_errors.append({"file": p.name, "error": str(exc)})

    ref_size: tuple[int, int] | None = None
    if expected_width and expected_height:
        ref_size = (expected_width, expected_height)
    elif size_counter and require_same_size:
        ref_size = size_counter.most_common(1)[0][0]

    black_frames: list[dict[str, Any]] = []
    blank_frames: list[dict[str, Any]] = []
    clipped_frames: list[dict[str, Any]] = []
    size_mismatches: list[dict[str, Any]] = []

    for rec in records:
        reasons: list[str] = []
        if rec["mean_luminance"] < min_mean_lum and rec["max_channel"] <= 32:
            reasons.append("black")
            black_frames.append({"file": rec["file"], "mean_luminance": rec["mean_luminance"], "max_channel": rec["max_channel"]})
        elif rec["stddev_luminance"] < min_stddev_lum:
            reasons.append("blank_uniform")
            blank_frames.append({"file": rec["file"], "mean_luminance": rec["mean_luminance"], "stddev_luminance": rec["stddev_luminance"]})

        if rec["mean_luminance"] > max_mean_lum or rec["clipped_fraction"] > max_clipped_fraction:
            reasons.append("clipped")
            clipped_frames.append(
                {
                    "file": rec["file"],
                    "mean_luminance": rec["mean_luminance"],
                    "clipped_fraction": rec["clipped_fraction"],
                }
            )

        if ref_size is not None and (rec["width"], rec["height"]) != ref_size:
            reasons.append("size_mismatch")
            size_mismatches.append(
                {
                    "file": rec["file"],
                    "actual": [rec["width"], rec["height"]],
                    "expected": list(ref_size),
                }
            )

        rec["qa_flags"] = reasons
        rec["qa_passed"] = len(reasons) == 0

    no_files_found = len(files) == 0
    passed = (
        not no_files_found
        and not missing_frames
        and not decode_errors
        and not black_frames
        and not blank_frames
        and not clipped_frames
        and not size_mismatches
    )

    summary = {
        "input_dir": str(input_dir),
        "glob": glob_pattern,
        "decoder_backend": "pillow" if HAS_PILLOW else "stdlib-png",
        "files_checked": len(files),
        "expected_size": list(ref_size) if ref_size else None,
        "thresholds": {
            "min_mean_lum": min_mean_lum,
            "min_stddev_lum": min_stddev_lum,
            "max_mean_lum": max_mean_lum,
            "max_clipped_fraction": max_clipped_fraction,
            "clip_threshold": clip_threshold,
        },
        "counts": {
            "missing_frames": len(missing_frames),
            "decode_errors": len(decode_errors),
            "black_frames": len(black_frames),
            "blank_frames": len(blank_frames),
            "clipped_frames": len(clipped_frames),
            "size_mismatches": len(size_mismatches),
        },
        "luminance_stats": {
            "min_mean_luminance": min((r["mean_luminance"] for r in records), default=None),
            "max_mean_luminance": max((r["mean_luminance"] for r in records), default=None),
            "avg_mean_luminance": round(sum(r["mean_luminance"] for r in records) / len(records), 4) if records else None,
            "max_clipped_fraction": max((r["clipped_fraction"] for r in records), default=None),
        },
        "passed": passed,
        "issues": {
            "no_files_found": no_files_found,
            "missing_frames": missing_frames,
            "decode_errors": decode_errors,
            "black_frames": black_frames,
            "blank_frames": blank_frames,
            "clipped_frames": clipped_frames,
            "size_mismatches": size_mismatches,
        },
        "frames": records,
    }
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="QA rendered PNG frames for black/blank/clipped/size/missing defects")
    parser.add_argument("input_dir", help="Directory containing rendered PNGs")
    parser.add_argument("--glob", default="*.png", help="File glob inside input_dir (default: *.png)")
    parser.add_argument("--start-frame", type=int, default=None)
    parser.add_argument("--end-frame", type=int, default=None)
    parser.add_argument("--step", type=int, default=1)
    parser.add_argument("--frame-pattern", default="frame_{:04d}.png")
    parser.add_argument("--expected-width", type=int, default=None)
    parser.add_argument("--expected-height", type=int, default=None)
    parser.add_argument("--no-require-same-size", action="store_true")
    parser.add_argument("--min-mean-lum", type=float, default=5.0)
    parser.add_argument("--min-stddev-lum", type=float, default=2.0)
    parser.add_argument("--max-mean-lum", type=float, default=240.0)
    parser.add_argument("--max-clipped-fraction", type=float, default=0.25)
    parser.add_argument("--clip-threshold", type=int, default=253)
    parser.add_argument("--out", default=None, help="Optional path to write JSON QA report")
    args = parser.parse_args()

    report = run_qa(
        Path(args.input_dir),
        glob_pattern=args.glob,
        start_frame=args.start_frame,
        end_frame=args.end_frame,
        step=args.step,
        frame_pattern=args.frame_pattern,
        expected_width=args.expected_width,
        expected_height=args.expected_height,
        min_mean_lum=args.min_mean_lum,
        min_stddev_lum=args.min_stddev_lum,
        max_mean_lum=args.max_mean_lum,
        max_clipped_fraction=args.max_clipped_fraction,
        clip_threshold=args.clip_threshold,
        require_same_size=not args.no_require_same_size,
    )

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    c = report["counts"]
    ls = report["luminance_stats"]
    print(
        f"QA {'PASSED' if report['passed'] else 'FAILED'} | "
        f"files={report['files_checked']} backend={report['decoder_backend']} "
        f"lum=[{ls['min_mean_luminance']}..{ls['max_mean_luminance']}] "
        f"missing={c['missing_frames']} errors={c['decode_errors']} "
        f"black={c['black_frames']} blank={c['blank_frames']} "
        f"clipped={c['clipped_frames']} size_mismatch={c['size_mismatches']}"
    )
    if not report["passed"]:
        for key, items in report["issues"].items():
            if items:
                print(f"  ISSUE {key}: {items[:10]}")
        return 2
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
