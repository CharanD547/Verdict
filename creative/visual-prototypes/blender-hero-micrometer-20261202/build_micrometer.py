"""Reproducible Blender 5.2 script: Brass Micrometer Closing Instrument Hero Asset.

Builds original precision mechanical geometry, high-res baked/synthesized PBR &
engraved guilloché/scale textures, 1K CC0 HDRI downscale, Web-ready & Debug GLBs
with 3 named NLA animation clips, and 5 Cycles OptiX GPU AgX still renders.

Writes strictly inside OUTPUT_DIR. Reads CC0 HDRI read-only from artwork-v4.
Run:
  blender --background --factory-startup --python-exit-code 1 --python build_micrometer.py
"""
from __future__ import annotations

import json
import math
import os
import struct
import sys
import zlib
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

OUT = Path(r"C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\blender-hero-micrometer-20261202")
TEX_DIR = OUT / "textures"
HDR_DIR = OUT / "hdr"
RENDERS_DIR = OUT / "renders"
EVIDENCE_DIR = OUT / "evidence"

HDRI_SRC = Path(
    r"C:\Users\tld\DevOS\projects\mortgage\artwork-v4\assets-cc0\polyhaven\hdris\studio_small_09\studio_small_09_2k.exr"
)

BLEND_PATH = OUT / "micrometer-hero.blend"
GLB_WEB_PATH = OUT / "micrometer-hero-web.glb"
GLB_DEBUG_PATH = OUT / "micrometer-hero-debug.glb"
HDR_1K_PATH = HDR_DIR / "studio_small_09_1k.hdr"

TAU = math.tau
FPS = 24

# ==============================================================================
# 1. Pure-NumPy PNG Writer & Vectorized SDF Pantograph Typography + Texture Synth
# ==============================================================================


def write_png(path: Path, arr_uint8: np.ndarray) -> None:
    """Write an RGB or RGBA uint8 array (top-down row 0 = top) to PNG without color distortion."""
    h, w, c = arr_uint8.shape
    assert c in (3, 4), f"Unsupported channels: {c}"
    color_type = 2 if c == 3 else 6
    arr_c = np.ascontiguousarray(arr_uint8, dtype=np.uint8)
    raw_rows = b"".join(b"\x00" + arr_c[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    payload = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw_rows, 6)) + chunk(b"IEND", b"")
    path.write_bytes(payload)


# Minimal crisp pantograph-engraved single-stroke glyphs in normalized [0..1] x [0..1]
# Coordinates are (x0, y0, x1, y1) with y=0 bottom, y=1 top.
GLYPHS: dict[str, list[tuple[float, float, float, float]]] = {
    "0": [(0.2, 0.0, 0.8, 0.0), (0.8, 0.0, 0.8, 1.0), (0.8, 1.0, 0.2, 1.0), (0.2, 1.0, 0.2, 0.0), (0.2, 0.2, 0.8, 0.8)],
    "1": [(0.3, 0.82, 0.52, 1.0), (0.52, 1.0, 0.52, 0.0), (0.25, 0.0, 0.78, 0.0)],
    "2": [(0.2, 0.82, 0.35, 1.0), (0.35, 1.0, 0.72, 1.0), (0.72, 1.0, 0.82, 0.8), (0.82, 0.8, 0.2, 0.0), (0.2, 0.0, 0.82, 0.0)],
    "3": [(0.2, 0.9, 0.78, 1.0), (0.78, 1.0, 0.78, 0.55), (0.78, 0.55, 0.38, 0.52), (0.78, 0.5, 0.8, 0.0), (0.8, 0.0, 0.2, 0.0)],
    "4": [(0.7, 0.0, 0.7, 1.0), (0.7, 1.0, 0.18, 0.35), (0.18, 0.35, 0.85, 0.35)],
    "5": [(0.8, 1.0, 0.22, 1.0), (0.22, 1.0, 0.22, 0.55), (0.22, 0.55, 0.72, 0.55), (0.72, 0.55, 0.82, 0.4), (0.82, 0.4, 0.82, 0.12), (0.82, 0.12, 0.65, 0.0), (0.65, 0.0, 0.2, 0.0)],
    "6": [(0.75, 1.0, 0.3, 1.0), (0.3, 1.0, 0.18, 0.75), (0.18, 0.75, 0.18, 0.0), (0.18, 0.0, 0.8, 0.0), (0.8, 0.0, 0.8, 0.48), (0.8, 0.48, 0.18, 0.48)],
    "7": [(0.18, 1.0, 0.82, 1.0), (0.82, 1.0, 0.4, 0.0)],
    "8": [(0.2, 0.0, 0.8, 0.0), (0.8, 0.0, 0.8, 1.0), (0.8, 1.0, 0.2, 1.0), (0.2, 1.0, 0.2, 0.0), (0.2, 0.52, 0.8, 0.52)],
    "9": [(0.2, 0.0, 0.72, 0.0), (0.72, 0.0, 0.82, 0.2), (0.82, 0.2, 0.82, 1.0), (0.82, 1.0, 0.2, 1.0), (0.2, 1.0, 0.2, 0.52), (0.2, 0.52, 0.82, 0.52)],
    "A": [(0.15, 0.0, 0.5, 1.0), (0.5, 1.0, 0.85, 0.0), (0.27, 0.35, 0.73, 0.35)],
    "B": [(0.2, 0.0, 0.2, 1.0), (0.2, 1.0, 0.7, 1.0), (0.7, 1.0, 0.8, 0.82), (0.8, 0.82, 0.7, 0.54), (0.7, 0.54, 0.2, 0.54), (0.7, 0.54, 0.82, 0.35), (0.82, 0.35, 0.72, 0.0), (0.72, 0.0, 0.2, 0.0)],
    "C": [(0.8, 0.85, 0.65, 1.0), (0.65, 1.0, 0.32, 1.0), (0.32, 1.0, 0.18, 0.82), (0.18, 0.82, 0.18, 0.18), (0.18, 0.18, 0.32, 0.0), (0.32, 0.0, 0.65, 0.0), (0.65, 0.0, 0.8, 0.15)],
    "D": [(0.2, 0.0, 0.2, 1.0), (0.2, 1.0, 0.62, 1.0), (0.62, 1.0, 0.82, 0.78), (0.82, 0.78, 0.82, 0.22), (0.82, 0.22, 0.62, 0.0), (0.62, 0.0, 0.2, 0.0)],
    "E": [(0.8, 1.0, 0.2, 1.0), (0.2, 1.0, 0.2, 0.0), (0.2, 0.0, 0.8, 0.0), (0.2, 0.52, 0.68, 0.52)],
    "F": [(0.8, 1.0, 0.2, 1.0), (0.2, 1.0, 0.2, 0.0), (0.2, 0.52, 0.68, 0.52)],
    "G": [(0.8, 0.85, 0.65, 1.0), (0.65, 1.0, 0.32, 1.0), (0.32, 1.0, 0.18, 0.82), (0.18, 0.82, 0.18, 0.18), (0.18, 0.18, 0.32, 0.0), (0.32, 0.0, 0.75, 0.0), (0.75, 0.0, 0.75, 0.45), (0.75, 0.45, 0.5, 0.45)],
    "H": [(0.2, 0.0, 0.2, 1.0), (0.8, 0.0, 0.8, 1.0), (0.2, 0.52, 0.8, 0.52)],
    "I": [(0.3, 1.0, 0.7, 1.0), (0.5, 1.0, 0.5, 0.0), (0.3, 0.0, 0.7, 0.0)],
    "K": [(0.2, 0.0, 0.2, 1.0), (0.8, 1.0, 0.2, 0.48), (0.28, 0.55, 0.8, 0.0)],
    "L": [(0.2, 1.0, 0.2, 0.0), (0.2, 0.0, 0.8, 0.0)],
    "M": [(0.14, 0.0, 0.14, 1.0), (0.14, 1.0, 0.5, 0.35), (0.5, 0.35, 0.86, 1.0), (0.86, 1.0, 0.86, 0.0)],
    "N": [(0.2, 0.0, 0.2, 1.0), (0.2, 1.0, 0.8, 0.0), (0.8, 0.0, 0.8, 1.0)],
    "O": [(0.32, 0.0, 0.68, 0.0), (0.68, 0.0, 0.82, 0.18), (0.82, 0.18, 0.82, 0.82), (0.82, 0.82, 0.68, 1.0), (0.68, 1.0, 0.32, 1.0), (0.32, 1.0, 0.18, 0.82), (0.18, 0.82, 0.18, 0.18), (0.18, 0.18, 0.32, 0.0)],
    "P": [(0.2, 0.0, 0.2, 1.0), (0.2, 1.0, 0.72, 1.0), (0.72, 1.0, 0.82, 0.82), (0.82, 0.82, 0.82, 0.62), (0.82, 0.62, 0.72, 0.48), (0.72, 0.48, 0.2, 0.48)],
    "Q": [(0.32, 0.0, 0.68, 0.0), (0.68, 0.0, 0.82, 0.18), (0.82, 0.18, 0.82, 0.82), (0.82, 0.82, 0.68, 1.0), (0.68, 1.0, 0.32, 1.0), (0.32, 1.0, 0.18, 0.82), (0.18, 0.82, 0.18, 0.18), (0.18, 0.18, 0.32, 0.0), (0.55, 0.22, 0.85, -0.05)],
    "R": [(0.2, 0.0, 0.2, 1.0), (0.2, 1.0, 0.72, 1.0), (0.72, 1.0, 0.82, 0.82), (0.82, 0.82, 0.82, 0.62), (0.82, 0.62, 0.72, 0.48), (0.72, 0.48, 0.2, 0.48), (0.52, 0.48, 0.82, 0.0)],
    "S": [(0.8, 0.88, 0.65, 1.0), (0.65, 1.0, 0.32, 1.0), (0.32, 1.0, 0.2, 0.84), (0.2, 0.84, 0.2, 0.62), (0.2, 0.62, 0.8, 0.4), (0.8, 0.4, 0.8, 0.15), (0.8, 0.15, 0.65, 0.0), (0.65, 0.0, 0.32, 0.0), (0.32, 0.0, 0.18, 0.14)],
    "T": [(0.14, 1.0, 0.86, 1.0), (0.5, 1.0, 0.5, 0.0)],
    "U": [(0.2, 1.0, 0.2, 0.18), (0.2, 0.18, 0.34, 0.0), (0.34, 0.0, 0.66, 0.0), (0.66, 0.0, 0.8, 0.18), (0.8, 0.18, 0.8, 1.0)],
    "V": [(0.16, 1.0, 0.5, 0.0), (0.5, 0.0, 0.84, 1.0)],
    "W": [(0.1, 1.0, 0.3, 0.0), (0.3, 0.0, 0.5, 0.62), (0.5, 0.62, 0.7, 0.0), (0.7, 0.0, 0.9, 1.0)],
    "X": [(0.18, 1.0, 0.82, 0.0), (0.82, 1.0, 0.18, 0.0)],
    "Y": [(0.18, 1.0, 0.5, 0.5), (0.82, 1.0, 0.5, 0.5), (0.5, 0.5, 0.5, 0.0)],
    "Z": [(0.18, 1.0, 0.82, 1.0), (0.82, 1.0, 0.18, 0.0), (0.18, 0.0, 0.82, 0.0)],
    "-": [(0.25, 0.5, 0.75, 0.5)],
    ".": [(0.48, 0.0, 0.52, 0.06)],
    "$": [(0.5, -0.08, 0.5, 1.08), (0.78, 0.86, 0.62, 0.96), (0.62, 0.96, 0.35, 0.96), (0.35, 0.96, 0.22, 0.78), (0.22, 0.78, 0.22, 0.6), (0.22, 0.6, 0.78, 0.4), (0.78, 0.4, 0.78, 0.18), (0.78, 0.18, 0.62, 0.04), (0.62, 0.04, 0.35, 0.04), (0.35, 0.04, 0.2, 0.16)],
    " ": [],
}


def draw_segments_sdf(canvas: np.ndarray, segments: list[tuple[float, float, float, float, float]], aa: float = 1.25) -> None:
    """Stamp anti-aliased capsule segments (x0, y0, x1, y1, half_width) in pixel coords (y=0 top) onto canvas [0..1]."""
    h, w = canvas.shape
    for x0, y0, x1, y1, hw in segments:
        pad = hw + aa + 2.0
        xmin = max(0, int(math.floor(min(x0, x1) - pad)))
        xmax = min(w, int(math.ceil(max(x0, x1) + pad)) + 1)
        ymin = max(0, int(math.floor(min(y0, y1) - pad)))
        ymax = min(h, int(math.ceil(max(y0, y1) + pad)) + 1)
        if xmin >= xmax or ymin >= ymax:
            continue
        yy, xx = np.mgrid[ymin:ymax, xmin:xmax]
        px = xx.astype(np.float32)
        py = yy.astype(np.float32)
        dx = x1 - x0
        dy = y1 - y0
        len2 = dx * dx + dy * dy
        if len2 < 1e-6:
            dist = np.hypot(px - x0, py - y0)
        else:
            t = np.clip(((px - x0) * dx + (py - y0) * dy) / len2, 0.0, 1.0)
            dist = np.hypot(px - (x0 + t * dx), py - (y0 + t * dy))
        cov = np.clip((hw + aa - dist) / (2.0 * aa), 0.0, 1.0)
        canvas[ymin:ymax, xmin:xmax] = np.maximum(canvas[ymin:ymax, xmin:xmax], cov)


