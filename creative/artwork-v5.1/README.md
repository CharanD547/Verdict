# Artwork V5.1 · Targeted Polish & Preview Motion Prototype

Isolated V5.1 package improving V5 (`artwork-v5/direction-b/`) based on actual V5 render inspection:

1. **Blender Lighting & Arrestor Polish (`direction-b/build_v51.py`):**
   - Hides area lights from camera/reflections (`visible_camera = False`) to eliminate white light-card artifacts seen in `storyboard-02` and `storyboard-04`.
   - Balances interior pendant/wall wash (`320W`/`220W`) and lowers travertine/rug albedo with `exposure = -0.28` to eliminate clipped white floor highlights.
   - Replaces pink/coral arrestor bloom with deep anodized ruby-crimson `(0.38, 0.018, 0.014)` and subtle optical wafer (`strength = 1.1`), positioned proud of the corner glazing channel `(4.14, -3.10, 4.92)`.
   - Tightens `CamMobile` framing (`lens_mm = 43.0`, `shift_y = -0.04`) to eliminate the excessive vertical black gap above the bottom readout.
2. **Accessible HTML Typography, CTAs & 6-Beat Motion Preview (`index.html`, `v51.css`, `v51.js`):**
   - Clean artwork stays pure; typography, `$615.00` cure hierarchy, separate `$495.00` Finance Charge understatement, shortened `HUMAN AUTH REQUIRED` mobile badge, working CTAs (`Inspect the exception ↗` + `Play preview motion`), and 6-beat motion timeline (`direction-b/SHOT-PLAN.md`) live in accessible HTML/CSS/JS with a `prefers-reduced-motion: reduce` static alternative.
3. **Unified Operator Runner (`run_v51.ps1`):**
   - Separates Stage 1 (Blender render) and Stage 2 (Playwright hero composition) with explicit `$LASTEXITCODE` and file existence checks.
