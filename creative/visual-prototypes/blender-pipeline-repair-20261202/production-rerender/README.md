# Production Still Re-Render (`production-rerender/`)

Fixed copy of `blender-production-20261202a/build_production.py` (`build_production_fixed.py`) executed on Blender `5.2.5 LTS` (Cycles GPU `OPTIX`, NVIDIA GeForce RTX 5090 Laptop GPU, `AgX - High Contrast`, `exposure = -0.22`).

## Fixes Applied

1. `make_camera_fixed()`: replaced invalid `TRACK_TO` `up_axis = "UP_Z"` (collinear with `TRACK_NEGATIVE_Z`) with `up_axis = "UP_Y"`.
2. `Camera_Top`: added `-0.001` Y offset so `TRACK_TO` `UP_Y` avoids overhead zenith gimbal lock.
3. Integrated `toolkit/blender_env.py` strict OptiX GPU verification and pre-render `validate_scene_cameras()` (`is_valid == True` and center ray hit confirmed on all 4 cameras).

## Re-Rendered Stills (`_renders/`) & QA Measurements

All 8 stills passed `toolkit/qa_frames.py` (`black=0`, `blank=0`, `clipped=0`, `errors=0`):

| Still | Camera | Size | Frame / Samples | Render Time | Mean Luminance | Clipped Frac |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `hero-full-width.png` | `Camera_Hero_ThreeQuarter` | 1600×900 | f96 / 128 | 1.98 s | `25.8835` | `0.0091` |
| `hero-portrait.png` | `Camera_Hero_ThreeQuarter` | 900×1600 | f96 / 128 | 1.46 s | `9.9804` | `0.0030` |
| `hero-portrait-camera.png` | `Camera_Portrait` | 390×844 | f96 / 128 | 0.90 s | `8.9067` | `0.0013` |
| `top-full-width.png` | `Camera_Top` | 1600×900 | f96 / 128 | 2.81 s | `41.3707` | `0.0053` |
| `macro-full-width.png` | `Camera_Macro` | 1600×1000 | f72 / 160 | 7.29 s | `159.3843` | `0.0981` |
| `macro-portrait.png` | `Camera_Macro` | 900×1600 | f72 / 160 | 6.44 s | `126.0114` | `0.0481` |
| `hold-full-width.png` | `Camera_Hero_ThreeQuarter` | 1600×900 | f96 / 128 | 2.25 s | `25.8836` | `0.0091` |
| `hold-portrait.png` | `Camera_Hero_ThreeQuarter` | 900×1600 | f96 / 128 | 1.65 s | `9.9804` | `0.0030` |

## Visual Quality Inspection Notes (Observed Directly)

After fixing the `TRACK_TO` constraint bug so the cameras actually point at the instrument, visual inspection of all 8 stills + `contact-sheet-stills.png` shows the following remaining quality issues inherited from `build_production.py`:

1. **Severely under-filled portrait framing (`hero-portrait.png`, `hero-portrait-camera.png`):** Because `sensor_fit = "HORIZONTAL"` is used on tall `9:16` / `390:844` aspect ratios at ~7.2–8.1 m distance with `52–55 mm` lenses, the flat instrument (`size ≈ 3.14 × 3.16 × 0.27 m`) occupies only ~15% of vertical frame height as a thin horizontal sliver, leaving >80% empty black background above and below (`lum = 8.9–10.0`). Needs `sensor_fit = "VERTICAL"`, closer distance, or higher camera elevation.
2. **Cropped outer edges in `top-full-width.png`:** Top edge clips the outer rails of `Pod_01_LenderCD` (`12 o'clock`) and bottom edge clips the lower `SkeletonWing` rim (`6 o'clock`). Needs ~15% wider framing (`lens ≈ 42 mm` or higher `Z`).
3. **Highlight blow-out & salmon-pink color wash in macro renders (`macro-full-width.png`, `macro-portrait.png`):** `Ring_ArbiterAperture` brushed steel and sled surfaces clip (`9.81%` pixels `>= 253` in `macro-full-width.png`), and the `PolicyLaser` / `CrimsonGateAccent` light (`42 W`) tone-maps to salmon-pink rather than deep ruby crimson; `macro-full-width.png` also crops the lower-right micrometer knurl.
4. **Floating / disconnected `EvidencePath_01..03` curves & ungrounded void:** The three procedural Bezier tubes hover in mid-air above the wings and extend past the pods rather than terminating cleanly between carriages and the central ring. Unlinking `StudioTable` without adding a matte pedestal/floor leaves no contact shadow beneath the plinth.
5. **Misnamed light & redundant `hold-*` stills:** `build_production.py` renamed the light `CrimsonGateAccent` to `Bar_PolicyArrestor` (so `Bar_PolicyArrestor` is a `LIGHT`, not a mesh), and `hold-full-width.png` / `hold-portrait.png` render the exact same camera/frame (`96`) as `hero-full-width.png` / `hero-portrait.png`.