def render_text_segments(
    text: str,
    cx: float,
    cy: float,
    char_h: float,
    stroke_w: float,
    tracking: float = 1.28,
    angle_rad: float = 0.0,
) -> list[tuple[float, float, float, float, float]]:
    """Build pixel-space segments for centered text at (cx, cy) rotated by angle_rad (0 = upright horizontal)."""
    char_w = char_h * 0.62
    step = char_w * tracking
    total_w = max(0.0, (len(text) - 1) * step + char_w)
    ca = math.cos(angle_rad)
    sa = math.sin(angle_rad)

    def xform(lx: float, ly: float) -> tuple[float, float]:
        return cx + lx * ca - ly * sa, cy + lx * sa + ly * ca

    segs: list[tuple[float, float, float, float, float]] = []
    start_x = -0.5 * total_w
    for idx, ch in enumerate(text.upper()):
        ox = start_x + idx * step
        oy = 0.5 * char_h
        for gx0, gy0, gx1, gy1 in GLYPHS.get(ch, []):
            lx0 = ox + gx0 * char_w
            ly0 = oy - gy0 * char_h
            lx1 = ox + gx1 * char_w
            ly1 = oy - gy1 * char_h
            px0, py0 = xform(lx0, ly0)
            px1, py1 = xform(lx1, ly1)
            segs.append((px0, py0, px1, py1, stroke_w))
    return segs


