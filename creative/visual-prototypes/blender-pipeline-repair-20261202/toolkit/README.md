# Headless Blender Render Toolkit (`toolkit/`)

Reusable, fail-loud headless Blender rendering, QA, contact sheet, and video encoding utilities.

## Components

### 1. `blender_env.ps1` / `blender_env.py`
Locates portable/system Blender (`$env:BLENDER_EXE`, `C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe`, or `PATH`), prints version, verifies Cycles GPU (`OPTIX` or `CUDA`) inside `--background --factory-startup`, and fails non-zero instead of silently falling back to CPU or `NONE`. Also exports `verify_and_configure_gpu(...)` and `validate_scene_cameras(...)` (detects invalid `TRACK_TO` constraints such as `TRACK_NEGATIVE_Z + UP_Z` and verifies center-ray intersection).

```powershell
.\toolkit\blender_env.ps1 -Require optix -ReceiptPath .\toolkit\env-check-receipt.json
```

### 2. `render_job.py`
Headless wrapper rendering a `.blend`, camera, and frame or frame range to an output directory with explicit Cycles settings, strict OptiX/GPU + camera validation, per-frame render timing, `.blend` SHA-256, and per-frame Rec.709 mean luminance in a JSON receipt (`render-receipt.json`).

```powershell
uv run --with pillow python .\toolkit\render_job.py `
  --blend .\v52-render\suspended-estate-v52.blend `
  --camera CamMotionDesktop `
  --start-frame 1 --end-frame 216 `
  --out-dir .\v52-render\frames `
  --width 1920 --height 1080 --samples 48 --adaptive-threshold 0.03 --denoise --denoiser OPTIX
```

### 3. `qa_frames.py`
Validates PNG stills or sequences using Pillow (`uv run --with pillow`) with an automatic pure-stdlib PNG decoder fallback. Flags:
- Missing frames over `--start-frame .. --end-frame`
- Corrupt / empty PNGs
- Frame-size mismatches (`--expected-width/--expected-height` or majority size)
- Black frames (`mean_luminance < 5.0` and `max_channel <= 32`) & blank uniform frames (`stddev_luminance < 2.0`)
- Overexposed / clipped frames (`mean_luminance > 240.0` or fraction of pixels `>= 253` exceeding `0.25`)

Exits `0` on pass, `2` on QA failures, `1` on invocation errors.

```powershell
uv run --with pillow python .\toolkit\qa_frames.py .\v52-render\frames --start-frame 1 --end-frame 216 --expected-width 1920 --expected-height 1080 --out .\v52-render\qa-report.json
```

### 4. `contact_sheet.py`
Builds a labeled grid contact sheet PNG (`uv run --with pillow`) annotating each tile with frame name and mean luminance.

```powershell
uv run --with pillow python .\toolkit\contact_sheet.py --input-dir .\v52-render\frames --out .\v52-render\contact-sheet.png --cols 6 --max-frames 24
```

### 5. `encode.ps1`
Uses system `ffmpeg` and `ffprobe` to encode a PNG sequence to muted web-ready MP4 (`libx264`, `yuv420p`, default `CRF 18`, `+faststart`) and WebM (`libvpx-vp9`, `yuv420p`, default `CRF 28`, `-b:v 0`), validates zero audio streams and codec metadata via `ffprobe`, and emits `<OutPrefix>-encode-manifest.json`.

```powershell
.\toolkit\encode.ps1 -InputDir .\v52-render\frames -OutPrefix .\v52-render\suspended-estate-desktop -Fps 24 -ExpectedFrames 216 -CrfMp4 18
```
