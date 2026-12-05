"""Generate the physical print, leather and paper maps for Round 13.

Runs in the system Python (Pillow + numpy), not Blender. Everything is
synthetic specimen M-495 material; no operational data or remote imagery.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "tex"
PAGES = ROOT / "assets" / "pages"
TABS = ROOT / "assets" / "tabs"
HALL = ROOT / "assets" / "hall"
for p in (TEX, PAGES, TABS, HALL):
    p.mkdir(parents=True, exist_ok=True)

SERIF = "C:/Windows/Fonts/georgia.ttf"
SERIF_B = "C:/Windows/Fonts/georgiab.ttf"
SERIF_I = "C:/Windows/Fonts/georgiai.ttf"
MONO = "C:/Windows/Fonts/consola.ttf"
MONO_B = "C:/Windows/Fonts/consolab.ttf"
SANS = "C:/Windows/Fonts/segoeui.ttf"
SANS_B = "C:/Windows/Fonts/segoeuib.ttf"

INK = (26, 27, 29, 255)
MUTED = (77, 73, 66, 255)
BRASS = (137, 105, 52, 255)
CRIMSON = (145, 45, 42, 255)
PAPER = (240, 233, 218, 255)

_fonts: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    key = (path, size)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(path, size)
    return _fonts[key]


def fit(draw: ImageDraw.ImageDraw, text: str, path: str, size: int, max_w: int) -> ImageFont.FreeTypeFont:
    f = font(path, size)
    while size > 16 and draw.textlength(text, font=f) > max_w:
        size -= 2
        f = font(path, size)
    return f


def text(draw, xy, s, path=SANS, size=32, fill=INK, anchor="la", spacing=None):
    f = font(path, size)
    draw.text(xy, s, font=f, fill=fill, anchor=anchor)
    return f


def rule(draw, x0, y, x1, color=(80, 72, 58, 90), w=2):
    draw.line((x0, y, x1, y), fill=color, width=w)


def paper_base(w: int, h: int, seed: int, tone=(241, 234, 218)) -> Image.Image:
    rng = np.random.default_rng(seed)
    # Very fine tooth; no blotchy clouds, so print stays crisp.
    coarse = rng.normal(0, 1.4, (h // 3, w // 3)).astype(np.float32)
    coarse = np.array(Image.fromarray(np.uint8(np.clip(coarse + 128, 0, 255))).resize((w, h), Image.Resampling.BICUBIC), dtype=np.float32) - 128
    fine = rng.normal(0, 1.1, (h, w)).astype(np.float32)
    grain = coarse * 0.45 + fine
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for i, c in enumerate(tone):
        arr[:, :, i] = c + grain
    img = Image.fromarray(np.uint8(np.clip(arr, 0, 255)), "RGB").convert("RGBA")
    d = ImageDraw.Draw(img)
    # sparse fibres
    for _ in range(2200):
        x = rng.uniform(0, w)
        y = rng.uniform(0, h)
        ln = rng.uniform(2, 9)
        a = rng.uniform(-0.6, 0.6) + (math.pi / 2 if rng.random() < 0.5 else 0)
        v = int(rng.integers(105, 155))
        d.line((x, y, x + math.cos(a) * ln, y + math.sin(a) * ln), fill=(v, v - 6, v - 14, int(rng.integers(4, 12))), width=1)
    # slightly darker fore-edge
    for i in range(8):
        d.rectangle((i, i, w - 1 - i, h - 1 - i), outline=(120, 100, 70, 10 + i * 2))
    return img


def header(d: ImageDraw.ImageDraw, section: str, number: str, w: int, scale=1.0):
    m = int(120 * scale)
    d.text((m, int(86 * scale)), "VERDICT  /  CLOSING COORDINATION", font=font(MONO, int(22 * scale)), fill=(90, 82, 67, 235))
    d.text((w - m, int(86 * scale)), number, font=font(MONO, int(22 * scale)), fill=(120, 98, 62, 235), anchor="ra")
    d.text((m, int(148 * scale)), section, font=font(MONO, int(23 * scale)), fill=(80, 72, 60, 220))
    rule(d, m, int(192 * scale), w - m)


def section_title(d, s, w, y, scale=1.0, color=INK):
    m = int(120 * scale)
    f = fit(d, s, SERIF, int(108 * scale), w - 2 * m)
    d.text((m, y), s, font=f, fill=color)
    rule(d, m, y + int(128 * scale), w - m, (64, 56, 44, 160), 2)


def label_value(d, label, value, x, y, w, scale=1.0, value_size=34, color=INK):
    d.text((x, y), label.upper(), font=font(MONO, int(21 * scale)), fill=(99, 88, 70, 230))
    f = fit(d, value, SERIF, int(value_size * scale), w)
    d.text((x, y + int(29 * scale)), value, font=f, fill=color)
    return y + int(29 * scale) + int(value_size * scale * 1.12)


def body_paragraph(d, s, x, y, w, scale=1.0, size=27, color=(40, 39, 36, 250)):
    f = font(SANS, int(size * scale))
    words = s.split()
    line = ""
    for word in words:
        trial = (line + " " + word).strip()
        if d.textlength(trial, font=f) > w and line:
            d.text((x, y), line, font=f, fill=color)
            y += int(size * 1.48 * scale)
            line = word
        else:
            line = trial
    if line:
        d.text((x, y), line, font=f, fill=color)
        y += int(size * 1.48 * scale)
    return y


def make_page(key: str, title: str, body, *, seed=1, stamp=False):
    w, h = 1600, 2300
    img = paper_base(w, h, seed, (232, 224, 207))
    d = ImageDraw.Draw(img)
    header(d, f"SECTION  {body.get('section', '01')}  /  {body.get('kicker', '')}", body.get("number", "M-495"), w)
    section_title(d, title, w, 260)
    y = 440
    m = 120
    if key == "compliance":
        # The financial climax is deliberately typographic: one unmistakable
        # cure total, then the three separate components, never netted.
        d.text((m, y + 4), "TOTAL LENDER CURE HELD", font=font(MONO, 26), fill=(92, 78, 59, 235))
        d.text((m, y + 44), "$615.00", font=font(SERIF, 238), fill=(24, 24, 25, 255))
        d.text((w - m, y + 84), "HELD", font=font(SERIF_I, 96), fill=(145, 45, 42, 250), anchor="ra")
        d.text((w - m, y + 194), "release_allowed = false", font=font(MONO, 22), fill=(105, 78, 55, 220), anchor="ra")
        y = y + 340
        rule(d, m, y, w - m, (94, 77, 54, 150), 2)
        y += 55
        cols = [m, m + 455, m + 910]
        for cx, lab, val, red in [
            (cols[0], "BOX A  /  ZERO TOLERANCE", "$495.00", False),
            (cols[1], "10% CUMULATIVE BUCKET", "$120.00", False),
            (cols[2], "FINANCE CHARGE / SEPARATE", "$495.00", False),
        ]:
            d.text((cx, y), lab, font=font(MONO, 20), fill=(100, 84, 64, 225))
            d.text((cx, y + 36), val, font=font(SERIF, 86), fill=(30, 29, 29, 250))
        y += 190
        rule(d, m, y, w - m, (105, 87, 63, 85), 2)
        y += 40
        d.text((m, y), "APR RECALCULATED", font=font(MONO, 21), fill=(100, 84, 64, 225))
        d.text((m + 275, y - 20), "7.1163%  →  7.1288%", font=font(MONO_B, 58), fill=(145, 45, 42, 245))
        y += 105
        d.text((m, y), "BOX A $495.00  +  10% BUCKET $120.00  =  $615.00", font=font(MONO_B, 26), fill=(60, 52, 40, 235))
        y += 46
        d.text((m, y), "FINANCE CHARGE $495.00  ·  SEPARATE  ·  NEVER NETTED", font=font(MONO, 24), fill=(92, 73, 52, 225))
        y += 70
    else:
        # lead table
        for label, value in body.get("fields", []):
            y = label_value(d, label, value, m, y, w - 2 * m, value_size=body.get("value_size", 36))
            y += 24
    if body.get("rule", True) and key != "compliance":
        rule(d, m, y + 10, w - m, (90, 78, 58, 120), 2)
        y += 52
    if body.get("paragraph"):
        y = body_paragraph(d, body["paragraph"], m, y, w - 2 * m, size=28)
        y += 36
    if body.get("rows"):
        for label, value, color in body["rows"]:
            d.text((m, y), label.upper(), font=font(MONO, 24), fill=(99, 88, 70, 230))
            f = fit(d, value, MONO_B if color == INK else SERIF, 42, w - 2 * m)
            d.text((w - m, y - 8), value, font=f, fill=color, anchor="ra")
            y += 64
            rule(d, m, y - 12, w - m, (108, 92, 70, 50), 1)
    if body.get("note"):
        y += 24
        d.multiline_text((m, y), body["note"], font=font(MONO, 22), fill=(92, 77, 58, 220), spacing=12)
    if stamp:
        stamp_img = Image.open(ROOT / "assets" / "tex" / "held_stamp.png").convert("RGBA")
        stamp_img = stamp_img.resize((620, 250), Image.Resampling.LANCZOS)
        img.alpha_composite(stamp_img, (w - 740, h - 430))
    d.text((m, h - 92), "SYNTHETIC SPECIMEN M-495  ·  NO REAL BORROWER, PROPERTY OR FUNDING", font=font(MONO, 18), fill=(103, 90, 70, 180))
    d.text((w - m, h - 92), "PAGE " + body.get("page", "01"), font=font(MONO, 18), fill=(103, 90, 70, 180), anchor="ra")
    # A quiet lower evidence register keeps the sheet plausible when the
    # camera moves close; no new figures, only the same final values.
    ry = 1110
    rule(d, m, ry, w - m, (96, 80, 58, 120), 2)
    d.text((m, ry + 26), "EVIDENCE REGISTER", font=font(MONO_B, 22), fill=(91, 77, 60, 230))
    d.text((w - m, ry + 26), "HASH-CHAINED", font=font(MONO, 18), fill=(104, 88, 68, 200), anchor="ra")
    ry += 74
    cols = [m, m + 420, m + 900, w - m]
    for ci, label in enumerate(["EVENT", "STATE", "REFERENCE"]):
        d.text((cols[ci], ry), label, font=font(MONO, 18), fill=(112, 96, 75, 210))
    ry += 30
    rows = [
        ("LE v1 observed", "BASELINE", "7.1163% / BOX A $1,195"),
        ("CD v2 ingested", "HELD", "BOX A $495 / BUCKET $120"),
        ("Keystone schedule", "EXECUTED", "COUNTY :8083"),
        ("PROP-M495-CURE", "REVIEW_READY", "8a18a8fd…49caa8af"),
        ("Human authorization", "PENDING", "APPROVER ≠ PROPOSER"),
    ]
    for i, (a, b, c) in enumerate(rows):
        rule(d, m, ry - 8, w - m, (112, 94, 70, 46), 1)
        d.text((cols[0], ry), a, font=font(MONO, 19), fill=(61, 55, 45, 235))
        d.text((cols[1], ry), b, font=font(MONO_B, 18), fill=(120, 45, 41, 230) if b in ("HELD", "PENDING") else (72, 63, 50, 220))
        d.text((cols[2], ry), c, font=font(MONO, 18), fill=(96, 81, 62, 210))
        ry += 38
    # Lower certification block: the sheet must still read as a controlled
    # document in the settle, not a blank card.
    cy = 1450
    rule(d, m, cy, w - m, (96, 80, 58, 110), 2)
    d.text((m, cy + 24), "REVIEW CONTROL", font=font(MONO_B, 20), fill=(92, 77, 59, 225))
    d.text((w - m, cy + 24), "UNRESOLVED  /  HUMAN AUTHORITY REQUIRED", font=font(MONO, 17), fill=(120, 45, 41, 215), anchor="ra")
    for j, (a, b) in enumerate([
        ("SOURCE", "LE v1 baseline; CD v2 held"),
        ("TOLERANCE", "Box A $495 + bucket $120"),
        ("CURE", "$615 held; no funding rail"),
        ("ROUTE", "LE v1 / CD v2 / HELD"),
        ("AUTHORITY", "approver ≠ proposer"),
    ]):
        yy = cy + 74 + j * 57
        d.text((m, yy), a, font=font(MONO, 17), fill=(105, 88, 68, 195))
        d.text((m + 260, yy), b, font=font(MONO, 20), fill=(65, 57, 45, 230))
        d.line((m, yy + 30, w - m, yy + 30), fill=(108, 91, 68, 36), width=1)
    d.text((m, 2020), "Prepared for independent review. No approval, eligibility determination, funding, or release is represented by this sheet.", font=font(SANS, 21), fill=(83, 72, 57, 210))
    img.convert("RGB").save(PAGES / f"{key}.png", quality=94)


def make_plate():
    w, h = 1400, 700
    base = Image.new("RGBA", (w, h), (151, 117, 60, 255))
    arr = np.array(base).astype(np.float32)
    rng = np.random.default_rng(33)
    noise = rng.normal(0, 7, (h, w, 1)).astype(np.float32)
    arr[:, :, :3] += noise
    base = Image.fromarray(np.uint8(np.clip(arr, 0, 255)), "RGBA")
    d = ImageDraw.Draw(base)
    for i in range(12, 0, -1):
        d.rounded_rectangle((i * 2, i * 2, w - i * 2, h - i * 2), radius=10, outline=(90, 65, 30, 80), width=2)
    d.rounded_rectangle((30, 30, w - 30, h - 30), radius=6, outline=(59, 44, 23, 210), width=3)
    d.text((w // 2, 180), "CLOSING PACKAGE", font=font(SERIF, 92), fill=(45, 35, 20, 245), anchor="ma")
    d.text((w // 2, 300), "loan-demo-001", font=font(MONO, 48), fill=(54, 42, 24, 240), anchor="ma")
    d.text((w // 2, 382), "SPECIMEN M-495", font=font(MONO, 32), fill=(71, 55, 31, 230), anchor="ma")
    d.line((180, 470, w - 180, 470), fill=(69, 52, 28, 150), width=2)
    d.text((w // 2, 520), "MORTGAGE CLOSING CONTROL PLANE", font=font(MONO, 23), fill=(74, 56, 32, 220), anchor="ma")
    base.convert("RGB").save(TEX / "plate.png", quality=96)


def make_inner_cover():
    w, h = 1400, 1900
    img = Image.new("RGBA", (w, h), (12, 20, 17, 255))
    arr = np.array(img).astype(np.float32)
    rng = np.random.default_rng(8)
    arr[:, :, :3] += rng.normal(0, 3.5, (h, w, 1))
    img = Image.fromarray(np.uint8(np.clip(arr, 0, 255)), "RGBA")
    d = ImageDraw.Draw(img)
    for i in range(10):
        d.rectangle((36 + i * 3, 36 + i * 3, w - 36 - i * 3, h - 36 - i * 3), outline=(126, 96, 52, 36))
    d.rectangle((72, 72, w - 72, h - 72), outline=(150, 116, 63, 210), width=3)
    d.rectangle((90, 90, w - 90, h - 90), outline=(150, 116, 63, 80), width=1)
    d.text((w // 2, 180), "VERDICT", font=font(SERIF, 74), fill=(224, 210, 181, 240), anchor="ma")
    d.text((w // 2, 270), "CLOSING COORDINATION", font=font(MONO, 26), fill=(183, 151, 98, 230), anchor="ma")
    d.line((300, 350, w - 300, 350), fill=(156, 122, 69, 150), width=2)
    d.text((w // 2, 500), "CLOSING PACKAGE", font=font(SERIF, 110), fill=(236, 224, 200, 250), anchor="ma")
    d.text((w // 2, 650), "SPECIMEN M-495", font=font(MONO, 40), fill=(192, 158, 102, 235), anchor="ma")
    d.text((w // 2, 735), "loan-demo-001", font=font(MONO, 30), fill=(179, 166, 142, 220), anchor="ma")
    d.line((300, 850, w - 300, 850), fill=(156, 122, 69, 120), width=2)
    d.multiline_text((w // 2, 960), "PROOF ROUTE  ·  LE v1 → CD v2 → HELD\nCURE HELD  ·  $615.00\nRELEASE_ALLOWED = FALSE", font=font(MONO, 30), fill=(203, 190, 166, 230), anchor="ma", spacing=22, align="center")
    stamp = Image.open(TEX / "held_stamp.png").convert("RGBA").resize((520, 225), Image.Resampling.LANCZOS)
    img.alpha_composite(stamp, (w // 2 - 260, 1330))
    d.text((w // 2, h - 120), "SYNTHETIC SPECIMEN  ·  NO REAL BORROWER OR PROPERTY", font=font(MONO, 20), fill=(144, 129, 105, 200), anchor="ma")
    img.convert("RGB").save(TEX / "inner_cover.png", quality=95)


def make_stamp():
    w, h = 1100, 480
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rng = random.Random(44)
    col = (154, 47, 45, 238)
    d.rounded_rectangle((24, 18, w - 24, h - 18), radius=8, outline=col, width=10)
    d.rounded_rectangle((52, 44, w - 52, h - 44), radius=4, outline=(154, 47, 45, 190), width=3)
    d.text((w // 2, h // 2 + 8), "HELD", font=font(SANS_B, 210), fill=col, anchor="mm")
    # worn pinholes and edge cuts
    mask = Image.new("L", (w, h), 255)
    md = ImageDraw.Draw(mask)
    for _ in range(220):
        x, y = rng.randrange(w), rng.randrange(h)
        md.ellipse((x, y, x + rng.randrange(1, 5), y + rng.randrange(1, 5)), fill=0)
    img.putalpha(Image.composite(img.getchannel("A"), Image.new("L", (w, h), 0), mask))
    img.save(TEX / "held_stamp.png")


def make_route():
    w, h = 2600, 620
    img = paper_base(w, h, 91, (229, 220, 201))
    d = ImageDraw.Draw(img)
    d.text((90, 64), "CLOSING  ·  WORKFLOW ROUTE", font=font(MONO, 38), fill=(43, 39, 33, 245))
    d.text((w - 90, 64), "loan-demo-001", font=font(MONO, 28), fill=(80, 64, 44, 230), anchor="ra")
    rule(d, 90, 126, w - 90, (86, 68, 45, 170), 2)
    nodes = [("LE v1", "7.1163%", 240), ("CD v2", "variance", 660), ("HELD", "$615", 1080), ("CURE", "$495 + $120", 1510), ("REVIEW_READY", "hash pinned", 1940), ("HUMAN", "release false", 2350)]
    y = 340
    d.line((150, y, 2440, y), fill=(111, 85, 50, 230), width=5)
    for i, (name, sub, x) in enumerate(nodes):
        red = name in ("HELD", "HUMAN")
        d.rectangle((x - 15, y - 15, x + 15, y + 15), fill=(145, 45, 42, 255) if red else (137, 105, 52, 255))
        d.text((x, y - 70), name, font=font(MONO_B, 30), fill=(47, 39, 29, 245), anchor="ma")
        d.text((x, y + 42), sub, font=font(MONO, 23), fill=(92, 76, 55, 230), anchor="ma")
    d.text((90, h - 86), "DETERMINISTIC  ·  APPROVER ≠ PROPOSER  ·  NO RELEASE CONTROL", font=font(MONO, 21), fill=(86, 71, 52, 200))
    img.convert("RGB").save(TEX / "route.png", quality=96)


def make_tab(label: str, key: str):
    w, h = 640, 160
    img = paper_base(w, h, 10 + len(label), (223, 214, 195))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, w - 1, h - 1), outline=(114, 91, 54, 230), width=4)
    d.rectangle((0, 0, w - 1, 18), fill=(137, 105, 52, 240))
    d.text((w // 2, h // 2 + 10), label, font=font(MONO_B, 36), fill=(39, 37, 33, 250), anchor="mm")
    img.convert("RGB").save(TABS / f"{key}.png", quality=96)


def value_noise(size, cells, rng):
    small = rng.random((cells, cells)).astype(np.float32)
    return np.array(Image.fromarray(np.uint8(small * 255)).resize((size, size), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0


def leather_maps():
    size = 2048
    rng = np.random.default_rng(99)
    h = np.zeros((size, size), np.float32)
    for cells, amp in ((64, 0.32), (128, 0.25), (256, 0.22), (512, 0.14), (1024, 0.07)):
        h += value_noise(size, cells, rng) * amp
    # pebbled pores: soft small dents
    for _ in range(9000):
        x, y = rng.integers(0, size, 2)
        r = int(rng.integers(2, 7))
        yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
        m = np.clip(1 - (xx * xx + yy * yy) / (r * r), 0, 1)
        y0, y1 = max(0, y - r), min(size, y + r + 1)
        x0, x1 = max(0, x - r), min(size, x + r + 1)
        h[y0:y1, x0:x1] -= m[:y1 - y0, :x1 - x0] * 0.028
    # broad creases
    for _ in range(60):
        x, y = rng.uniform(0, size, 2)
        a = rng.uniform(-math.pi, math.pi)
        for _step in range(int(rng.integers(30, 110))):
            x += math.cos(a) * 5
            y += math.sin(a) * 5
            a += rng.normal(0, 0.12)
            xi, yi = int(x) % size, int(y) % size
            h[yi, xi] -= 0.055
    h = np.clip(h, 0, 1)
    gy, gx = np.gradient(h)
    strength = 3.4
    nx, ny = -gx * strength, gy * strength
    nz = np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.dstack(((nx / norm * 0.5 + 0.5) * 255, (ny / norm * 0.5 + 0.5) * 255, (nz / norm * 0.5 + 0.5) * 255)).astype(np.uint8)
    Image.fromarray(normal, "RGB").save(TEX / "leather_normal.png")
    # colour: blue-black with warm worn highs
    base = np.zeros((size, size, 3), np.float32)
    base[:, :, 0] = 18 + h * 12
    base[:, :, 1] = 22 + h * 13
    base[:, :, 2] = 28 + h * 14
    base += rng.normal(0, 1.2, (size, size, 1))
    Image.fromarray(np.uint8(np.clip(base, 0, 255)), "RGB").save(TEX / "leather_color.png")
    rough = np.clip(0.50 + (1 - h) * 0.28 + rng.normal(0, 0.012, (size, size)), 0.28, 0.86)
    Image.fromarray(np.uint8(rough * 255), "L").save(TEX / "leather_rough.png")
    height = Image.fromarray(np.uint8(h * 255), "L")
    height.save(TEX / "leather_height.png")


def paper_maps():
    size = 512
    rng = np.random.default_rng(12)
    h = value_noise(size, 256, rng) * 0.45 + value_noise(size, 128, rng) * 0.3 + rng.normal(0, 0.03, (size, size))
    gy, gx = np.gradient(h)
    nz = np.ones_like(h)
    nx, ny = -gx * 1.4, gy * 1.4
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.dstack(((nx / norm * .5 + .5) * 255, (ny / norm * .5 + .5) * 255, (nz / norm * .5 + .5) * 255)).astype(np.uint8)
    Image.fromarray(normal, "RGB").save(TEX / "paper_normal.png")
    rough = np.clip(0.84 + rng.normal(0, .025, (size, size)), .7, .95)
    Image.fromarray(np.uint8(rough * 255), "L").save(TEX / "paper_rough.png")


def make_hall_pages():
    variants = [
        ("M-495", "CLOSING RECORD", "HELD", "$615", "APPROVER ≠ PROPOSER"),
        ("M-495", "COMPLIANCE", "BOX A", "$495", "SEPARATE · NEVER NETTED"),
        ("M-495", "TEN PERCENT BUCKET", "EXCESS", "$120", "CURE HELD"),
        ("M-495", "APR RECALCULATION", "7.1163%", "→ 7.1288%", "WITHIN 0.1250 PP"),
        ("M-495", "TITLE EVIDENCE", "EXECUTED", "KEYSTONE", "COUNTY SCHEDULE"),
        ("M-495", "UNDERWRITING", "REVIEW", "DTI 43.43%", "NOT AN APPROVAL"),
        ("M-495", "CLOSING ROUTE", "LE v1", "CD v2", "HELD"),
        ("M-495", "AUTHORIZATION", "HUMAN", "REQUIRED", "NO RELEASE CONTROL"),
    ]
    for i, (spec, head, big, big2, foot) in enumerate(variants):
        w, h = 1000, 1400
        img = paper_base(w, h, 200 + i, (231, 223, 206))
        d = ImageDraw.Draw(img)
        d.rectangle((0, 0, w, 86), fill=(25, 29, 31, 255))
        d.text((70, 30), "VERDICT  /  " + spec, font=font(MONO_B, 24), fill=(224, 212, 190, 245))
        d.text((w - 70, 26), f"{i + 1:02d}", font=font(MONO_B, 34), fill=(203, 176, 126, 245), anchor="ra")
        d.rectangle((0, 86, 14, h), fill=(130, 45, 39, 245))
        d.text((70, 126), head, font=font(MONO_B, 28), fill=(95, 77, 54, 230))
        rule(d, 70, 182, w - 70, (86, 70, 48, 160), 2)
        d.text((70, 262), big, font=fit(d, big, SERIF, 124, w - 140), fill=(25, 25, 26, 255))
        d.text((70, 410), big2, font=fit(d, big2, SERIF, 82, w - 140), fill=(120, 45, 41, 245) if i in (0, 4) else (36, 35, 33, 250))
        d.multiline_text((70, 560), "SPECIMEN M-495\nSYNTHETIC CLOSING EVIDENCE\nNO REAL BORROWER OR PROPERTY", font=font(MONO, 22), fill=(88, 72, 53, 220), spacing=14)
        d.line((70, h - 150, w - 70, h - 150), fill=(91, 75, 53, 160), width=2)
        d.text((70, h - 115), foot, font=font(MONO_B, 24), fill=(120, 45, 41, 235) if i in (0, 7) else (74, 64, 50, 220))
        d.text((w - 70, h - 115), "M-495", font=font(MONO, 22), fill=(90, 72, 52, 220), anchor="ra")
        img.convert("RGB").save(HALL / f"page_{i:02d}.png", quality=93)


def make_hero_page():
    w, h = 1800, 2500
    img = paper_base(w, h, 700, (242, 234, 218))
    d = ImageDraw.Draw(img)
    # red stitched margin
    d.rectangle((86, 0, 102, h), fill=(130, 45, 39, 235))
    for y in range(70, h - 40, 115):
        d.line((94, y, 94, y + 58), fill=(72, 25, 23, 245), width=5)
    d.text((180, 110), "VERDICT  /  CLOSING COORDINATION  /  SPECIMEN M-495", font=font(MONO, 30), fill=(80, 69, 53, 235))
    d.text((180, 196), "THE CLOSING RECORD", font=font(SERIF, 72), fill=(32, 31, 31, 255))
    rule(d, 180, 300, w - 150, (80, 65, 44, 160), 2)
    d.text((180, 360), "Held", font=font(SERIF, 220), fill=(34, 32, 31, 255))
    d.text((186, 570), "in the air.", font=font(SERIF_I, 132), fill=(130, 46, 41, 255))
    d.text((180, 760), "THE CLOSING RECORD IS COMPLETE ENOUGH TO READ.\nIT IS NOT COMPLETE ENOUGH TO RELEASE.", font=font(MONO_B, 30), fill=(57, 49, 38, 245), spacing=16)
    # figures
    y = 930
    rows = [
        ("BOX A ZERO-TOLERANCE BREACH", "$495.00"),
        ("10% CUMULATIVE BUCKET EXCESS", "$120.00"),
        ("TOTAL LENDER CURE HELD", "$615.00"),
        ("FINANCE-CHARGE UNDERSTATEMENT", "$495.00"),
    ]
    for lab, val in rows:
        d.text((180, y), lab, font=font(MONO, 26), fill=(96, 83, 65, 235))
        d.text((w - 160, y - 18), val, font=font(MONO_B, 64), fill=(34, 32, 31, 255), anchor="ra")
        d.line((180, y + 72, w - 160, y + 72), fill=(112, 94, 69, 70), width=2)
        y += 112
    d.text((180, y + 8), "APR", font=font(MONO, 26), fill=(96, 83, 65, 235))
    d.text((w - 160, y - 8), "7.1163% → 7.1288%", font=font(MONO_B, 54), fill=(120, 45, 41, 255), anchor="ra")
    y += 108
    d.text((180, y), "ROUTE", font=font(MONO, 26), fill=(96, 83, 65, 235))
    d.text((w - 160, y - 6), "LE v1 → CD v2 → HELD → REVIEW_READY", font=font(MONO, 32), fill=(43, 39, 32, 245), anchor="ra")
    y += 92
    d.text((180, y), "INTENT", font=font(MONO, 26), fill=(96, 83, 65, 235))
    d.text((180, y + 42), "8a18a8fd7bbb…49caa8af  ·  EXPIRES 2026-12-03T18:00:00Z", font=font(MONO, 27), fill=(52, 46, 37, 235))
    y += 160
    d.line((180, y, w - 160, y), fill=(80, 65, 44, 160), width=2)
    d.text((180, y + 60), "AWAITING INDEPENDENT HUMAN AUTHORIZATION", font=font(MONO_B, 34), fill=(120, 45, 41, 245))
    d.text((180, y + 114), "approver ≠ proposer  ·  release_allowed = false  ·  no funding rail connected", font=font(MONO, 25), fill=(80, 68, 53, 230))
    stamp = Image.open(TEX / "held_stamp.png").convert("RGBA").resize((520, 220), Image.Resampling.LANCZOS)
    img.alpha_composite(stamp, (w - 690, h - 480))
    d.text((180, h - 90), "SYNTHETIC SPECIMEN M-495  ·  NO REAL BORROWER, PROPERTY OR FUNDING", font=font(MONO, 21), fill=(98, 82, 62, 210))
    img.convert("RGB").save(HALL / "hero_page.png", quality=95)


def main():
    leather_maps()
    paper_maps()
    make_plate()
    make_stamp()
    make_inner_cover()
    make_route()
    pages = {
        "borrower": ("Borrower", {
            "section": "01", "kicker": "IDENTITY", "number": "M-495 / 01", "page": "01",
            "fields": [("Borrower", "Maya K. Lin"), ("Status", "Synthetic / no contact details"), ("Case reference", "loan-demo-001"), ("Specimen", "M-495")],
            "paragraph": "No real borrower or address exists in this specimen. The reference is the only location; all figures are demonstration values.",
            "note": "BORROWER · SYNTHETIC\nM-495 / PAGE 001",
        }),
        "property": ("Property", {
            "section": "02", "kicker": "COLLATERAL", "number": "M-495 / 02", "page": "02",
            "fields": [("Property reference", "SYN-PROP-0495"), ("Address", "None held / synthetic reference"), ("Documents", "LE v1 baseline · CD v2 held")],
            "paragraph": "Counterparties: Harborline Insurance (awaiting evidence) and Keystone Title & Escrow (county schedule executed).",
            "note": "COLLATERAL REFERENCE ONLY\nNO REAL PROPERTY",
        }),
        "underwriting": ("Underwriting", {
            "section": "03", "kicker": "REVIEW", "number": "M-495 / 03", "page": "03",
            "fields": [("Review flag", "DTI 40.00% → 43.43%"), ("Demo threshold", "43.00%"), ("Decision", "Review only · not approval or eligibility")],
            "paragraph": "A review flag is a question, not a verdict. The file remains unapproved until an independent human takes responsibility for the next action.",
            "note": "REVIEW REQUIRED\nNO ELIGIBILITY DETERMINATION",
        }),
        "compliance": ("Compliance", {
            "section": "04", "kicker": "TOLERANCE LEDGER", "number": "M-495 / 04", "page": "04", "value_size": 40,
            "fields": [("Box A zero-tolerance breach", "$495.00"), ("10% cumulative bucket excess", "$120.00"), ("Total lender cure held", "$615.00"), ("Finance-charge understatement", "$495.00 (separate · never netted)")],
            "paragraph": "APR recalculated 7.1163% → 7.1288%. The cure is held; no release, no funding, no payment adapter is connected.",
            "note": "BOX A $495.00 + 10% BUCKET $120.00 = $615.00\nFINANCE CHARGE $495.00 · SEPARATE",
        }),
        "closing": ("Closing", {
            "section": "05", "kicker": "AUTHORIZATION", "number": "M-495 / 05", "page": "05", "stamp": True,
            "fields": [("Route", "LE v1 / CD v2 / HELD"), ("Proposal", "PROP-M495-CURE · v3 REVIEW_READY"), ("Intent hash", "8a18a8fd7bbb…49caa8af"), ("Expires", "2026-12-03T18:00:00Z"), ("Approver", "Independent human · approver ≠ proposer")],
            "paragraph": "The package is ready to be reviewed, not released. Authorization is a separate human act.",
            "note": "AWAITING HUMAN AUTHORIZATION\nRELEASE_ALLOWED = FALSE",
        }),
    }
    for i, (key, (title, body)) in enumerate(pages.items()):
        make_page(key, title, body, seed=20 + i, stamp=body.get("stamp", False))
    for key, label in [("borrower", "BORROWER"), ("property", "PROPERTY"), ("underwriting", "UNDERWRITING REVIEW"), ("compliance", "COMPLIANCE"), ("closing", "CLOSING")]:
        make_tab(label, key)
    make_hall_pages()
    make_hero_page()
    print("R13 textures written", ROOT / "assets")


if __name__ == "__main__":
    main()
