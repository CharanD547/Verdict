"""Tile R11 delivery captures into labelled contact sheets for visual review."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
files = [Path(p) for p in sys.argv[2:]]
cols = 2 if len(files) <= 4 else 3
thumb_w = 620 if cols == 2 else 420
pad = 14
label_h = 24
font = ImageFont.load_default(size=14)
cells = []
for path in files:
    im = Image.open(path).convert("RGB")
    h = round(im.height * thumb_w / im.width)
    im = im.resize((thumb_w, h), Image.LANCZOS)
    cell = Image.new("RGB", (thumb_w, h + label_h), "#e8e5df")
    cell.paste(im, (0, label_h))
    ImageDraw.Draw(cell).text((6, 5), path.stem, fill="#222", font=font)
    cells.append(cell)
rows = (len(cells) + cols - 1) // cols
cell_h = max(c.height for c in cells)
sheet = Image.new("RGB", (cols * (thumb_w + pad) + pad, rows * (cell_h + pad) + pad), "#cfcbc3")
for i, cell in enumerate(cells):
    x = pad + (i % cols) * (thumb_w + pad)
    y = pad + (i // cols) * (cell_h + pad)
    sheet.paste(cell, (x, y))
sheet.save(out, quality=88)
print(out, sheet.size)
