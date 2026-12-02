# Provenance & Asset Accounting (`blender-pipeline-repair-20261202`)

All inputs from existing directories were accessed **read-only**. Zero existing files outside `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\blender-pipeline-repair-20261202\` were modified, overwritten, or deleted. No assets were downloaded, no paid tools were used, and no system/global configuration or git state was altered.

## Read-Only Source Inputs

| Source | Path (under `C:\Users\tld\DevOS\projects\mortgage\`) | License / Origin | Use |
| --- | --- | --- | --- |
| V4 Cycles utilities & CC0 assets | `artwork-v4/lib_v4.py`, `artwork-v4/assets-cc0/` | Project authored + ambientCG (CC0 1.0) + Poly Haven (CC0 1.0) | Read-only PBR maps, HDRIs (`monochrome_studio_01_2k.exr`, `photo_studio_loft_hall_2k.exr`), and 6 GLTF furniture models |
| V4 base instrument scene | `artwork-v4/direction-a/closing-engine-v4.blend` | Project authored | Read-only input to `build_production_fixed.py` (`sha256: 99afdbf8a7d39dde5d65c3e4862a3a030041120fdc47b0bf0644bec830f39631`) |
| V5.1 arrestor & studio builders | `artwork-v5.1/direction-b/build_v51.py` | Project authored | Imported read-only by `build_v52_motion_copy.py` |
| V5.2 cinematic builder | `artwork-v5.2-cinematic/blender/build_v52_motion.py` | Project authored | Copied & repaired inside `v52-render/build_v52_motion_copy.py` |
| Production pass script & blend | `visual-prototypes/blender-production-20261202a/{build_production.py,mortgage-closing-instrument-production.blend,_renders/*}` | Project authored | Read-only forensic inspection, luminance measurement, minimal repro, and fixed re-render |

## Runtime Tools Used (Local On-Disk)

- **Blender:** `C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe` (`Blender 5.2.5 LTS`, Cycles `OPTIX` on `NVIDIA GeForce RTX 5090 Laptop GPU`)
- **Python / Pillow:** `python` (`Python 3.13`) and `uv run --with pillow` (for `qa_frames.py` / `contact_sheet.py`; `qa_frames.py` also includes a pure-stdlib PNG fallback)
- **Video Encoding:** System `ffmpeg` and `ffprobe` (`Gyan.FFmpeg` Winget installation on local `PATH`)

## Output Artifacts Created (Exclusively in This Folder)

- `toolkit/`: `blender_env.py`, `blender_env.ps1`, `render_job.py`, `qa_frames.py`, `contact_sheet.py`, `encode.ps1`, `env-check-receipt.json`, `README.md`
- `diagnosis/`: `repro_black_render.py`, `repro-before-up_z.png`, `repro-after-up_y.png`, `repro-result.json`, `luminance-table.json`, `README.md`
- `production-rerender/`: `build_production_fixed.py`, `mortgage-closing-instrument-fixed.blend`, `_renders/*.png` (8 stills), `contact-sheet-stills.png`, `rerender-receipt.json`, `qa-report.json`, `README.md`
- `v52-render/`: `build_v52_motion_copy.py`, `suspended-estate-v52.blend`, `frames/frame_0001..0216.png`, `contact-sheet.png`, `suspended-estate-desktop.mp4`, `suspended-estate-desktop.webm`, `suspended-estate-desktop-encode-manifest.json`, `render-receipt.json`, `qa-report.json`
- `README.md`, `PROVENANCE.md`
