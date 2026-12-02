# Black Render Diagnosis (`blender-production-20261202a`)

## Summary / Root Cause

The black stills (`hero-full-width.png`, `hero-portrait.png`, `hero-portrait-camera.png`, `hold-full-width.png`, `hold-portrait.png`, `macro-full-width.png`) and all 48 frames in `motion/frames/` rendered nearly black (`mean_luminance_rec709 = 2.379`, `RGB ≈ (1, 2, 5)`, `max = 6/255`) because **`make_camera()` in `build_production.py` (lines 160–164) configured a mathematically invalid `TRACK_TO` constraint**:

```python
constraint = camera.constraints.new("TRACK_TO")
constraint.target = target_obj
constraint.track_axis = "TRACK_NEGATIVE_Z"
constraint.up_axis = "UP_Z"   # <-- BUG: collinear with TRACK_NEGATIVE_Z!
```

In Blender's `TrackToConstraint`, both `track_axis` and `up_axis` specify **local object axes** of the camera:
- A Blender camera looks down local `-Z` (`TRACK_NEGATIVE_Z`) and has local `+Y` as vertical image-up (`UP_Y`, as used correctly in `artwork-v4/lib_v4.py`).
- Setting `track_axis = "TRACK_NEGATIVE_Z"` together with `up_axis = "UP_Z"` asks Blender to align opposite axes of the same local Z axis with two independent world directions, which is collinear/singular.
- Blender marks `constraint.is_valid = False` on all four newly created cameras (`Camera_Hero_ThreeQuarter`, `Camera_Portrait`, `Camera_Macro`, `Camera_Top`), leaves their world rotation at identity `(0, 0, 0)`, and points every camera straight down world `-Z` `(0.0, 0.0, -1.0)`.

### Why each output behaved as it did

1. **`Camera_Hero_ThreeQuarter`, `Camera_Portrait`, `Camera_Macro` (full-width):** Placed off-axis at `(4.507, -5.740, 3.670)`, `(3.560, -6.372, 3.354)`, and `(1.294, -1.267, 0.550)` while `StudioTable` was hidden/unlinked. Pointing straight down `-Z` missed the `~3.15m × 3.16m` instrument centered at `(-0.070, 0.098, 0.135)` (`scene.ray_cast` = no hit), capturing only the dark `StudioWorld.001` background tint `(0.006, 0.008, 0.012)` tone-mapped by `AgX - High Contrast` (`exposure = -0.22`) to `RGB ≈ (1, 2, 5)`.
2. **`macro-portrait.png` (`lum = 5.502`, `max = 255`):** `Camera_Macro` also pointed straight down `-Z` from `(1.294, -1.267, 0.550)`. Because `sensor_fit = "HORIZONTAL"` gives a much taller vertical FOV at `900×1600` than at `1600×1000`, the top-left corner of the vertical portrait frustum grazed the corner of `Pod_03_HazardIns` while the rest of the frame remained void.
3. **`top-full-width.png` (`lum = 41.372`, `max = 255`):** `Camera_Top` also had `is_valid = False`, so it also pointed straight down `-Z`. Because it happened to sit directly above the instrument center at `(-0.070, 0.098, 7.394)`, pointing straight down `-Z` happened to frame the instrument.
4. **Why it went undetected:** No camera `constraint.is_valid` check, no center-ray hit check, and no pixel/luminance QA check ran after rendering (as noted in `DEFECTS.md`, no visual inspection was performed).

*(Ruled-out hypotheses verified directly in `mortgage-closing-instrument-production.blend`: Cycles OptiX RTX 5090 was active; lights had nonzero energies 42–520 W and `hide_render=False`; HDRI world strength was `0.42`; `film_transparent=False`; exposure was `-0.22`; `CamDesktop` and `CamMobile` from V4 still had valid `UP_Y` constraints and hit `ExhibitionSapphire`.)*

## Luminance Measurement Table (`blender-production-20261202a/_renders/`)

Measured with Pillow (`luminance = 0.2126*R + 0.7152*G + 0.0722*B` in 0–255 sRGB):

| File | Resolution | Mean RGB | StdDev RGB | Mean Luminance | Min / Max | Status |
| --- | ---: | --- | --- | ---: | ---: | --- |
| `hero-full-width.png` | 1600×900 | `(1.116, 2.512, 4.782)` | `(0.415, 0.500, 0.435)` | `2.3788` | `0 / 6` | BLACK (missed geometry) |
| `hero-portrait-camera.png` | 390×844 | `(1.115, 2.512, 4.782)` | `(0.414, 0.500, 0.435)` | `2.3790` | `0 / 6` | BLACK (missed geometry) |
| `hero-portrait.png` | 900×1600 | `(1.115, 2.512, 4.782)` | `(0.415, 0.500, 0.435)` | `2.3792` | `0 / 6` | BLACK (missed geometry) |
| `hold-full-width.png` | 1600×900 | `(1.116, 2.512, 4.782)` | `(0.415, 0.500, 0.435)` | `2.3788` | `0 / 6` | BLACK (missed geometry) |
| `hold-portrait.png` | 900×1600 | `(1.115, 2.512, 4.782)` | `(0.415, 0.500, 0.435)` | `2.3792` | `0 / 6` | BLACK (missed geometry) |
| `macro-full-width.png` | 1600×1000 | `(1.115, 2.512, 4.782)` | `(0.415, 0.500, 0.435)` | `2.3787` | `0 / 6` | BLACK (missed geometry) |
| `macro-portrait.png` | 900×1600 | `(5.322, 5.376, 7.276)` | `(18.764, 14.692, 13.728)` | `5.5017` | `0 / 255` | CLIPPED CORNER ONLY |
| `top-full-width.png` | 1600×900 | `(42.599, 41.096, 40.490)` | `(69.276, 65.770, 62.791)` | `41.3719` | `0 / 255` | OK (above center) |

Additionally, all **48/48** frames in `blender-production-20261202a/motion/frames/` (rendered via `Camera_Hero_ThreeQuarter`) measured `mean_luminance_rec709 = 2.3789`, `max = 6`.

## Minimal Proof Reproduction (`repro_black_render.py`)

Opened `mortgage-closing-instrument-production.blend` read-only and rendered `Camera_Hero_ThreeQuarter` (`800×450 @ 32 samples`, OptiX) before and after changing **only** `constraint.up_axis`:

| Pass | `up_axis` | `is_valid` | `forward_world` | Center Ray Hit | Output PNG | Mean Luminance | Max |
| --- | --- | --- | --- | --- | --- | ---: | ---: |
| Before | `UP_Z` | `False` | `(0.0, 0.0, -1.0)` | `False` (`None`) | `repro-before-up_z.png` | `2.3790` | `6` |
| After | `UP_Y` | `True` | `(-0.5569, 0.7105, -0.4302)` | `True` (`ExhibitionSapphire`) | `repro-after-up_y.png` | `26.4365` | `255` |

See `luminance-table.json` and `repro-result.json` for full machine-readable measurements.