def height_to_normal_png(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Convert periodic or padded float heightfield [H, W] -> tangent-space OpenGL normal uint8 RGB."""
    gy = np.gradient(height, axis=0)
    gx = np.gradient(height, axis=1)
    nx = -gx * strength
    ny = gy * strength  # OpenGL +Y up in texture space (image y goes down -> flip sign)
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    r = np.clip((nx * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz * inv_len * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return np.stack([r, g, b], axis=-1)


def periodic_brushed_noise(h: int, w: int, seed: int = 495, horizontal: bool = True) -> np.ndarray:
    """Generate seamless tileable directional brushed grain in [0, 1]."""
    rng = np.random.default_rng(seed)
    base = np.zeros((h, w), dtype=np.float32)
    # Sum periodic directional waves + filtered row streaks so it tiles seamlessly at boundaries
    if horizontal:
        row_profile = rng.normal(0.0, 1.0, size=(h, 1)).astype(np.float32)
        # Smooth rows slightly with circular shift
        row_smooth = 0.5 * row_profile + 0.25 * np.roll(row_profile, 1, axis=0) + 0.25 * np.roll(row_profile, -1, axis=0)
        x_phase = np.linspace(0.0, TAU, w, endpoint=False, dtype=np.float32)[None, :]
        mod = np.zeros((h, w), dtype=np.float32)
        for freq, amp in ((1, 0.35), (3, 0.25), (7, 0.15)):
            ph = rng.uniform(0.0, TAU, size=(h, 1)).astype(np.float32)
            mod += amp * np.sin(freq * x_phase + ph)
        fine = rng.normal(0.0, 0.18, size=(h, w)).astype(np.float32)
        fine = 0.2 * fine + 0.4 * np.roll(fine, 1, axis=1) + 0.4 * np.roll(fine, -1, axis=1)
        base = row_smooth * 0.55 + mod * 0.25 + fine
    else:
        n = rng.normal(0.0, 1.0, size=(h, w)).astype(np.float32)
        base = 0.4 * n + 0.15 * (np.roll(n, 1, 0) + np.roll(n, -1, 0) + np.roll(n, 1, 1) + np.roll(n, -1, 1))
    lo, hi = np.percentile(base, [1.0, 99.0])
    return np.clip((base - lo) / max(hi - lo, 1e-5), 0.0, 1.0)


def generate_all_textures() -> dict[str, dict[str, Path]]:
    """Synthesize crisp 1K-2K baked PBR + engraved textures directly into textures/."""
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, dict[str, Path]] = {}

    # 1. Brushed Champagne Brass (1024x1024)
    n = 1024
    brush = periodic_brushed_noise(n, n, seed=101, horizontal=True)
    brass_alb = np.zeros((n, n, 3), dtype=np.uint8)
    brass_alb[..., 0] = np.clip(206 + (brush - 0.5) * 18, 175, 230).astype(np.uint8)
    brass_alb[..., 1] = np.clip(174 + (brush - 0.5) * 16, 145, 200).astype(np.uint8)
    brass_alb[..., 2] = np.clip(112 + (brush - 0.5) * 14, 88, 138).astype(np.uint8)
    brass_orm = np.zeros((n, n, 3), dtype=np.uint8)
    brass_orm[..., 0] = np.clip(242 + (brush - 0.5) * 16, 215, 255).astype(np.uint8)  # AO
    brass_orm[..., 1] = np.clip(58 + brush * 34, 48, 102).astype(np.uint8)            # Roughness ~0.23..0.36
    brass_orm[..., 2] = 248                                                           # Metallic ~0.97
    brass_nrm = height_to_normal_png(brush, strength=1.5)
    paths["brass"] = {
        "albedo": TEX_DIR / "brushed_brass_albedo.png",
        "orm": TEX_DIR / "brushed_brass_orm.png",
        "normal": TEX_DIR / "brushed_brass_normal.png",
    }
    write_png(paths["brass"]["albedo"], brass_alb)
    write_png(paths["brass"]["orm"], brass_orm)
    write_png(paths["brass"]["normal"], brass_nrm)

    # 2. Obsidian Anodized Aluminum (#090b10 bead-blasted dark anodized metal, 512x512)
    m = 512
    bead = periodic_brushed_noise(m, m, seed=202, horizontal=False)
    obs_alb = np.zeros((m, m, 3), dtype=np.uint8)
    obs_alb[..., 0] = np.clip(32 + (bead - 0.5) * 8, 22, 44).astype(np.uint8)
    obs_alb[..., 1] = np.clip(36 + (bead - 0.5) * 8, 26, 48).astype(np.uint8)
    obs_alb[..., 2] = np.clip(45 + (bead - 0.5) * 9, 34, 58).astype(np.uint8)
    obs_orm = np.zeros((m, m, 3), dtype=np.uint8)
    obs_orm[..., 0] = np.clip(236 + (bead - 0.5) * 18, 210, 255).astype(np.uint8)
    obs_orm[..., 1] = np.clip(98 + bead * 30, 88, 136).astype(np.uint8)  # Roughness ~0.38..0.52
    obs_orm[..., 2] = 212                                                # Metallic ~0.83
    obs_nrm = height_to_normal_png(bead, strength=0.9)
    paths["obsidian"] = {
        "albedo": TEX_DIR / "obsidian_anodized_albedo.png",
        "orm": TEX_DIR / "obsidian_anodized_orm.png",
        "normal": TEX_DIR / "obsidian_anodized_normal.png",
    }
    write_png(paths["obsidian"]["albedo"], obs_alb)
    write_png(paths["obsidian"]["orm"], obs_orm)
    write_png(paths["obsidian"]["normal"], obs_nrm)

    # 3. Satin Ground Tool Steel (512x512)
    st_grain = periodic_brushed_noise(m, m, seed=303, horizontal=True)
    st_alb = np.zeros((m, m, 3), dtype=np.uint8)
    st_alb[..., 0] = np.clip(198 + (st_grain - 0.5) * 14, 175, 216).astype(np.uint8)
    st_alb[..., 1] = np.clip(203 + (st_grain - 0.5) * 14, 180, 220).astype(np.uint8)
    st_alb[..., 2] = np.clip(212 + (st_grain - 0.5) * 14, 188, 228).astype(np.uint8)
    st_orm = np.zeros((m, m, 3), dtype=np.uint8)
    st_orm[..., 0] = 248
    st_orm[..., 1] = np.clip(48 + st_grain * 28, 42, 82).astype(np.uint8)  # Roughness ~0.19..0.31
    st_orm[..., 2] = 250                                                   # Metallic ~0.98
    st_nrm = height_to_normal_png(st_grain, strength=1.1)
    paths["steel"] = {
        "albedo": TEX_DIR / "satin_steel_albedo.png",
        "orm": TEX_DIR / "satin_steel_orm.png",
        "normal": TEX_DIR / "satin_steel_normal.png",
    }
    write_png(paths["steel"]["albedo"], st_alb)
    write_png(paths["steel"]["orm"], st_orm)
    write_png(paths["steel"]["normal"], st_nrm)

    # 4. Crimson Lacquer (#c94b43 calibrated so AgX & ACES keep rich deep crimson, 256x256)
    c_sz = 256
    c_micro = periodic_brushed_noise(c_sz, c_sz, seed=404, horizontal=False)
    cr_alb = np.zeros((c_sz, c_sz, 3), dtype=np.uint8)
    cr_alb[..., 0] = np.clip(142 + (c_micro - 0.5) * 6, 128, 156).astype(np.uint8)
    cr_alb[..., 1] = np.clip(22 + (c_micro - 0.5) * 4, 16, 28).astype(np.uint8)
    cr_alb[..., 2] = np.clip(20 + (c_micro - 0.5) * 4, 14, 26).astype(np.uint8)
    cr_orm = np.zeros((c_sz, c_sz, 3), dtype=np.uint8)
    cr_orm[..., 0] = 248
    cr_orm[..., 1] = np.clip(64 + c_micro * 14, 56, 84).astype(np.uint8)  # Satin-gloss lacquer ~0.25..0.32
    cr_orm[..., 2] = 28                                                    # Subtle sheen ~0.11
    paths["crimson"] = {
        "albedo": TEX_DIR / "crimson_lacquer_albedo.png",
        "orm": TEX_DIR / "crimson_lacquer_orm.png",
    }
    write_png(paths["crimson"]["albedo"], cr_alb)
    write_png(paths["crimson"]["orm"], cr_orm)

    # 5. Engraved Graduated Sleeve (2048 x 1024)
    # UV layout: u=0..1 left-to-right (+X); v=0.5 front-facing datum meridian (row 512), v=1 top (+Z)
    sw, sh = 2048, 1024
    s_brush = periodic_brushed_noise(sh, sw, seed=505, horizontal=True)
    s_eng = np.zeros((sh, sw), dtype=np.float32)
    segs: list[tuple[float, float, float, float, float]] = []
    y_datum = sh * 0.50
    x_start = sw * 0.08
    x_end = sw * 0.90
    segs.append((x_start, y_datum, x_end, y_datum, 2.8))
    # 0 to 25 mm upper major/minor ticks, and 0.5 mm lower ticks
    n_mm = 25
    dx_mm = (x_end - x_start) / n_mm
    for mm in range(n_mm + 1):
        xp = x_start + mm * dx_mm
        if mm % 5 == 0:
            segs.append((xp, y_datum, xp, y_datum - 84.0, 3.0))
            segs.extend(render_text_segments(str(mm), xp, y_datum - 124.0, char_h=50.0, stroke_w=3.8))
        else:
            segs.append((xp, y_datum, xp, y_datum - 50.0, 2.2))
        if mm < n_mm:
            xh = xp + 0.5 * dx_mm
            segs.append((xh, y_datum, xh, y_datum + 46.0, 2.1))
    # Subtle micro-legend along bottom flank
    segs.extend(render_text_segments("0.001 MM  TRID M-495", sw * 0.49, y_datum + 114.0, char_h=30.0, stroke_w=2.5))
    draw_segments_sdf(s_eng, segs, aa=1.2)

    sl_alb = np.zeros((sh, sw, 3), dtype=np.uint8)
    sl_alb[..., 0] = np.clip((204 + (s_brush - 0.5) * 16) * (1.0 - 0.94 * s_eng), 10, 228).astype(np.uint8)
    sl_alb[..., 1] = np.clip((172 + (s_brush - 0.5) * 14) * (1.0 - 0.94 * s_eng), 10, 196).astype(np.uint8)
    sl_alb[..., 2] = np.clip((110 + (s_brush - 0.5) * 12) * (1.0 - 0.94 * s_eng), 10, 136).astype(np.uint8)
    sl_orm = np.zeros((sh, sw, 3), dtype=np.uint8)
    sl_orm[..., 0] = np.clip(246 - s_eng * 75, 160, 255).astype(np.uint8)
    sl_orm[..., 1] = np.clip(58 + s_brush * 28 + s_eng * 125, 45, 220).astype(np.uint8)
    sl_orm[..., 2] = np.clip(248 - s_eng * 210, 30, 252).astype(np.uint8)
    sl_nrm = height_to_normal_png(s_brush * 0.25 - s_eng * 1.4, strength=2.4)
    paths["sleeve"] = {
        "albedo": TEX_DIR / "sleeve_scale_albedo.png",
        "orm": TEX_DIR / "sleeve_scale_orm.png",
        "normal": TEX_DIR / "sleeve_scale_normal.png",
    }
    write_png(paths["sleeve"]["albedo"], sl_alb)
    write_png(paths["sleeve"]["orm"], sl_orm)
    write_png(paths["sleeve"]["normal"], sl_nrm)

    # 6. Engraved Thimble Vernier Cone (2048 x 512 -> mapped with U around circumference or V around circumference)
    # To match sleeve cylinder UV convention: u along X (0..1 left-to-right), v around circumference (0..1).
    # Put 50 circumferential ticks along V (width=512 along X, height=2048 around circumference)!
    tw, th = 512, 2048
    t_brush = periodic_brushed_noise(th, tw, seed=606, horizontal=False)
    t_eng = np.zeros((th, tw), dtype=np.float32)
    t_segs: list[tuple[float, float, float, float, float]] = []
    x_edge = 36.0
    for div in range(50):
        # Circumference y from 0..th; div 0 at v=0.5 (front)
        yp = (0.5 + (div / 50.0 - 0.5)) * th
        # Wrap cleanly into [0, th)
        yp = yp % th
        if div % 5 == 0:
            t_segs.append((x_edge, yp, x_edge + 145.0, yp, 3.0))
            # Numerals upright as read when looking at horizontal barrel -> rotated -90 deg (vertical text along ring)
            label = f"{div:02d}" if div > 0 else "0"
            t_segs.extend(render_text_segments(label, x_edge + 215.0, yp, char_h=48.0, stroke_w=3.4, angle_rad=-math.pi * 0.5))
        else:
            t_segs.append((x_edge, yp, x_edge + 88.0, yp, 2.0))
    draw_segments_sdf(t_eng, t_segs, aa=1.2)
    th_alb = np.zeros((th, tw, 3), dtype=np.uint8)
    th_alb[..., 0] = np.clip((212 + (t_brush - 0.5) * 16) * (1.0 - 0.94 * t_eng), 10, 234).astype(np.uint8)
    th_alb[..., 1] = np.clip((180 + (t_brush - 0.5) * 14) * (1.0 - 0.94 * t_eng), 10, 202).astype(np.uint8)
    th_alb[..., 2] = np.clip((116 + (t_brush - 0.5) * 12) * (1.0 - 0.94 * t_eng), 10, 142).astype(np.uint8)
    th_orm = np.zeros((th, tw, 3), dtype=np.uint8)
    th_orm[..., 0] = np.clip(246 - t_eng * 75, 160, 255).astype(np.uint8)
    th_orm[..., 1] = np.clip(58 + t_brush * 28 + t_eng * 125, 45, 220).astype(np.uint8)
    th_orm[..., 2] = np.clip(248 - t_eng * 210, 30, 252).astype(np.uint8)
    th_nrm = height_to_normal_png(t_brush * 0.25 - t_eng * 1.4, strength=2.4)
    paths["thimble"] = {
        "albedo": TEX_DIR / "thimble_scale_albedo.png",
        "orm": TEX_DIR / "thimble_scale_orm.png",
        "normal": TEX_DIR / "thimble_scale_normal.png",
    }
    write_png(paths["thimble"]["albedo"], th_alb)
    write_png(paths["thimble"]["orm"], th_orm)
    write_png(paths["thimble"]["normal"], th_nrm)

    # 7. Horological Guilloché Dial Face (2048 x 2048)
    ds = 2048
    yy, xx = np.mgrid[0:ds, 0:ds]
    dx = (xx.astype(np.float32) - ds * 0.5) / (ds * 0.5)
    dy = (yy.astype(np.float32) - ds * 0.5) / (ds * 0.5)  # negative is UP in image
    rr = np.hypot(dx, dy)
    theta = np.arctan2(dx, -dy)  # 0 at 12 o'clock, +pi/2 at 3 o'clock

    # Guilloché relief heightfield
    # Clous de Paris diamond pyramid grid in inner medallion (r in 0.16..0.64)
    g_freq = 44.0
    u_g = np.abs((dx * g_freq) % 1.0 - 0.5) * 2.0
    v_g = np.abs((dy * g_freq) % 1.0 - 0.5) * 2.0
    clous = np.minimum(u_g, v_g)
    # Concentric wave engine-turning in mid ring (r in 0.48..0.70)
    wave_r = 0.5 + 0.5 * np.sin(rr * 240.0 + 3.5 * np.sin(theta * 24.0))
    # Radial sunray on chapter ring (r in 0.70..0.94)
    sunray = 0.5 + 0.5 * np.sin(theta * 180.0)

    mask_clous = np.clip((0.50 - rr) / 0.03, 0.0, 1.0) * np.clip((rr - 0.15) / 0.02, 0.0, 1.0)
    mask_wave = np.clip((rr - 0.48) / 0.02, 0.0, 1.0) * np.clip((0.71 - rr) / 0.02, 0.0, 1.0)
    mask_chapter = np.clip((rr - 0.71) / 0.015, 0.0, 1.0) * np.clip((0.94 - rr) / 0.015, 0.0, 1.0)

    dial_h = clous * 0.8 * mask_clous + wave_r * 0.55 * mask_wave + sunray * 0.25 * mask_chapter

    # Concentric champagne-gold hairline rings + outer scale ticks + crimson HELD arc
    gold_mask = np.zeros((ds, ds), dtype=np.float32)
    crimson_mask = np.zeros((ds, ds), dtype=np.float32)
    # Crisp concentric hairline rings
    for r_ring, hw in ((0.155, 0.0028), (0.495, 0.0026), (0.705, 0.0032), (0.915, 0.0035), (0.945, 0.0024)):
        ring_cov = np.clip((hw - np.abs(rr - r_ring)) / 0.0018, 0.0, 1.0)
        gold_mask = np.maximum(gold_mask, ring_cov)

    # Crimson arrest tolerance arc from +45 deg to +118 deg (at radius 0.892, thickness 0.022)
    deg = np.degrees(theta)
    arc_ang = (deg >= 46.0) & (deg <= 118.0)
    arc_rad = np.clip((0.016 - np.abs(rr - 0.892)) / 0.002, 0.0, 1.0)
    crimson_mask = np.maximum(crimson_mask, np.where(arc_ang, arc_rad, 0.0))

    # Crisp radial tick marks (100 sub-ticks around -150..+150 deg, major every 10)
    tick_segs: list[tuple[float, float, float, float, float]] = []
    crimson_segs: list[tuple[float, float, float, float, float]] = []
    half = ds * 0.5
    for idx in range(0, 101):
        a_deg = -150.0 + idx * 3.0
        a_rad = math.radians(a_deg)
        sa, ca = math.sin(a_rad), -math.cos(a_rad)  # a=0 is top (y=-1)
        is_major = idx % 10 == 0
        is_mid = idx % 5 == 0
        r_out = 0.910 * half
        r_in = (0.832 if is_major else 0.858 if is_mid else 0.878) * half
        seg = (half + r_in * sa, half + r_in * ca, half + r_out * sa, half + r_out * ca, 3.0 if is_major else 1.8)
        if 46.0 <= a_deg <= 118.0:
            crimson_segs.append(seg)
        else:
            tick_segs.append(seg)

    # Release stop hairline marker at +132 deg
    r_a = math.radians(132.0)
    crimson_segs.append((
        half + 0.72 * half * math.sin(r_a),
        half - 0.72 * half * math.cos(r_a),
        half + 0.92 * half * math.sin(r_a),
        half - 0.92 * half * math.cos(r_a),
        3.5,
    ))

    # Scale numerals around the dial
    scale_labels = [(-150, "0.00"), (-90, "0.05"), (-30, "0.10"), (30, "0.15"), (90, "0.20"), (140, "REL")]
    for a_deg, txt in scale_labels:
        a_rad = math.radians(a_deg)
        r_txt = 0.768 * half
        px = half + r_txt * math.sin(a_rad)
        py = half - r_txt * math.cos(a_rad)
        target = crimson_segs if txt in ("REL", "0.20") else tick_segs
        target.extend(render_text_segments(txt, px, py, char_h=38.0, stroke_w=3.2))

    # Center typography inside dial
    tick_segs.extend(render_text_segments("M-495", half, half - 0.28 * half, char_h=58.0, stroke_w=4.4))
    tick_segs.extend(render_text_segments("TRID ARBITER", half, half - 0.19 * half, char_h=24.0, stroke_w=2.1))
    tick_segs.extend(render_text_segments("CURE $615", half, half + 0.25 * half, char_h=34.0, stroke_w=2.8))
    crimson_segs.extend(render_text_segments("HELD", half, half + 0.34 * half, char_h=30.0, stroke_w=2.8))

    draw_segments_sdf(gold_mask, tick_segs, aa=1.2)
    draw_segments_sdf(crimson_mask, crimson_segs, aa=1.2)

    # Compose dial albedo (#090b10 obsidian + champagne gold + crimson #c94b43)
    dial_alb = np.zeros((ds, ds, 3), dtype=np.float32)
    base_r = 12.0 + dial_h * 12.0 + mask_chapter * 10.0
    base_g = 14.0 + dial_h * 11.0 + mask_chapter * 11.0
    base_b = 20.0 + dial_h * 10.0 + mask_chapter * 14.0
    dial_alb[..., 0] = base_r
    dial_alb[..., 1] = base_g
    dial_alb[..., 2] = base_b

    # Layer champagne gold markings
    dial_alb[..., 0] = dial_alb[..., 0] * (1.0 - gold_mask) + 224.0 * gold_mask
    dial_alb[..., 1] = dial_alb[..., 1] * (1.0 - gold_mask) + 190.0 * gold_mask
    dial_alb[..., 2] = dial_alb[..., 2] * (1.0 - gold_mask) + 122.0 * gold_mask
    # Layer crimson markings
    dial_alb[..., 0] = dial_alb[..., 0] * (1.0 - crimson_mask) + 206.0 * crimson_mask
    dial_alb[..., 1] = dial_alb[..., 1] * (1.0 - crimson_mask) + 74.0 * crimson_mask
    dial_alb[..., 2] = dial_alb[..., 2] * (1.0 - crimson_mask) + 64.0 * crimson_mask

    dial_orm = np.zeros((ds, ds, 3), dtype=np.uint8)
    dial_orm[..., 0] = np.clip(245 - dial_h * 35, 190, 255).astype(np.uint8)
    rough_f = 0.48 - 0.14 * dial_h - 0.24 * gold_mask - 0.22 * crimson_mask
    dial_orm[..., 1] = np.clip(rough_f * 255.0, 35, 180).astype(np.uint8)
    metal_f = 0.08 + 0.18 * mask_chapter + 0.85 * gold_mask
    dial_orm[..., 2] = np.clip(metal_f * 255.0, 15, 248).astype(np.uint8)

    dial_nrm = height_to_normal_png(dial_h + gold_mask * 0.30 + crimson_mask * 0.22, strength=2.6)
    paths["dial"] = {
        "albedo": TEX_DIR / "dial_face_albedo.png",
        "orm": TEX_DIR / "dial_face_orm.png",
        "normal": TEX_DIR / "dial_face_normal.png",
    }
    write_png(paths["dial"]["albedo"], np.clip(dial_alb, 0, 255).astype(np.uint8))
    write_png(paths["dial"]["orm"], dial_orm)
    write_png(paths["dial"]["normal"], dial_nrm)

    # 8. Specimen Nameplate Plaque (1024 x 256)
    pw, ph = 1024, 256
    p_mask = np.zeros((ph, pw), dtype=np.float32)
    p_segs = [
        (24, 24, pw - 24, 24, 3.5),
        (pw - 24, 24, pw - 24, ph - 24, 3.5),
        (pw - 24, ph - 24, 24, ph - 24, 3.5),
        (24, ph - 24, 24, 24, 3.5),
    ]
    p_segs.extend(render_text_segments("SPECIMEN M-495", pw * 0.5, ph * 0.36, char_h=54.0, stroke_w=4.4))
    p_segs.extend(render_text_segments("CLOSING ARBITER  HELD", pw * 0.5, ph * 0.72, char_h=32.0, stroke_w=2.8))
    draw_segments_sdf(p_mask, p_segs, aa=1.2)
    p_alb = np.zeros((ph, pw, 3), dtype=np.uint8)
    p_alb[..., 0] = np.clip(16 + p_mask * 204, 0, 255).astype(np.uint8)
    p_alb[..., 1] = np.clip(19 + p_mask * 168, 0, 255).astype(np.uint8)
    p_alb[..., 2] = np.clip(26 + p_mask * 92, 0, 255).astype(np.uint8)
    p_orm = np.zeros((ph, pw, 3), dtype=np.uint8)
    p_orm[..., 0] = 245
    p_orm[..., 1] = np.clip(125 - p_mask * 75, 45, 145).astype(np.uint8)
    p_orm[..., 2] = np.clip(25 + p_mask * 215, 20, 245).astype(np.uint8)
    p_nrm = height_to_normal_png(p_mask * 0.8, strength=2.0)
    paths["plaque"] = {
        "albedo": TEX_DIR / "plaque_albedo.png",
        "orm": TEX_DIR / "plaque_orm.png",
        "normal": TEX_DIR / "plaque_normal.png",
    }
    write_png(paths["plaque"]["albedo"], p_alb)
    write_png(paths["plaque"]["orm"], p_orm)
    write_png(paths["plaque"]["normal"], p_nrm)

    # 9. Internal RELEASE Datum Ring (256 along X x 1024 around circumference) inside Glass_Core
    # Matches build_lathe_x UV layout: u along X (0..1), v around circumference (0.5 = front -Y)
    rw, rh = 256, 1024
    r_dark = np.zeros((rh, rw), dtype=np.float32)
    r_crim = np.zeros((rh, rw), dtype=np.float32)
    # Crimson datum marker band near right edge (x = rw * 0.84)
    draw_segments_sdf(r_crim, [(rw * 0.84, 0, rw * 0.84, rh, 12.0), (rw * 0.14, 0, rw * 0.14, rh, 5.0)], aa=1.2)
    r_txt_segs = []
    for rep_y in (rh * 0.25, rh * 0.50, rh * 0.75):
        r_txt_segs.extend(render_text_segments("RELEASE", rw * 0.48, rep_y, char_h=44.0, stroke_w=4.4, angle_rad=-math.pi * 0.5))
    draw_segments_sdf(r_dark, r_txt_segs, aa=1.2)
    # Bright satin silver-brass datum band with deep obsidian engraved RELEASE + crimson stop line
    rl_alb = np.zeros((rh, rw, 3), dtype=np.uint8)
    base_r = 212.0 * (1.0 - 0.88 * r_dark)
    base_g = 196.0 * (1.0 - 0.88 * r_dark)
    base_b = 158.0 * (1.0 - 0.88 * r_dark)
    rl_alb[..., 0] = np.clip(base_r * (1.0 - r_crim) + 201.0 * r_crim, 12, 240).astype(np.uint8)
    rl_alb[..., 1] = np.clip(base_g * (1.0 - r_crim) + 52.0 * r_crim, 12, 225).astype(np.uint8)
    rl_alb[..., 2] = np.clip(base_b * (1.0 - r_crim) + 46.0 * r_crim, 12, 185).astype(np.uint8)
    paths["release_ring"] = {"albedo": TEX_DIR / "release_ring_albedo.png"}
    write_png(paths["release_ring"]["albedo"], rl_alb)

    return paths


# ==============================================================================
# 2. Material Builders (100% Cycles + glTF Parity — no unbaked procedural nodes)
# ==============================================================================


def get_gltf_output_group() -> bpy.types.NodeTree:
    name = "glTF Material Output"
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        ng.interface.new_socket(name="Thickness", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def make_pbr_mat(
    name: str,
    albedo_path: Path,
    orm_path: Path | None = None,
    normal_path: Path | None = None,
    *,
    normal_strength: float = 0.65,
    anisotropic: float = 0.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.12,
    rough_default: float = 0.25,
    metal_default: float = 0.95,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Anisotropic"].default_value = anisotropic
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = coat_roughness

    uv = nt.nodes.new("ShaderNodeTexCoord")

    # Albedo
    t_alb = nt.nodes.new("ShaderNodeTexImage")
    t_alb.image = load_img(albedo_path, "sRGB")
    nt.links.new(uv.outputs["UV"], t_alb.inputs["Vector"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    # ORM (R=Occlusion, G=Roughness, B=Metallic)
    if orm_path is not None:
        t_orm = nt.nodes.new("ShaderNodeTexImage")
        t_orm.image = load_img(orm_path, "Non-Color")
        nt.links.new(uv.outputs["UV"], t_orm.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

        gnode = nt.nodes.new("ShaderNodeGroup")
        gnode.node_tree = get_gltf_output_group()
        nt.links.new(sep.outputs["Red"], gnode.inputs["Occlusion"])
        gnode.inputs["Thickness"].default_value = 0.0
    else:
        bsdf.inputs["Roughness"].default_value = rough_default
        bsdf.inputs["Metallic"].default_value = metal_default

    # Normal
    if normal_path is not None:
        t_nrm = nt.nodes.new("ShaderNodeTexImage")
        t_nrm.image = load_img(normal_path, "Non-Color")
        nt.links.new(uv.outputs["UV"], t_nrm.inputs["Vector"])
        nrm = nt.nodes.new("ShaderNodeNormalMap")
        nrm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t_nrm.outputs["Color"], nrm.inputs["Color"])
        nt.links.new(nrm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_glass_mat(
    name: str,
    *,
    tint=(0.95, 0.985, 1.0),
    ior: float = 1.54,
    roughness: float = 0.02,
    thickness: float = 0.045,
    attenuation_color=(0.86, 0.95, 1.0),
    density: float = 1.4,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Transmission Weight"].default_value = 0.98
    bsdf.inputs["Coat Weight"].default_value = 0.20
    bsdf.inputs["Coat Roughness"].default_value = 0.015

    out = nt.nodes["Material Output"]
    vol = nt.nodes.new("ShaderNodeVolumeAbsorption")
    vol.inputs["Color"].default_value = (*attenuation_color, 1.0)
    vol.inputs["Density"].default_value = density
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])

    gnode = nt.nodes.new("ShaderNodeGroup")
    gnode.node_tree = get_gltf_output_group()
    gnode.inputs["Occlusion"].default_value = 1.0
    gnode.inputs["Thickness"].default_value = thickness
    return mat


# ==============================================================================
# 3. Precision BMesh Geometry Builders (Micro-bevels, Clean Normals, Explicit UVs)
# ==============================================================================


def finish_mesh(bm: bmesh.types.BMesh, name: str, mat: bpy.types.Material, parent=None, loc=(0, 0, 0)) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    obj.location = loc
    return obj


def ensure_uv_layer(bm: bmesh.types.BMesh, name: str = "UVMap"):
    uv = bm.loops.layers.uv.get(name)
    if uv is None:
        uv = bm.loops.layers.uv.new(name)
    return uv


def box_uv_bm(bm: bmesh.types.BMesh, scale: float = 4.0) -> None:
    """Assign clean scale-consistent box UVs to any bmesh."""
    uv_layer = ensure_uv_layer(bm)
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.y * scale + 0.5)
            elif ay >= ax and ay >= az:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.z * scale + 0.5)
            else:
                loop[uv_layer].uv = (co.y * scale + 0.5, co.z * scale + 0.5)


def bevel_sharp_edges(bm: bmesh.types.BMesh, angle_deg: float = 28.0, offset: float = 0.0022, segments: int = 2) -> None:
    ang = math.radians(angle_deg)
    edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0.0) > ang]
    if edges:
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=offset,
            segments=segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )


def build_lathe_x(
    name: str,
    profile_xr: list[tuple[float, float]],
    mat: bpy.types.Material,
    *,
    segs: int = 72,
    cap_left: bool = True,
    cap_right: bool = True,
    cyl_uv: bool = False,
    x_uv_range: tuple[float, float] | None = None,
    parent=None,
    loc=(0, 0, 0),
    bevel_offset: float = 0.0,
) -> bpy.types.Object:
    """Create a revolved mesh along the X axis with front-aligned UVs (alpha=0 at -Y front)."""
    bm = bmesh.new()
    uv_layer = ensure_uv_layer(bm)
    rings = []
    x0 = profile_xr[0][0] if x_uv_range is None else x_uv_range[0]
    x1 = profile_xr[-1][0] if x_uv_range is None else x_uv_range[1]
    span = max(x1 - x0, 1e-6)

    for px, pr in profile_xr:
        ring = []
        for i in range(segs):
            # alpha=0 -> (y=-r, z=0) front; alpha=+pi/2 -> (y=0, z=+r) top
            alpha = -math.pi + TAU * i / segs
            vy = -pr * math.cos(alpha)
            vz = pr * math.sin(alpha)
            ring.append(bm.verts.new((px, vy, vz)))
        rings.append((px, ring))

    for s in range(len(rings) - 1):
        px_a, r_a = rings[s]
        px_b, r_b = rings[s + 1]
        ua = (px_a - x0) / span
        ub = (px_b - x0) / span
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((r_a[i], r_a[j], r_b[j], r_b[i]))
            if cyl_uv:
                va = i / segs
                vb = (i + 1) / segs
                f.loops[0][uv_layer].uv = (ua, va)
                f.loops[1][uv_layer].uv = (ua, vb)
                f.loops[2][uv_layer].uv = (ub, vb)
                f.loops[3][uv_layer].uv = (ub, va)

    if cap_left and profile_xr[0][1] > 1e-4:
        bm.faces.new(list(reversed(rings[0][1])))
    if cap_right and profile_xr[-1][1] > 1e-4:
        bm.faces.new(rings[-1][1])

    if bevel_offset > 0:
        bevel_sharp_edges(bm, 32.0, bevel_offset, segments=2)
    if not cyl_uv:
        box_uv_bm(bm, scale=4.5)
    return finish_mesh(bm, name, mat, parent=parent, loc=loc)


def build_c_frame(mat_brass: bpy.types.Material, mat_obsidian: bpy.types.Material, parent) -> list[bpy.types.Object]:
    """Build sculpted I-beam forged C-frame with recessed web, obsidian inlays, and chamfered shoulders."""
    # Parametric arc from left Anvil Boss (-0.285, -0.04) sweeping smoothly down through (-0.17, -0.32) to right Hub (-0.01, -0.04)
    n_steps = 64
    spine: list[tuple[Vector, float, float]] = []  # (center XZ, half_width_rad, flange_depth)
    for i in range(n_steps + 1):
        t = i / n_steps
        ang = math.radians(176.0 - t * 172.0)  # 176 deg (left) -> 90 deg (bottom) -> 4 deg (right)
        rx = 0.146 + 0.012 * math.sin(math.pi * t)
        rz = 0.258 - 0.025 * math.cos(2.0 * math.pi * t)
        cx = -0.152 + rx * math.cos(ang)
        cz = -0.040 - rz * math.sin(ang)
        # Taper section thicker at bottom stress belly (t=0.5), slimmer toward anvil & hub
        belly = math.sin(math.pi * t) ** 0.75
        hw = 0.022 + 0.020 * belly  # radial half-thickness in XZ
        spine.append((Vector((cx, 0.0, cz)), hw, 0.028 + 0.008 * belly))

    # Build forged I-beam profile: outer flange + recessed central web + inner flange
    bm = bmesh.new()
    rings = []
    for i, (pt, hw, half_y) in enumerate(spine):
        if i == 0:
            tan = (spine[1][0] - pt).normalized()
        elif i == n_steps:
            tan = (pt - spine[i - 1][0]).normalized()
        else:
            tan = (spine[i + 1][0] - spine[i - 1][0]).normalized()
        # Outward radial normal in XZ plane (away from interior center)
        rad = Vector((tan.z, 0.0, -tan.x)).normalized()
        # Cross section in (rad, Y) with crisp chamfers: 16-point symmetric I-beam polygon
        web_y = half_y * 0.48
        flange_t = hw * 0.44
        ch = 0.0032
        prof = [
            (+hw, -half_y + ch),
            (+hw - ch, -half_y),
            (+hw - flange_t + ch, -half_y),
            (+hw - flange_t, -half_y + ch),
            (+hw - flange_t - ch, -web_y),
            (-hw + flange_t + ch, -web_y),
            (-hw + flange_t, -half_y + ch),
            (-hw + flange_t - ch, -half_y),
            (-hw + ch, -half_y),
            (-hw, -half_y + ch),
            (-hw, +half_y - ch),
            (-hw + ch, +half_y),
            (-hw + flange_t - ch, +half_y),
            (-hw + flange_t, +half_y - ch),
            (-hw + flange_t + ch, +web_y),
            (+hw - flange_t - ch, +web_y),
            (+hw - flange_t, +half_y - ch),
            (+hw - flange_t + ch, +half_y),
            (+hw - ch, +half_y),
            (+hw, +half_y - ch),
        ]
        ring = [bm.verts.new(pt + rad * r + Vector((0.0, y, 0.0))) for r, y in prof]
        rings.append(ring)

    m = len(rings[0])
    for i in range(n_steps):
        ra, rb = rings[i], rings[i + 1]
        for j in range(m):
            jn = (j + 1) % m
            bm.faces.new((ra[j], ra[jn], rb[jn], rb[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    box_uv_bm(bm, scale=4.2)
    cframe_obj = finish_mesh(bm, "Frame_CBody", mat_brass, parent=parent)

    # Obsidian Anodized Thermal Grip Inlay sitting cleanly in the front & rear web pocket
    bm_inlay = bmesh.new()
    in_rings_f, in_rings_b = [], []
    i0, i1 = 10, n_steps - 10
    for i in range(i0, i1 + 1):
        pt, hw, half_y = spine[i]
        tan = (spine[i + 1][0] - spine[i - 1][0]).normalized()
        rad = Vector((tan.z, 0.0, -tan.x)).normalized()
        web_y = half_y * 0.48
        flange_t = hw * 0.44
        r_hi = hw - flange_t - 0.0045
        r_lo = -hw + flange_t + 0.0045
        y_outer = web_y + 0.0065
        y_inner = web_y - 0.001
        in_rings_f.append([
            bm_inlay.verts.new(pt + rad * r_lo + Vector((0, -y_inner, 0))),
            bm_inlay.verts.new(pt + rad * r_hi + Vector((0, -y_inner, 0))),
            bm_inlay.verts.new(pt + rad * (r_hi - 0.002) + Vector((0, -y_outer, 0))),
            bm_inlay.verts.new(pt + rad * (r_lo + 0.002) + Vector((0, -y_outer, 0))),
        ])
        in_rings_b.append([
            bm_inlay.verts.new(pt + rad * r_lo + Vector((0, +y_inner, 0))),
            bm_inlay.verts.new(pt + rad * (r_lo + 0.002) + Vector((0, +y_outer, 0))),
            bm_inlay.verts.new(pt + rad * (r_hi - 0.002) + Vector((0, +y_outer, 0))),
            bm_inlay.verts.new(pt + rad * r_hi + Vector((0, +y_inner, 0))),
        ])
    for rings_side in (in_rings_f, in_rings_b):
        for k in range(len(rings_side) - 1):
            ra, rb = rings_side[k], rings_side[k + 1]
            for j in range(4):
                jn = (j + 1) % 4
                bm_inlay.faces.new((ra[j], ra[jn], rb[jn], rb[j]))
        bm_inlay.faces.new(list(reversed(rings_side[0])))
        bm_inlay.faces.new(rings_side[-1])
    box_uv_bm(bm_inlay, scale=5.0)
    inlay_obj = finish_mesh(bm_inlay, "Frame_GripInlay", mat_obsidian, parent=parent)
    return [cframe_obj, inlay_obj]


def build_beveled_box(name: str, size: tuple[float, float, float], loc: tuple[float, float, float], mat, bevel: float = 0.003, parent=None) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    box_uv_bm(bm, scale=4.5)
    return finish_mesh(bm, name, mat, parent=parent, loc=loc)


def build_uv_plane_front(name: str, width: float, height: float, loc: tuple[float, float, float], mat, parent=None, bevel: float = 0.0) -> bpy.types.Object:
    """Thin planar panel facing -Y with exact [0..1] planar UVs (u=+X, v=+Z)."""
    bm = bmesh.new()
    uv_layer = ensure_uv_layer(bm)
    hw, hh = width * 0.5, height * 0.5
    d = 0.004
    v0 = bm.verts.new((-hw, -d, -hh))
    v1 = bm.verts.new((+hw, -d, -hh))
    v2 = bm.verts.new((+hw, -d, +hh))
    v3 = bm.verts.new((-hw, -d, +hh))
    f = bm.faces.new((v0, v1, v2, v3))
    f.loops[0][uv_layer].uv = (0.0, 0.0)
    f.loops[1][uv_layer].uv = (1.0, 0.0)
    f.loops[2][uv_layer].uv = (1.0, 1.0)
    f.loops[3][uv_layer].uv = (0.0, 1.0)
    # Back cap
    b0 = bm.verts.new((-hw, +d, -hh))
    b1 = bm.verts.new((+hw, +d, -hh))
    b2 = bm.verts.new((+hw, +d, +hh))
    b3 = bm.verts.new((-hw, +d, +hh))
    bm.faces.new((b3, b2, b1, b0))
    bm.faces.new((v0, b0, b1, v1))
    bm.faces.new((v1, b1, b2, v2))
    bm.faces.new((v2, b2, b3, v3))
    bm.faces.new((v3, b3, b0, v0))
    return finish_mesh(bm, name, mat, parent=parent, loc=loc)


def build_hex_screw(name: str, radius: float, height: float, loc, rot_euler, mat, parent) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=20, radius1=radius, radius2=radius, depth=height)
    # Recessed hex socket indent on top (+Z of local)
    bevel_sharp_edges(bm, 30.0, radius * 0.16, segments=2)
    box_uv_bm(bm, scale=8.0)
    obj = finish_mesh(bm, name, mat, parent=parent, loc=loc)
    obj.rotation_euler = rot_euler
    return obj


def build_knurled_drum(
    name: str,
    x0: float,
    x1: float,
    radius: float,
    mat: bpy.types.Material,
    *,
    u_cells: int = 56,
    a_cells: int = 16,
    depth: float = 0.0022,
    parent=None,
) -> bpy.types.Object:
    """Build true 3D diamond-pyramid knurled cylinder along X with bevel end collars."""
    bm = bmesh.new()
    # Grid of vertices: a_cells+1 along X (with +0.5 offset rings for diamond centers), u_cells around
    # Each cell is split into 4 triangles meeting at a raised pyramid apex!
    dx = (x1 - x0) / a_cells
    da = TAU / u_cells

    # Base grid vertices (a_cells+1 rings)
    base_verts = []
    for ix in range(a_cells + 1):
        px = x0 + ix * dx
        ring = []
        for ia in range(u_cells):
            ang = ia * da
            ring.append(bm.verts.new((px, -radius * math.cos(ang), radius * math.sin(ang))))
        base_verts.append(ring)

    # Raised pyramid centers inside each quad cell
    for ix in range(a_cells):
        px_mid = x0 + (ix + 0.5) * dx
        for ia in range(u_cells):
            ia_next = (ia + 1) % u_cells
            ang_mid = (ia + 0.5) * da
            r_apex = radius + depth
            apex = bm.verts.new((px_mid, -r_apex * math.cos(ang_mid), r_apex * math.sin(ang_mid)))
            v00 = base_verts[ix][ia]
            v10 = base_verts[ix + 1][ia]
            v11 = base_verts[ix + 1][ia_next]
            v01 = base_verts[ix][ia_next]
            bm.faces.new((v00, v01, apex))
            bm.faces.new((v01, v11, apex))
            bm.faces.new((v11, v10, apex))
            bm.faces.new((v10, v00, apex))

    # Flat end caps to keep manifold
    bm.faces.new(list(reversed(base_verts[0])))
    bm.faces.new(base_verts[-1])
    box_uv_bm(bm, scale=6.0)
    return finish_mesh(bm, name, mat, parent=parent)


def build_fluted_ratchet(name: str, x0: float, x1: float, radius: float, mat, flutes: int = 36, depth: float = 0.0016, parent=None) -> bpy.types.Object:
    bm = bmesh.new()
    pts = flutes * 2
    r_front, r_back = [], []
    for i in range(pts):
        ang = TAU * i / pts
        r = radius + (depth if i % 2 == 0 else 0.0)
        vy = -r * math.cos(ang)
        vz = r * math.sin(ang)
        r_front.append(bm.verts.new((x0, vy, vz)))
        r_back.append(bm.verts.new((x1, vy, vz)))
    for i in range(pts):
        j = (i + 1) % pts
        bm.faces.new((r_front[i], r_front[j], r_back[j], r_back[i]))
    bm.faces.new(list(reversed(r_front)))
    bm.faces.new(r_back)
    bevel_sharp_edges(bm, 35.0, 0.0010, segments=2)
    box_uv_bm(bm, scale=6.0)
    return finish_mesh(bm, name, mat, parent=parent)


def build_dial_face_and_case(
    mats: dict[str, bpy.types.Material],
    parent,
    dial_center: Vector,
) -> tuple[list[bpy.types.Object], bpy.types.Object]:
    """Build multi-stepped horological dial case, bezel, guilloché plate, applied indices, and domed crystal."""
    parts: list[bpy.types.Object] = []
    segs = 96
    r_outer = 0.168
    r_inner = 0.142

    # Stepped brass & obsidian case body revolved along Y (facing -Y)
    def lathe_y(name: str, profile_yr: list[tuple[float, float]], mat, bevel_w=0.0, cap_front=False, cap_back=False):
        bm = bmesh.new()
        rings = []
        for py, pr in profile_yr:
            ring = []
            for i in range(segs):
                ang = TAU * i / segs
                ring.append(bm.verts.new((pr * math.cos(ang), py, pr * math.sin(ang))))
            rings.append(ring)
        for s in range(len(rings) - 1):
            ra, rb = rings[s], rings[s + 1]
            for i in range(segs):
                j = (i + 1) % segs
                bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
        if cap_front and profile_yr[0][1] > 1e-4:
            bm.faces.new(list(reversed(rings[0])))
        if cap_back and profile_yr[-1][1] > 1e-4:
            bm.faces.new(rings[-1])
        if bevel_w > 0:
            bevel_sharp_edges(bm, 32.0, bevel_w, segments=2)
        box_uv_bm(bm, scale=4.0)
        return finish_mesh(bm, name, mat, parent=parent, loc=dial_center)

    # Outer obsidian barrel case (open cavity at front so dial face & rotor are completely exposed!)
    parts.append(
        lathe_y(
            "Frame_DialCase",
            [
                (-0.025, r_inner - 0.002),
                (-0.032, r_inner + 0.004),
                (-0.032, 0.156),
                (-0.028, 0.165),
                (+0.032, 0.165),
                (+0.038, 0.158),
                (+0.038, 0.001),
            ],
            mats["obsidian"],
            bevel_w=0.0018,
            cap_front=False,
            cap_back=True,
        )
    )

    # Stepped brushed champagne-brass bezel ring around opening (closed ring loop, NO caps!)
    parts.append(
        lathe_y(
            "Frame_DialBezel",
            [
                (-0.044, r_inner + 0.006),
                (-0.048, r_inner + 0.012),
                (-0.048, r_outer - 0.006),
                (-0.042, r_outer),
                (-0.030, r_outer),
                (-0.028, r_inner + 0.018),
                (-0.028, r_inner - 0.003),
                (-0.038, r_inner - 0.003),
                (-0.044, r_inner + 0.006),
            ],
            mats["brass"],
            cap_front=False,
            cap_back=False,
        )
    )

    # Recessed chapter spacer collar in satin steel (closed ring loop, NO caps!)
    parts.append(
        lathe_y(
            "Frame_DialChapterRing",
            [
                (-0.035, r_inner - 0.004),
                (-0.030, r_inner),
                (-0.028, r_inner),
                (-0.028, r_inner - 0.008),
                (-0.035, r_inner - 0.004),
            ],
            mats["steel"],
            cap_front=False,
            cap_back=False,
        )
    )

    # Guilloché Dial Face Disk (closed thin plate facing -Y with exact planar circular UV [0..1])
    bm_face = bmesh.new()
    uv_layer = ensure_uv_layer(bm_face)
    r_plate = r_inner + 0.001
    v_center_f = bm_face.verts.new((0.0, -0.029, 0.0))
    v_center_b = bm_face.verts.new((0.0, -0.027, 0.0))
    ring_f, ring_b = [], []
    for i in range(segs):
        ang = TAU * i / segs
        cx, cz = r_plate * math.cos(ang), r_plate * math.sin(ang)
        ring_f.append(bm_face.verts.new((cx, -0.029, cz)))
        ring_b.append(bm_face.verts.new((cx, -0.027, cz)))
    for i in range(segs):
        j = (i + 1) % segs
        f_front = bm_face.faces.new((v_center_f, ring_f[i], ring_f[j]))
        for loop in f_front.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x / (2.0 * r_plate), 0.5 + co.z / (2.0 * r_plate))
        f_back = bm_face.faces.new((v_center_b, ring_b[j], ring_b[i]))
        for loop in f_back.loops:
            loop[uv_layer].uv = (0.5, 0.5)
        f_rim = bm_face.faces.new((ring_f[i], ring_b[i], ring_b[j], ring_f[j]))
        for loop in f_rim.loops:
            loop[uv_layer].uv = (0.05, 0.05)
    parts.append(finish_mesh(bm_face, "Frame_DialFace", mats["dial"], parent=parent, loc=dial_center))

    # 12 applied 3D chamfered brass hour/tolerance batons proud of the dial surface
    bm_idx = bmesh.new()
    for k in range(12):
        ang = math.radians(-150.0 + k * 27.27)
        r_m = 0.123
        mx = r_m * math.sin(ang)
        mz = r_m * math.cos(ang)
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=(0.0042, 0.0036, 0.014 if k % 3 == 0 else 0.010), verts=tmp.verts)
        bmesh.ops.bevel(tmp, geom=tmp.edges, offset=0.0008, segments=2, affect="EDGES", clamp_overlap=True)
        rot_m = Euler((0.0, ang, 0.0), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(tmp, matrix=Matrix.Translation((mx, -0.0305, mz)) @ rot_m, verts=tmp.verts)
        for v in tmp.verts:
            pass
        tmp_mesh = bpy.data.meshes.new("tmp_idx")
        tmp.to_mesh(tmp_mesh)
        tmp.free()
        bm_idx.from_mesh(tmp_mesh)
        bpy.data.meshes.remove(tmp_mesh)
    box_uv_bm(bm_idx, scale=10.0)
    parts.append(finish_mesh(bm_idx, "Frame_DialIndices", mats["brass"], parent=parent, loc=dial_center))

    # 4 perimeter micro-screws on the brass bezel
    for ang_deg in (45.0, 135.0, 225.0, 315.0):
        a = math.radians(ang_deg)
        sx = (r_outer - 0.012) * math.cos(a)
        sz = (r_outer - 0.012) * math.sin(a)
        parts.append(
            build_hex_screw(
                f"Frame_BezelScrew_{int(ang_deg)}",
                0.0042,
                0.003,
                dial_center + Vector((sx, -0.0485, sz)),
                (math.pi * 0.5, 0.0, 0.0),
                mats["steel"],
                parent,
            )
        )

    # Domed Sapphire Dial Crystal (clean single-pole meniscus with guaranteed outward normals, zero shading shards)
    bm_cr = bmesh.new()
    steps_r = 12
    r_c = r_inner + 0.0025
    v_pole_f = bm_cr.verts.new((0.0, -0.0495, 0.0))
    v_pole_b = bm_cr.verts.new((0.0, -0.0445, 0.0))
    cr_rings_f, cr_rings_b = [], []
    for ir in range(1, steps_r + 1):
        frac = ir / steps_r
        rr = frac * r_c
        dome = 0.0050 * (1.0 - frac * frac)
        y_f = -0.0445 - dome
        y_b = -0.0430 - 0.0015 * (1.0 - frac * frac)
        rf, rb = [], []
        for i in range(segs):
            a = TAU * i / segs
            rf.append(bm_cr.verts.new((rr * math.cos(a), y_f, rr * math.sin(a))))
            rb.append(bm_cr.verts.new((rr * math.cos(a), y_b, rr * math.sin(a))))
        cr_rings_f.append(rf)
        cr_rings_b.append(rb)
    # Pole fans
    for i in range(segs):
        j = (i + 1) % segs
        bm_cr.faces.new((v_pole_f, cr_rings_f[0][i], cr_rings_f[0][j]))
        bm_cr.faces.new((v_pole_b, cr_rings_b[0][j], cr_rings_b[0][i]))
    for ir in range(len(cr_rings_f) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm_cr.faces.new((cr_rings_f[ir][i], cr_rings_f[ir + 1][i], cr_rings_f[ir + 1][j], cr_rings_f[ir][j]))
            bm_cr.faces.new((cr_rings_b[ir][i], cr_rings_b[ir][j], cr_rings_b[ir + 1][j], cr_rings_b[ir + 1][i]))
    # Rim stitch
    for i in range(segs):
        j = (i + 1) % segs
        bm_cr.faces.new((cr_rings_f[-1][i], cr_rings_b[-1][i], cr_rings_b[-1][j], cr_rings_f[-1][j]))
    box_uv_bm(bm_cr, scale=3.0)
    dial_crystal = finish_mesh(bm_cr, "Dial_Crystal", mats["glass"], parent=parent, loc=dial_center)

    return parts, dial_crystal


def build_dial_rotor(mats: dict[str, bpy.types.Material], parent, dial_center: Vector) -> bpy.types.Object:
    """Build precision skeletonized gear wheel + lancet steel needle with crimson tip + brass jewel cap."""
    pivot_loc = dial_center + Vector((0.0, -0.0365, 0.0))

    # 24-tooth skeletonized brass sub-wheel
    bm_gear = bmesh.new()
    teeth = 24
    pts_per = 4
    n = teeth * pts_per
    r_in, r_root, r_tip = 0.022, 0.038, 0.044
    outer_pts = []
    for t in range(teeth):
        a0 = TAU * t / teeth
        da = TAU / teeth
        outer_pts.extend([
            (r_root * math.cos(a0), r_root * math.sin(a0)),
            (r_tip * math.cos(a0 + da * 0.18), r_tip * math.sin(a0 + da * 0.18)),
            (r_tip * math.cos(a0 + da * 0.44), r_tip * math.sin(a0 + da * 0.44)),
            (r_root * math.cos(a0 + da * 0.62), r_root * math.sin(a0 + da * 0.62)),
        ])
    inner_pts = [(r_in * math.cos(TAU * i / n), r_in * math.sin(TAU * i / n)) for i in range(n)]
    yf, yb = -0.0005, +0.0022
    vo_f = [bm_gear.verts.new((x, yf, z)) for x, z in outer_pts]
    vo_b = [bm_gear.verts.new((x, yb, z)) for x, z in outer_pts]
    vi_f = [bm_gear.verts.new((x, yf, z)) for x, z in inner_pts]
    vi_b = [bm_gear.verts.new((x, yb, z)) for x, z in inner_pts]
    for i in range(n):
        j = (i + 1) % n
        bm_gear.faces.new((vo_f[i], vo_f[j], vo_b[j], vo_b[i]))
        bm_gear.faces.new((vi_b[i], vi_b[j], vi_f[j], vi_f[i]))
        bm_gear.faces.new((vi_f[i], vi_f[j], vo_f[j], vo_f[i]))
        bm_gear.faces.new((vo_b[i], vo_b[j], vi_b[j], vi_b[i]))
    box_uv_bm(bm_gear, scale=8.0)
    gear_obj = finish_mesh(bm_gear, "Dial_Rotor_Gear", mats["brass"], parent=None, loc=(0.0, 0.0, 0.0))

    # Lancet pointer needle pointing UP (+Z in local, rotated via Y to match scale)
    # Build needle along +Z with tapered bevels, then crimson arrow tip, then brass jewel hub
    bm_ndl = bmesh.new()
    # Tapered needle shaft (-0.032 counterweight to +0.095 before crimson tip)
    pts_ndl = [
        (-0.0055, -0.034),
        (+0.0055, -0.034),
        (+0.0036, +0.000),
        (+0.0022, +0.092),
        (-0.0022, +0.092),
        (-0.0036, +0.000),
    ]
    vf = [bm_ndl.verts.new((x, -0.0028, z)) for x, z in pts_ndl]
    vb = [bm_ndl.verts.new((x, -0.0010, z)) for x, z in pts_ndl]
    bm_ndl.faces.new(vf)
    bm_ndl.faces.new(list(reversed(vb)))
    for i in range(len(pts_ndl)):
        j = (i + 1) % len(pts_ndl)
        bm_ndl.faces.new((vf[i], vb[i], vb[j], vf[j]))
    bevel_sharp_edges(bm_ndl, 30.0, 0.0004, segments=2)
    box_uv_bm(bm_ndl, scale=12.0)
    ndl_obj = finish_mesh(bm_ndl, "Dial_Rotor_Needle", mats["steel"], parent=None, loc=(0.0, 0.0, 0.0))

    # Crimson arrow tip (+0.088 .. +0.124)
    bm_tip = bmesh.new()
    pts_tip = [(-0.0046, 0.088), (+0.0046, 0.088), (0.0, 0.123)]
    tf = [bm_tip.verts.new((x, -0.0030, z)) for x, z in pts_tip]
    tb = [bm_tip.verts.new((x, -0.0009, z)) for x, z in pts_tip]
    bm_tip.faces.new(tf)
    bm_tip.faces.new(list(reversed(tb)))
    for i in range(3):
        j = (i + 1) % 3
        bm_tip.faces.new((tf[i], tb[i], tb[j], tf[j]))
    bevel_sharp_edges(bm_tip, 30.0, 0.0004, segments=2)
    box_uv_bm(bm_tip, scale=10.0)
    tip_obj = finish_mesh(bm_tip, "Dial_Rotor_Tip", mats["crimson"], parent=None, loc=(0.0, 0.0, 0.0))

    # Turned center brass jewel cap
    bm_cap = bmesh.new()
    segs = 40
    cap_prof = [(-0.0005, 0.015), (-0.0035, 0.015), (-0.0052, 0.012), (-0.0052, 0.001)]
    c_rings = []
    for py, pr in cap_prof:
        c_rings.append([bm_cap.verts.new((pr * math.cos(TAU * i / segs), py, pr * math.sin(TAU * i / segs))) for i in range(segs)])
    for s in range(len(c_rings) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm_cap.faces.new((c_rings[s][i], c_rings[s][j], c_rings[s + 1][j], c_rings[s + 1][i]))
    bm_cap.faces.new(list(reversed(c_rings[0])))
    bm_cap.faces.new(c_rings[-1])
    box_uv_bm(bm_cap, scale=10.0)
    cap_obj = finish_mesh(bm_cap, "Dial_Rotor_Cap", mats["brass"], parent=None, loc=(0.0, 0.0, 0.0))

    # Join into a single multi-material Dial_Rotor mesh centered at pivot_loc
    rotor = join_objects([gear_obj, ndl_obj, tip_obj, cap_obj], "Dial_Rotor")
    rotor.parent = parent
    rotor.location = pivot_loc
    return rotor


def join_objects(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    """Apply sub-object transforms relative to origin, join into one mesh named `name`."""
    assert objs
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.parent = None
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = name + "_Mesh"
    return joined


# ==============================================================================
# 4. Complete Instrument Assembly
# ==============================================================================


def build_instrument(mats: dict[str, bpy.types.Material]) -> dict[str, bpy.types.Object]:
    """Assemble the complete micrometer instrument with exact named interaction nodes."""
    root = bpy.data.objects.new("Instrument_Root", None)
    bpy.context.scene.collection.objects.link(root)

    axis_z = -0.042
    dial_center = Vector((-0.052, 0.0, +0.200))

    # --------------------------------------------------------------------------
    # A. FRAME (static body, anvil, sleeve, bridge rails, dial case/face, plaque)
    # --------------------------------------------------------------------------
    frame_parts: list[bpy.types.Object] = []

    # 1. Forged C-Frame + Obsidian Grip Inlays
    frame_parts.extend(build_c_frame(mats["brass"], mats["obsidian"], root))

    # 2. Bottom Specimen M-495 Plaque recessed cleanly onto C-frame bottom belly
    plaque_loc = (-0.152, -0.032, -0.300)
    frame_parts.append(build_beveled_box("Frame_PlaqueBezel", (0.146, 0.010, 0.038), (-0.152, -0.028, -0.300), mats["brass"], bevel=0.002, parent=root))
    frame_parts.append(build_uv_plane_front("Frame_PlaquePlate", 0.136, 0.030, plaque_loc, mats["plaque"], parent=root))

    # 3. Left Anvil Boss & Tungsten Measuring Anvil (X = -0.312 .. -0.258)
    frame_parts.append(
        build_lathe_x(
            "Frame_AnvilBoss",
            [
                (-0.320, 0.024),
                (-0.315, 0.034),
                (-0.275, 0.034),
                (-0.270, 0.028),
                (-0.268, 0.028),
            ],
            mats["brass"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
            bevel_offset=0.0014,
        )
    )
    frame_parts.append(
        build_lathe_x(
            "Frame_AnvilTip",
            [
                (-0.272, 0.018),
                (-0.252, 0.018),
                (-0.250, 0.0155),
                (-0.250, 0.001),
            ],
            mats["steel"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )

    # 4. Left & Right Glass Core Retention Bezels + Internal RELEASE Datum Ring
    # Sight-glass optical core spans X = -0.244 .. -0.114
    frame_parts.append(
        build_lathe_x(
            "Frame_CoreBezelL",
            [
                (-0.254, 0.020),
                (-0.254, 0.056),
                (-0.250, 0.060),
                (-0.240, 0.060),
                (-0.238, 0.052),
                (-0.238, 0.031),
                (-0.244, 0.031),
            ],
            mats["brass"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )
    frame_parts.append(
        build_lathe_x(
            "Frame_CoreBezelR",
            [
                (-0.120, 0.031),
                (-0.114, 0.031),
                (-0.114, 0.052),
                (-0.110, 0.060),
                (-0.102, 0.060),
                (-0.100, 0.056),
                (-0.100, 0.020),
            ],
            mats["obsidian"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )
    # Internal RELEASE witness datum ring inside the crystal chamber at X = -0.211 (closed manifold ring)
    frame_parts.append(
        build_lathe_x(
            "Frame_ReleaseDatumRing",
            [
                (-0.226, 0.0235),
                (-0.226, 0.0272),
                (-0.196, 0.0272),
                (-0.196, 0.0235),
                (-0.226, 0.0235),
            ],
            mats["release_ring"],
            segs=72,
            cap_left=False,
            cap_right=False,
            cyl_uv=True,
            x_uv_range=(-0.226, -0.196),
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )
    # Internal anvil probe collar inside crystal left end (X = -0.250 .. -0.224)
    frame_parts.append(
        build_lathe_x(
            "Frame_AnvilDatumProbe",
            [
                (-0.250, 0.0175),
                (-0.225, 0.0175),
                (-0.223, 0.015),
                (-0.223, 0.001),
            ],
            mats["brass"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )

    # 5. Lower Bridge Guide Rail & Rear Tie Rod (keeps front -Y sightline 100% open!)
    frame_parts.append(
        build_lathe_x(
            "Frame_LowerRail",
            [(-0.268, 0.0095), (-0.008, 0.0095)],
            mats["steel"],
            loc=(0.0, 0.0, axis_z - 0.056),
            parent=root,
            bevel_offset=0.0012,
        )
    )
    frame_parts.append(
        build_lathe_x(
            "Frame_RearTieBar",
            [(-0.268, 0.0080), (-0.008, 0.0080)],
            mats["steel"],
            loc=(0.0, +0.052, axis_z),
            parent=root,
            bevel_offset=0.0012,
        )
    )
    # Rail end stanchion blocks
    frame_parts.append(build_beveled_box("Frame_RailStanchionL", (0.026, 0.058, 0.046), (-0.256, +0.012, axis_z - 0.042), mats["obsidian"], bevel=0.0025, parent=root))
    frame_parts.append(build_beveled_box("Frame_RailStanchionR", (0.028, 0.058, 0.046), (-0.012, +0.012, axis_z - 0.042), mats["obsidian"], bevel=0.0025, parent=root))

    # 6. Right Spindle Hub + Angled Dial Turret Neck
    frame_parts.append(
        build_lathe_x(
            "Frame_SpindleHub",
            [
                (-0.024, 0.024),
                (-0.020, 0.044),
                (+0.026, 0.044),
                (+0.032, 0.040),
                (+0.036, 0.040),
            ],
            mats["brass"],
            loc=(0.0, 0.0, axis_z),
            parent=root,
            bevel_offset=0.0012,
        )
    )
    # Machined turret neck joining hub (0.00, 0, -0.01) up to dial_center (-0.052, 0, +0.184)
    neck_bm = bmesh.new()
    bmesh.ops.create_cone(neck_bm, cap_ends=True, cap_tris=False, segments=32, radius1=0.029, radius2=0.025, depth=0.145)
    bevel_sharp_edges(neck_bm, 30.0, 0.002, segments=2)
    box_uv_bm(neck_bm, scale=5.0)
    neck_obj = finish_mesh(neck_bm, "Frame_DialNeck", mats["obsidian"], parent=root, loc=(-0.028, 0.0, +0.032))
    neck_obj.rotation_euler = (0.0, math.radians(-28.0), 0.0)
    frame_parts.append(neck_obj)
    # Brass neck collar ring
    neck_col_bm = bmesh.new()
    bmesh.ops.create_cone(neck_col_bm, cap_ends=True, cap_tris=False, segments=36, radius1=0.034, radius2=0.034, depth=0.020)
    bevel_sharp_edges(neck_col_bm, 30.0, 0.0018, segments=2)
    box_uv_bm(neck_col_bm, scale=6.0)
    neck_col = finish_mesh(neck_col_bm, "Frame_DialNeckCollar", mats["brass"], parent=root, loc=(-0.016, 0.0, +0.004))
    neck_col.rotation_euler = (0.0, math.radians(-28.0), 0.0)
    frame_parts.append(neck_col)

    # 7. Graduated Brass Sleeve (X = +0.034 .. +0.236)
    frame_parts.append(
        build_lathe_x(
            "Frame_GraduatedSleeve",
            [
                (+0.034, 0.0345),
                (+0.040, 0.0365),
                (+0.236, 0.0365),
                (+0.240, 0.0330),
                (+0.240, 0.0200),
            ],
            mats["sleeve"],
            segs=96,
            cap_left=True,
            cap_right=True,
            cyl_uv=True,
            x_uv_range=(0.034, 0.236),
            loc=(0.0, 0.0, axis_z),
            parent=root,
        )
    )

    # 8. Fastener screws anchored strictly onto the C-frame obsidian grip inlays
    for fx, fz in ((-0.260, -0.175), (-0.044, -0.175)):
        frame_parts.append(build_hex_screw(f"Frame_BoltF_{fx:.2f}", 0.0055, 0.006, (fx, -0.020, fz), (math.pi * 0.5, 0.0, 0.0), mats["brass"], root))
        frame_parts.append(build_hex_screw(f"Frame_BoltB_{fx:.2f}", 0.0055, 0.006, (fx, +0.020, fz), (-math.pi * 0.5, 0.0, 0.0), mats["brass"], root))

    # 9. Dial Case, Bezel, Guilloché Face, Applied Indices, Domed Crystal
    dial_parts, dial_crystal = build_dial_face_and_case(mats, root, dial_center)
    frame_parts.extend(dial_parts)

    # Join static Frame parts into single Frame node (keep dial_crystal on root until unit normalization)
    frame_obj = join_objects(frame_parts, "Frame")
    frame_obj.parent = root
    dial_crystal.parent = root

    # --------------------------------------------------------------------------
    # B. GLASS_CORE (hollow thick-walled sapphire sight-glass chamber around anvil/release zone)
    # --------------------------------------------------------------------------
    # Pivot centered at (-0.179, 0.0, axis_z); spans local X = -0.065 .. +0.065
    glass_core_loc = (-0.179, 0.0, axis_z)
    gc_prof = [
        (-0.065, 0.032),
        (-0.065, 0.049),
        (-0.062, 0.052),
        (+0.062, 0.052),
        (+0.065, 0.049),
        (+0.065, 0.032),
        (+0.062, 0.030),
        (-0.062, 0.030),
        (-0.065, 0.032),
    ]
    glass_core = build_lathe_x(
        "Glass_Core",
        gc_prof,
        mats["glass"],
        segs=72,
        cap_left=False,
        cap_right=False,
        loc=glass_core_loc,
        parent=root,
    )

    # --------------------------------------------------------------------------
    # C. SPINDLE (precision ground steel shaft + carbide measuring tip + arrest collar)
    # --------------------------------------------------------------------------
    # Resting / arrested pivot at (-0.085, 0.0, axis_z)
    # Left measuring tip reaches X_world = -0.155 (clearly short of RELEASE ring at -0.212!)
    # Arrest shoulder sits at X_world = -0.028 (flush against right jaw of Arrestor!)
    spindle_loc = (-0.085, 0.0, axis_z)
    spindle = build_lathe_x(
        "Spindle",
        [
            (-0.070, 0.001),
            (-0.070, 0.0155),
            (-0.067, 0.0175),
            (+0.050, 0.0175),
            (+0.053, 0.0235),   # Arrest stop collar shoulder (hits Arrestor at X_world = -0.032)
            (+0.062, 0.0235),
            (+0.065, 0.0175),
            (+0.220, 0.0175),
        ],
        mats["steel"],
        segs=64,
        loc=spindle_loc,
        parent=root,
    )

    # --------------------------------------------------------------------------
    # D. ARRESTOR (crimson lacquer #c94b43 caliper stop block + gunmetal saddle + brass thumbscrew)
    # --------------------------------------------------------------------------
    # Pivot centered at (-0.068, 0.0, axis_z); spans X_world = -0.100 .. -0.032
    arrestor_loc = (-0.068, 0.0, axis_z)
    arr_parts: list[bpy.types.Object] = []
    # Main crimson lacquer sculpted arrestor caliper block
    arr_parts.append(build_beveled_box("Arr_Body", (0.062, 0.072, 0.082), (0.0, 0.0, 0.004), mats["crimson"], bevel=0.0045, parent=root))
    # Front obsidian clamp pocket & 2 hex fasteners
    arr_parts.append(build_beveled_box("Arr_FrontPocket", (0.038, 0.010, 0.054), (0.0, -0.034, 0.004), mats["obsidian"], bevel=0.0020, parent=root))
    arr_parts.append(build_hex_screw("Arr_ScrewTop", 0.0045, 0.005, (0.0, -0.039, +0.018), (math.pi * 0.5, 0.0, 0.0), mats["brass"], root))
    arr_parts.append(build_hex_screw("Arr_ScrewBot", 0.0045, 0.005, (0.0, -0.039, -0.010), (math.pi * 0.5, 0.0, 0.0), mats["brass"], root))
    # Lower gunmetal saddle riding on the lower steel rail
    arr_parts.append(build_beveled_box("Arr_Saddle", (0.052, 0.058, 0.026), (0.0, 0.0, -0.044), mats["obsidian"], bevel=0.0025, parent=root))
    # Right satin-steel stop jaw pad (contacts Spindle arrest collar)
    arr_parts.append(build_beveled_box("Arr_StopJaw", (0.008, 0.044, 0.046), (+0.032, 0.0, 0.002), mats["steel"], bevel=0.0015, parent=root))
    # Top champagne-brass locking collar + fluted thumbscrew (clean clearance gap under dial bezel)
    bm_ts = bmesh.new()
    bmesh.ops.create_cone(bm_ts, cap_ends=True, cap_tris=False, segments=32, radius1=0.013, radius2=0.013, depth=0.014)
    bevel_sharp_edges(bm_ts, 30.0, 0.0015, segments=2)
    box_uv_bm(bm_ts, scale=8.0)
    arr_parts.append(finish_mesh(bm_ts, "Arr_ThumbBase", mats["brass"], parent=root, loc=(0.0, 0.0, +0.044)))

    bm_tk = bmesh.new()
    bmesh.ops.create_cone(bm_tk, cap_ends=True, cap_tris=False, segments=28, radius1=0.019, radius2=0.019, depth=0.014)
    bevel_sharp_edges(bm_tk, 30.0, 0.0018, segments=2)
    box_uv_bm(bm_tk, scale=8.0)
    arr_parts.append(finish_mesh(bm_tk, "Arr_ThumbKnob", mats["brass"], parent=root, loc=(0.0, 0.0, +0.056)))

    # Shift Arr_Parts into local Arrestor origin at arrestor_loc before joining
    for p in arr_parts:
        p.parent = None
        p.location = Vector(p.location) + Vector((0.0, 0.0, 0.0))
    arrestor = join_objects(arr_parts, "Arrestor")
    # Re-center geometry around local (0,0,0) and move object to arrestor_loc
    arrestor.parent = root
    arrestor.location = arrestor_loc

    # --------------------------------------------------------------------------
    # E. THIMBLE (tapered engraved nosecone + 3D diamond knurl + ratchet stop)
    # --------------------------------------------------------------------------
    # Pivot at (+0.200, 0.0, axis_z); local X spans +0.00 .. +0.295 (world X = +0.200 .. +0.495)
    thimble_loc = (+0.200, 0.0, axis_z)
    th_parts: list[bpy.types.Object] = []

    # 1. Tapered engraved front vernier collar (local X = 0.000 .. +0.056)
    th_parts.append(
        build_lathe_x(
            "Thimble_Cone",
            [
                (0.000, 0.0375),
                (0.050, 0.0455),
                (0.056, 0.0455),
            ],
            mats["thimble"],
            segs=96,
            cap_left=True,
            cap_right=False,
            cyl_uv=True,
            x_uv_range=(0.000, 0.056),
            parent=root,
        )
    )
    # 2. Chamfered transition collar
    th_parts.append(
        build_lathe_x(
            "Thimble_CollarL",
            [(0.055, 0.0455), (0.068, 0.0470), (0.072, 0.0450)],
            mats["brass"],
            segs=96,
            parent=root,
        )
    )
    # 3. 3D Diamond-Knurled Brass Drum (local X = 0.071 .. 0.211)
    th_parts.append(build_knurled_drum("Thimble_Knurl", 0.071, 0.211, 0.0452, mats["brass"], u_cells=56, a_cells=14, depth=0.0020, parent=root))
    # 4. Rear stepped obsidian collar & brass taper (local X = 0.210 .. 0.246)
    th_parts.append(
        build_lathe_x(
            "Thimble_CollarR",
            [
                (0.210, 0.0450),
                (0.214, 0.0470),
                (0.226, 0.0455),
                (0.236, 0.0340),
                (0.246, 0.0310),
            ],
            mats["obsidian"],
            segs=72,
            parent=root,
        )
    )
    # 5. Fluted Brass Ratchet Stop + End Cap (local X = 0.246 .. 0.295)
    th_parts.append(build_fluted_ratchet("Thimble_Ratchet", 0.246, 0.282, 0.0255, mats["brass"], flutes=36, depth=0.0015, parent=root))
    th_parts.append(
        build_lathe_x(
            "Thimble_EndCap",
            [(0.281, 0.0255), (0.290, 0.0220), (0.294, 0.0140), (0.295, 0.001)],
            mats["steel"],
            segs=48,
            parent=root,
        )
    )

    thimble = join_objects(th_parts, "Thimble")
    thimble.parent = root
    thimble.location = thimble_loc

    # --------------------------------------------------------------------------
    # F. DIAL_ROTOR (skeletonized gear + lancet needle + crimson tip + jewel cap)
    # --------------------------------------------------------------------------
    dial_rotor = build_dial_rotor(mats, root, dial_center)
    # Default arrested pose: needle rotated clockwise +82 deg (pointing into crimson HELD arc)
    dial_rotor.rotation_euler = (0.0, math.radians(82.0), 0.0)

    # Center entire instrument bounding box cleanly at world origin (0, 0, 0)
    bpy.context.view_layer.update()
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bmin = Vector((float("inf"), float("inf"), float("inf")))
    bmax = Vector((-float("inf"), -float("inf"), -float("inf")))
    for obj in all_meshes:
        for c in obj.bound_box:
            pt = obj.matrix_world @ Vector(c)
            bmin = Vector(map(min, bmin, pt))
            bmax = Vector(map(max, bmax, pt))
    center_offset = (bmin + bmax) * 0.5
    max_extent = max(*(bmax - bmin))
    # Normalize unit scale so max dimension is ~1.00 m and centered at (0, 0, 0)
    scale_factor = 1.00 / max(max_extent, 1e-6)
    for child in list(root.children):
        child.location = (child.location - center_offset) * scale_factor
        child.scale = (scale_factor, scale_factor, scale_factor)
    bpy.ops.object.select_all(action="DESELECT")
    for child in list(root.children):
        child.select_set(True)
    bpy.context.view_layer.objects.active = frame_obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Parent Dial_Crystal under Frame while preserving exact world position
    dial_crystal.parent = frame_obj
    dial_crystal.location = Vector(dial_crystal.location) - Vector(frame_obj.location)

    return {
        "Instrument_Root": root,
        "Frame": frame_obj,
        "Dial_Crystal": dial_crystal,
        "Glass_Core": glass_core,
        "Spindle": spindle,
        "Arrestor": arrestor,
        "Thimble": thimble,
        "Dial_Rotor": dial_rotor,
    }


# ==============================================================================
# 5. Baked NLA Animation Clips (01_Idle_Turn, 02_Arrest, 03_Hold)
# ==============================================================================


def add_nla_clip(obj: bpy.types.Object, clip_name: str, start_frame: int, keyframes: list[tuple[int, str, object]]) -> None:
    if obj.animation_data is None:
        obj.animation_data_create()
    action = bpy.data.actions.new(f"{obj.name}__{clip_name}")
    action.use_fake_user = True
    obj.animation_data.action = action
    for frame, prop, val in keyframes:
        setattr(obj, prop, val)
        if prop in ("location", "rotation_euler", "scale"):
            for idx in range(3):
                obj.keyframe_insert(data_path=prop, frame=frame, index=idx)
        else:
            obj.keyframe_insert(data_path=prop, frame=frame)
    track = obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, start_frame, action)
    strip.name = clip_name
    obj.animation_data.action = None


def build_animations(nodes: dict[str, bpy.types.Object]) -> None:
    dial = nodes["Dial_Rotor"]
    thimble = nodes["Thimble"]
    spindle = nodes["Spindle"]
    arrestor = nodes["Arrestor"]

    dial_base_rot = dial.rotation_euler.copy()
    th_base_loc = thimble.location.copy()
    sp_base_loc = spindle.location.copy()
    arr_base_loc = arrestor.location.copy()

    # Clip 1: 01_Idle_Turn (frames 1..72, 3.0s seamless micro-inspection oscillation)
    idle_s = 1
    idle_e = 72
    add_nla_clip(
        dial,
        "01_Idle_Turn",
        idle_s,
        [
            (idle_s, "rotation_euler", (0.0, math.radians(82.0), 0.0)),
            (idle_s + 18, "rotation_euler", (0.0, math.radians(86.0), 0.0)),
            (idle_s + 36, "rotation_euler", (0.0, math.radians(78.0), 0.0)),
            (idle_s + 54, "rotation_euler", (0.0, math.radians(85.0), 0.0)),
            (idle_e, "rotation_euler", (0.0, math.radians(82.0), 0.0)),
        ],
    )
    add_nla_clip(
        thimble,
        "01_Idle_Turn",
        idle_s,
        [
            (idle_s, "rotation_euler", (0.0, 0.0, 0.0)),
            (idle_s + 24, "rotation_euler", (math.radians(-14.0), 0.0, 0.0)),
            (idle_s + 48, "rotation_euler", (math.radians(+10.0), 0.0, 0.0)),
            (idle_e, "rotation_euler", (0.0, 0.0, 0.0)),
            (idle_s, "location", th_base_loc),
            (idle_s + 24, "location", th_base_loc + Vector((+0.0012, 0.0, 0.0))),
            (idle_e, "location", th_base_loc),
        ],
    )
    add_nla_clip(
        spindle,
        "01_Idle_Turn",
        idle_s,
        [
            (idle_s, "location", sp_base_loc),
            (idle_s + 24, "location", sp_base_loc + Vector((+0.0012, 0.0, 0.0))),
            (idle_e, "location", sp_base_loc),
        ],
    )
    add_nla_clip(
        arrestor,
        "01_Idle_Turn",
        idle_s,
        [
            (idle_s, "location", arr_base_loc),
            (idle_e, "location", arr_base_loc),
        ],
    )

    # Clip 2: 02_Arrest (frames 1..72, 3.0s: spindle & thimble advance until Arrestor drops & halts them)
    ar_s = 1
    ar_m1 = 25
    ar_m2 = 49
    ar_hit = 55
    ar_e = 72
    open_dx = +0.026
    add_nla_clip(
        spindle,
        "02_Arrest",
        ar_s,
        [
            (ar_s, "location", sp_base_loc + Vector((open_dx, 0.0, 0.0))),
            (ar_m1, "location", sp_base_loc + Vector((open_dx * 0.55, 0.0, 0.0))),
            (ar_m2, "location", sp_base_loc + Vector((+0.0015, 0.0, 0.0))),
            (ar_hit, "location", sp_base_loc),
            (ar_e, "location", sp_base_loc),
        ],
    )
    add_nla_clip(
        thimble,
        "02_Arrest",
        ar_s,
        [
            (ar_s, "location", th_base_loc + Vector((open_dx, 0.0, 0.0))),
            (ar_m1, "location", th_base_loc + Vector((open_dx * 0.55, 0.0, 0.0))),
            (ar_m2, "location", th_base_loc + Vector((+0.0015, 0.0, 0.0))),
            (ar_hit, "location", th_base_loc),
            (ar_e, "location", th_base_loc),
            (ar_s, "rotation_euler", (math.radians(-360.0), 0.0, 0.0)),
            (ar_m1, "rotation_euler", (math.radians(-190.0), 0.0, 0.0)),
            (ar_m2, "rotation_euler", (math.radians(-18.0), 0.0, 0.0)),
            (ar_hit, "rotation_euler", (0.0, 0.0, 0.0)),
            (ar_e, "rotation_euler", (0.0, 0.0, 0.0)),
        ],
    )
    add_nla_clip(
        arrestor,
        "02_Arrest",
        ar_s,
        [
            (ar_s, "location", arr_base_loc + Vector((0.0, 0.0, +0.036))),
            (ar_m1, "location", arr_base_loc + Vector((0.0, 0.0, +0.034))),
            (ar_m2, "location", arr_base_loc + Vector((0.0, 0.0, +0.003))),
            (ar_hit, "location", arr_base_loc),
            (ar_e, "location", arr_base_loc),
        ],
    )
    add_nla_clip(
        dial,
        "02_Arrest",
        ar_s,
        [
            (ar_s, "rotation_euler", (0.0, math.radians(-130.0), 0.0)),
            (ar_m1, "rotation_euler", (0.0, math.radians(-20.0), 0.0)),
            (ar_m2, "rotation_euler", (0.0, math.radians(72.0), 0.0)),
            (ar_hit, "rotation_euler", (0.0, math.radians(84.5), 0.0)),
            (ar_e, "rotation_euler", (0.0, math.radians(82.0), 0.0)),
        ],
    )

    # Clip 3: 03_Hold (frames 1..48, 2.0s locked hold at Arrested state)
    h_s = 1
    h_e = 48
    add_nla_clip(spindle, "03_Hold", h_s, [(h_s, "location", sp_base_loc), (h_e, "location", sp_base_loc)])
    add_nla_clip(thimble, "03_Hold", h_s, [(h_s, "location", th_base_loc), (h_e, "location", th_base_loc), (h_s, "rotation_euler", (0.0, 0.0, 0.0)), (h_e, "rotation_euler", (0.0, 0.0, 0.0))])
    add_nla_clip(arrestor, "03_Hold", h_s, [(h_s, "location", arr_base_loc), (h_e, "location", arr_base_loc)])
    add_nla_clip(
        dial,
        "03_Hold",
        h_s,
        [
            (h_s, "rotation_euler", dial_base_rot),
            (h_s + 24, "rotation_euler", (0.0, math.radians(82.4), 0.0)),
            (h_e, "rotation_euler", dial_base_rot),
        ],
    )

    # Restore default resting pose to Arrested state (for non-animated GLB load & frame 1 stills)
    dial.rotation_euler = dial_base_rot
    thimble.location = th_base_loc
    thimble.rotation_euler = (0.0, 0.0, 0.0)
    spindle.location = sp_base_loc
    arrestor.location = arr_base_loc


# ==============================================================================
# 6. Lighting, World HDRI, Downscaled 1K HDR, Cameras & OptiX Cycles Rendering
# ==============================================================================


def setup_world_hdri(scene: bpy.types.Scene, hdri_path: Path, strength: float = 0.92, rot_deg: float = 28.0) -> bpy.types.Node:
    world = bpy.data.worlds.new("StudioObsidianWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg_env = nt.nodes.new("ShaderNodeBackground")
    bg_env.inputs["Strength"].default_value = strength

    tex = nt.nodes.new("ShaderNodeTexEnvironment")
    tex.image = load_img(hdri_path, "Linear Rec.709" if "Linear Rec.709" in [e.identifier for e in bpy.types.ColorManagedInputColorspaceSettings.bl_rna.properties["name"].enum_items] else "Raw")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rot_deg))
    coord = nt.nodes.new("ShaderNodeTexCoord")

    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bg_env.inputs["Color"])

    # Camera rays see deep calibrated obsidian #090b10 while reflections/refraction see full studio HDRI
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Color"].default_value = (0.0028, 0.0034, 0.0056, 1.0)
    bg_cam.inputs["Strength"].default_value = 1.0

    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg_env.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return bg_env


def add_studio_light(
    name: str,
    loc: tuple[float, float, float],
    target: tuple[float, float, float],
    energy: float,
    color: tuple[float, float, float],
    sx: float,
    sy: float,
    spread_deg: float = 110.0,
) -> bpy.types.Object:
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size = sx
    ld.size_y = sy
    ld.energy = energy
    ld.color = color
    ld.spread = math.radians(spread_deg)
    obj = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    obj.visible_camera = False
    return obj


def make_camera(name: str, loc: tuple[float, float, float], target: tuple[float, float, float], lens_mm: float = 62.0, fstop: float = 8.0, use_dof: bool = False, sensor_fit: str = "HORIZONTAL") -> bpy.types.Object:
    cd = bpy.data.cameras.new(name)
    cd.lens = lens_mm
    cd.sensor_width = 36.0
    cd.sensor_fit = sensor_fit
    cd.clip_start = 0.01
    cd.clip_end = 50.0
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    tgt = bpy.data.objects.new(name + "_Target", None)
    bpy.context.scene.collection.objects.link(tgt)
    tgt.location = target

    con = cam.constraints.new("TRACK_TO")
    con.target = tgt
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    if use_dof:
        cd.dof.use_dof = True
        cd.dof.focus_object = tgt
        cd.dof.aperture_fstop = fstop
    return cam


def export_1k_hdr(src_exr: Path, dst_hdr: Path) -> None:
    """Write a true linear 1024x512 Radiance .hdr (RGBE) copy of the CC0 Poly Haven EXR for Three.js PMREM."""
    HDR_DIR.mkdir(parents=True, exist_ok=True)
    img = bpy.data.images.load(str(src_exr), check_existing=False)
    img.scale(1024, 512)
    w, h = img.size[0], img.size[1]
    pix = np.asarray(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]
    # Flip vertically (Blender bottom-to-top -> Radiance -Y top-to-bottom) & clamp >= 0
    rgb = np.maximum(np.flipud(pix), 0.0)
    # Encode uncompressed Radiance RGBE
    max_c = np.max(rgb, axis=2)
    rgbe = np.zeros((h, w, 4), dtype=np.uint8)
    nz = max_c > 1e-32
    mant, exp = np.frexp(max_c[nz])
    scale = (mant * 256.0 / max_c[nz])[..., None]
    rgbe[nz, :3] = np.clip(rgb[nz] * scale, 0, 255).astype(np.uint8)
    rgbe[nz, 3] = np.clip(exp + 128, 1, 255).astype(np.uint8)
    header = f"#?RADIANCE\n# CC0 Poly Haven {src_exr.name} downscaled to 1024x512\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n".encode("ascii")
    dst_hdr.write_bytes(header + rgbe.tobytes())
    bpy.data.images.remove(img)
    print(f"HDR_1K_STATS: max={float(rgb.max()):.2f}, p50={float(np.median(rgb)):.4f}")


def init_optix_cycles(scene: bpy.types.Scene) -> dict:
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    optix = [d for d in prefs.devices if d.type == "OPTIX"]
    if not optix:
        raise RuntimeError("OPTIX GPU unavailable; refusing silent CPU fallback")
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.samples = 256
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 10
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 8.0
    scene.cycles.film_transparent_glass = True
    scene.render.fps = FPS
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.08
    return {"device": optix[0].name, "type": "OPTIX", "denoiser": "OPTIX"}


def render_still(scene: bpy.types.Scene, cam: bpy.types.Object, filepath: Path, w: int, h: int, samples: int, transparent: bool = False) -> None:
    scene.camera = cam
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.film_transparent = transparent
    scene.render.filepath = str(filepath)
    bpy.ops.render.render(write_still=True)
    if not filepath.exists() or filepath.stat().st_size == 0:
        raise RuntimeError(f"Render failed: {filepath}")


def main() -> None:
    for d in (OUT, TEX_DIR, HDR_DIR, RENDERS_DIR, EVIDENCE_DIR):
        d.mkdir(parents=True, exist_ok=True)
    if not HDRI_SRC.exists():
        raise RuntimeError(f"Missing required CC0 HDRI: {HDRI_SRC}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    gpu_info = init_optix_cycles(scene)
    print("GPU:", gpu_info)

    # 1. Downscale 1K HDR for Three.js PMREM
    export_1k_hdr(HDRI_SRC, HDR_1K_PATH)

    # 2. Generate all 1K-2K baked PBR & engraved textures
    tex_paths = generate_all_textures()

    # 3. Materials
    mats = {
        "brass": make_pbr_mat("Champagne_Brass", tex_paths["brass"]["albedo"], tex_paths["brass"]["orm"], tex_paths["brass"]["normal"], normal_strength=0.45, anisotropic=0.42),
        "obsidian": make_pbr_mat("Obsidian_Anodized", tex_paths["obsidian"]["albedo"], tex_paths["obsidian"]["orm"], tex_paths["obsidian"]["normal"], normal_strength=0.35),
        "steel": make_pbr_mat("Satin_Steel", tex_paths["steel"]["albedo"], tex_paths["steel"]["orm"], tex_paths["steel"]["normal"], normal_strength=0.30, anisotropic=0.25),
        "crimson": make_pbr_mat("Crimson_Lacquer", tex_paths["crimson"]["albedo"], tex_paths["crimson"]["orm"], None, coat_weight=0.20, coat_roughness=0.14),
        "sleeve": make_pbr_mat("Graduated_Sleeve", tex_paths["sleeve"]["albedo"], tex_paths["sleeve"]["orm"], tex_paths["sleeve"]["normal"], normal_strength=0.75, anisotropic=0.35),
        "thimble": make_pbr_mat("Graduated_Thimble", tex_paths["thimble"]["albedo"], tex_paths["thimble"]["orm"], tex_paths["thimble"]["normal"], normal_strength=0.75, anisotropic=0.35),
        "dial": make_pbr_mat("Guilloche_Dial", tex_paths["dial"]["albedo"], tex_paths["dial"]["orm"], tex_paths["dial"]["normal"], normal_strength=0.80, coat_weight=0.10, coat_roughness=0.15),
        "plaque": make_pbr_mat("Specimen_Plaque", tex_paths["plaque"]["albedo"], tex_paths["plaque"]["orm"], tex_paths["plaque"]["normal"], normal_strength=0.65),
        "release_ring": make_pbr_mat("Release_Datum_Ring", tex_paths["release_ring"]["albedo"], None, None, rough_default=0.38, metal_default=0.35),
        "glass": make_glass_mat("Sapphire_Glass_Core", tint=(0.97, 0.99, 1.0), ior=1.49, roughness=0.012, thickness=0.036, attenuation_color=(0.88, 0.96, 1.0), density=1.0),
    }

    # 4. Build precision geometry & animations
    nodes = build_instrument(mats)
    build_animations(nodes)

    # 5. Studio lighting & HDRI world
    bg_env = setup_world_hdri(scene, HDRI_SRC, strength=0.92, rot_deg=26.0)
    light_strip_top = add_studio_light("Key_OverheadStrip", (-0.35, -1.55, +1.35), (0.0, 0.0, 0.0), 46.0, (1.0, 0.96, 0.90), 2.1, 0.45, spread_deg=95.0)
    light_fill_left = add_studio_light("Fill_LeftBroad", (-1.85, -0.78, +0.20), (-0.1, 0.0, 0.0), 15.0, (0.92, 0.96, 1.0), 1.4, 1.2, spread_deg=110.0)
    light_rim_right = add_studio_light("Rim_CoolRight", (+1.45, +0.95, +0.55), (0.15, 0.0, 0.0), 34.0, (0.85, 0.92, 1.0), 0.55, 1.7, spread_deg=85.0)
    light_dial = add_studio_light("Accent_DialGuilloche", (+0.32, -1.25, +0.64), (-0.05, 0.0, +0.18), 16.0, (1.0, 0.95, 0.88), 0.65, 0.55, spread_deg=70.0)

    # 6. Calibrated Cameras (Blender Z-up)
    # 3/4 hero desktop: fills ~86% of 2880x1800 height cleanly with zero edge clipping
    cam_hero = make_camera("Cam_Hero_Desktop", (0.40, -2.14, 0.22), (0.00, 0.00, 0.00), lens_mm=52.0, sensor_fit="HORIZONTAL")
    # Portrait mobile (1170x2532): calibrated horizontal FOV so full 1.0m instrument fills ~88% width with clean margins
    cam_portrait = make_camera("Cam_Hero_Portrait", (0.46, -1.46, 0.22), (0.00, 0.00, 0.00), lens_mm=50.0, sensor_fit="HORIZONTAL")
    # Macro close-up of Dial lower arc + Glass_Core + Crimson Arrestor + Spindle stop
    cam_macro = make_camera("Cam_Macro_DialArrestor", (0.12, -0.92, 0.14), (-0.14, -0.02, 0.08), lens_mm=62.0, fstop=5.6, use_dof=True, sensor_fit="HORIZONTAL")

    # 7. Save packed .blend source
    scene.frame_start = 1
    scene.frame_end = 208
    scene.frame_set(1)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

    # 8. Export Web-ready GLB (Meshopt + WebP) & Uncompressed Debug GLB
    # Hide lights/cameras except export cameras if needed; export_lights=False
    base_export = {
        "export_format": "GLB",
        "export_yup": True,
        "export_apply": True,
        "export_animations": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_nla_strips": True,
        "export_optimize_animation_size": True,
        "export_materials": "EXPORT",
        "export_cameras": True,
        "export_lights": False,
        "export_shared_accessors": True,
    }
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_WEB_PATH),
        export_image_format="WEBP",
        export_image_quality=88,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        **base_export,
    )
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_DEBUG_PATH),
        export_image_format="AUTO",
        export_meshopt_compression_enable=False,
        export_draco_mesh_compression_enable=False,
        **base_export,
    )

    # 9. Render 5 Cycles OptiX GPU AgX Stills (one at a time, adaptive_threshold=0.02)
    render_still(scene, cam_hero, RENDERS_DIR / "hero-desktop.png", 2880, 1800, samples=256, transparent=False)
    render_still(scene, cam_portrait, RENDERS_DIR / "hero-portrait.png", 1170, 2532, samples=256, transparent=False)
    render_still(scene, cam_macro, RENDERS_DIR / "macro-dial-arrestor.png", 2400, 1600, samples=320, transparent=False)
    render_still(scene, cam_hero, RENDERS_DIR / "hero-transparent.png", 2880, 1800, samples=256, transparent=True)

    # Amber raking-light variant: low grazing 2550K amber key from left-front + dim cool silhouette rim
    bg_env.inputs["Strength"].default_value = 0.14
    light_strip_top.data.energy = 0.0
    light_fill_left.data.energy = 2.0
    light_dial.data.energy = 0.0
    light_rim_right.data.energy = 12.0
    light_amber = add_studio_light("Key_AmberRaking", (-1.65, -0.42, +0.10), (-0.02, 0.0, 0.02), 145.0, (1.0, 0.48, 0.10), 0.28, 1.10, spread_deg=55.0)
    render_still(scene, cam_hero, RENDERS_DIR / "hero-amber-raking.png", 2880, 1800, samples=256, transparent=False)
    bpy.data.objects.remove(light_amber)

    print("BUILD_COMPLETE")
    print("WEB_GLB_BYTES:", GLB_WEB_PATH.stat().st_size)
    print("DEBUG_GLB_BYTES:", GLB_DEBUG_PATH.stat().st_size)


if __name__ == "__main__":
    main()
