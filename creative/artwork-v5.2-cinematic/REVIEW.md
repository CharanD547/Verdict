# Artwork V5.2 Verification & Audit Review

**Task ID:** `ag-mortgage-cinematic-20261202a`  
**Audit Date (UTC):** `2026-12-02T00:24:38Z`  
**Owner Scope:** `artwork-v5.2-cinematic/` (isolated from `artwork-v4/`, `artwork-v5/`, `artwork-v5.1/`, `visual-prototypes/workspace-final-20261201/`, and `mortgage-backend/`).

## Verified Checks (Observed Directly in Sandbox)

1. **Python Syntax & CLI Verification (`python -B`):**
   - `blender/build_v52_motion.py` (`484` lines, `29,408` bytes): `ast.parse` passed (`syntax_ok: true`).
   - `blender/encode_v52.py` (`207` lines, `6,964` bytes): `ast.parse` passed (`syntax_ok: true`) and `--help` succeeded confirming `--mode`, `--variant`, `--fps`, `--expected-frames`, `--ffmpeg`, and `--since-iso`.
2. **PowerShell Operator Runner Syntax:**
   - `run_v52.ps1` (`3,952` bytes): `[System.Management.Automation.Language.Parser]::ParseFile` passed (`PS_PARSE_OK`, 0 syntax errors).
3. **Headless Chrome Layout & Responsive Verification (`Chrome 1440×900`, `512×980` mobile breakpoint, `prefers-reduced-motion: reduce`):**
   - **Desktop (`1440×900`, `1,016,081` bytes PNG):** Headline `"Suspended equity, held until human approval."` renders cleanly inside left dark studio canvas without touching zinc roof edge; beat chip `6. Handoff` active cleanly in settled static fallback; ledger card displays `+$615.00` TRID cure (`+$495.00` Box A + `+$120.00` 10% excess), separate `-$495.00` finance-charge understatement (`APR 7.1163% → 7.1288%`), `HUMAN AUTH REQUIRED`, `Funding: NEVER AVAILABLE`, and explicit CTA `Open Closing Control Workspace →` (`../visual-prototypes/workspace-final-20261201/index.html?loan=M-495&view=proposal`).
   - **Mobile Responsive Stacking (`<= 820px`, inspected via `512×980` uncropped mobile breakpoint + cropped `390×844`/`390×1100` captures):** Decoupled Flexbox column order (`masthead` → `hero-copy` → `media-stage` (`aspect-ratio: 16 / 10`) → `motion-toolbar` → `ledger-footer`) eliminates the V5.1 `hero-mobile.png` copy/roof collision. Windows headless Chrome enforces a `512px` minimum desktop DIP window width even with `--window-size=390,844` (resulting in right-cropped `--screenshot` PNGs when requesting `390px`), whereas uncropped `512×980` confirms full-width card boundaries, compact `HUMAN AUTH REQUIRED` pill, 2×3 beat grid, and full-width workspace handoff buttons.
   - **Reduced Motion (`--force-prefers-reduced-motion`):** Verified `data-motion-state="reduced"`, `motionStatusLive` reporting `"Reduced motion active · static V5.1 architectural hold"`, static V5.1 poster image visible, `<video>` hidden.
   - **Domain Integrity Checks (`--dump-dom`):** Confirmed `+$615.00`, `+$495.00`, `+$120.00`, `-$495.00`, `7.1163% → 7.1288%`, `HUMAN AUTH REQUIRED`, `NEVER AVAILABLE`, relative handoff URL, and absence of older `$1,261` / `$800.00` regression fixture.

## Sandbox Blockers (Not Run in Sandbox — Requires Operator Execution)

1. **Blender Cycles OptiX Render (`run_v52.ps1 -Preview` / `-IncludeMobile`):** External Blender binary (`C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe`) is outside sandbox filesystem permissions (`UnauthorizedAccessException: Access is denied`), and sandbox `run_command` denies creating binary outputs under `projects\mortgage`. Therefore `blender/suspended-estate-v52.blend` and rendered PNG sequences (`renders/preview_*`, `renders/final_*`) have **not** been executed yet.
2. **FFmpeg MP4 / WebM Encoding (`blender/encode_v52.py`):** `ffmpeg` is not available on the default sandbox `PATH`, so `media/suspended-estate-*.mp4`, `.webm`, and `media/media-manifest.json` have **not** been generated yet. Once the operator runs `.\run_v52.ps1 -Preview` (or `.\run_v52.ps1 -IncludeMobile`) from a standard host PowerShell session outside the sandbox, `index.html` / `cinematic.js` automatically detects and plays the generated `9.0s` muted H.264/VP9 streams.
