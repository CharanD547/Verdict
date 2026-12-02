"""Generate a labeled PNG contact sheet from a directory of rendered frames.

Recommended invocation:
  uv run --with pillow python contact_sheet.py --input-dir frames/ --out contact-sheet.png
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

TOOLKIT_DIR = Path(__file__).resolve().parent
if str(TOOLKIT_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLKIT_DIR))

import qa_frames  # noqa: E402

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError as exc:
    print(
        "ERROR: Pillow is required for contact_sheet.py. Run via `uv run --with pillow python contact_sheet.py ...`.",
        file=sys.stderr,
    )
    raise SystemExit(1) from exc


def sample_indices(total: int, max_frames: int) -> list[int]:
    if total <= max_frames or max_frames <= 0:
        return list(range(total))
    if max_frames == 1:
        return [0]
    return [round(i * (total - 1) / (max_frames - 1)) for i in range(max_frames)]


def build_contact_sheet(
    input_dir: Path,
    out_path: Path,
    *,
    glob_pattern: str = "*.png",
    cols: int = 6,
    max_frames: int = 24,
    thumb_width: int = 320,
    title: str = "",
    annotate_lum: bool = True,
) -> Path:
    files = sorted(input_dir.glob(glob_pattern))
    if not files:
        raise FileNotFoundError(f"No PNGs matching {glob_pattern!r} in {input_dir}")

    idxs = sample_indices(len(files), max_frames)
    selected = [files[i] for i in idxs]

    with Image.open(selected[0]) as first:
        src_w, src_h = first.size
    thumb_h = max(32, round(thumb_width * src_h / src_w))
    cols = max(1, min(cols, len(selected)))
    rows = math.ceil(len(selected) / cols)

    pad = 12
    label_h = 26
    header_h = 42
    cell_w = thumb_width
    cell_h = thumb_h + label_h

    sheet_w = pad + cols * (cell_w + pad)
    sheet_h = header_h + pad + rows * (cell_h + pad)

    canvas = Image.new("RGB", (sheet_w, sheet_h), (14, 17, 23))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()

    header = title or f"{input_dir.name} | showing {len(selected)}/{len(files)} frames | src {src_w}x{src_h}"
    draw.text((pad, 13), header, fill=(235, 228, 214), font=font)

    for pos, img_path in enumerate(selected):
        r = pos // cols
        c = pos % cols
        x0 = pad + c * (cell_w + pad)
        y0 = header_h + pad + r * (cell_h + pad)

        with Image.open(img_path) as im:
            im_rgb = im.convert("RGB")
            thumb = im_rgb.resize((thumb_width, thumb_h), Image.Resampling.LANCZOS)

        canvas.paste(thumb, (x0, y0))
        draw.rectangle([x0 - 1, y0 - 1, x0 + cell_w, y0 + thumb_h], outline=(58, 66, 80), width=1)

        label = img_path.stem
        if annotate_lum:
            metrics = qa_frames.measure_image(img_path)
            label = f"{img_path.stem} | lum {metrics['mean_luminance']:.1f}"
        draw.rectangle([x0, y0 + thumb_h, x0 + cell_w, y0 + cell_h], fill=(22, 26, 35))
        draw.text((x0 + 6, y0 + thumb_h + 7), label[:44], fill=(208, 214, 224), font=font)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG", optimize=True)
    return out_path


def main() -> int:
    p = argparse.ArgumentParser(description="Build a labeled contact sheet from rendered frames")
    p.add_argument("--input-dir", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--glob", default="*.png")
    p.add_argument("--cols", type=int, default=6)
    p.add_argument("--max-frames", type=int, default=24, help="0 = include all frames")
    p.add_argument("--thumb-width", type=int, default=320)
    p.add_argument("--title", default="")
    p.add_argument("--no-lum", action="store_true")
    args = p.parse_args()

    out = build_contact_sheet(
        Path(args.input_dir),
        Path(args.out),
        glob_pattern=args.glob,
        cols=args.cols,
        max_frames=args.max_frames,
        thumb_width=args.thumb_width,
        title=args.title,
        annotate_lum=not args.no_lum,
    )
    print(f"CONTACT_SHEET_WRITTEN: {out}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
