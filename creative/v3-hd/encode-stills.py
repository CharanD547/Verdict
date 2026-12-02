"""Encode browser delivery stills while retaining the original Blender PNGs."""
from pathlib import Path

from PIL import Image

media = Path(__file__).resolve().parent / "media"
for source, target in (("hero","hero"), ("hero-occluder","hero-occluder"), ("story-01","macro")):
    with Image.open(media / f"{source}.png") as image:
        image.save(media / f"{target}.webp", quality=95, method=6)
