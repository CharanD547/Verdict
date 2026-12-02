# Artwork V5.2 — Continuous 3D Cinematic & Responsive Landing Transition

Isolated local milestone in `artwork-v5.2-cinematic/` preserving `artwork-v4/`, `artwork-v5/`, `artwork-v5.1/`, `visual-prototypes/workspace-final-20261201/`, and `mortgage-backend/`.

## What Changed Over V5.1

1. **Mobile Copy / Roof Overlap Eliminated via Responsive HTML Layout:** `artwork-v5.1/direction-b/hero-mobile.png` had fixed `.copy-block` headline text colliding with the dark standing-seam zinc roof edge. `artwork-v5.2-cinematic/cinematic.css` decouples header/copy/artwork/controls/ledger on narrow screens (`<= 820px`) using CSS Grid/Flex stacking so headlines sit above a bounded architectural frame (`clamp(238px, 34vh, 290px)`), leaving zero overlap against the roof ridge or arrestor caliper.
2. **True 9.0s Continuous 3D Motion Rig (`216 frames @ 24fps`):** `blender/build_v52_motion.py` animates both camera trajectory (`loc`, `target`, `focus`, `lens`, `shift_x/y`, `fstop`) AND physical 3D scene transforms (`Stratum_02_LivingVolume` & `Stratum_03_RoofAssembly` vertical assembly separation, synchronized tension wire scaling + top turnbuckle tracking, interior light ramps, `PolicyArrestor_Micrometer` collar/gear arrest stopping short of the brass receiver ring, and `PolicyHoldBeamV51` activation).
3. **Checked Operator Pipeline (`run_v52.ps1` + `blender/encode_v52.py`):** Supports `-Preview` (`960×540 @ 32 samples`) and final (`1920×1080 @ 96 samples`, optional `-IncludeMobile` portrait `780×1386`), passes `--python-exit-code 1` to Blender, encodes audio-free (`-an`) H.264 `.mp4` + VP9 `.webm`, and checks output timestamp freshness, byte size, and `ffprobe` codec metadata into `media/media-manifest.json`.
4. **Accessible Player & Workspace Handoff:** `index.html` + `cinematic.js` play muted continuous MP4/WebM streams when rendered, respect `prefers-reduced-motion: reduce` with clean V5.1 static hero posters, provide keyboard-accessible beat markers, Pause/Play, Replay, Skip to settled hero, preserve `$495.00` + `$120.00` = `$615.00` cure breakdown and separate `-$495.00` finance-charge understatement (`APR 7.1163% → 7.1288%`), keep `Funding: NEVER AVAILABLE`, and link cleanly into `../visual-prototypes/workspace-final-20261201/index.html`.

## Operator Render & Encode Commands

From `C:\Users\tld\DevOS\projects\mortgage\artwork-v5.2-cinematic`:

```powershell
# 1. Fast low-resolution preview pass (960x540 @ 32 samples, 216 frames)
.\run_v52.ps1 -Preview

# 2. Final web-ready pass (desktop 1920x1080 + mobile 780x1386 @ 96 samples)
.\run_v52.ps1 -IncludeMobile

# 3. Re-encode existing fresh frames only
.\run_v52.ps1 -Stage Encode -IncludeMobile
```

See [SHOT-PLAN.md](SHOT-PLAN.md) for beat timestamps and [REVIEW.md](REVIEW.md) for sandbox vs operator verification status.
