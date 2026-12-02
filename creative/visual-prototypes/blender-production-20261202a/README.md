# mortgage-blender-production-20261202a

Isolated dedicated Blender production pass. **Concrete asset, not UI, not production, not accepted.** Only this output directory was written; original V4/V5.2/round-1 sources read-only. No downloads/installs/paid usage/permissions/Git/push/deployment/delegation/secrets.

## Assets

- `mortgage-closing-instrument-production.blend` (packed `.blend`, real Cycles OptiX output)
- `mortgage-closing-instrument-web.glb` (single web-ready GLB, **5,542,252 bytes**, `EXT_meshopt_compression`, Y-up; no stone table; named roles; 4 named clips). `EXT_meshopt_compression` viewers need Meshopt decoder; `KHR_texture_transform` + KHR materials are standard; no custom shader.
- `build_production.py` (reproducible source; reads local originals read-only; output only here)
- `preview.html` (compact independent inspection; no external viewer; actual stills + native video + links). `python -m http.server 4182 --bind 127.0.0.1 --directory ...` then `/preview.html`.
- `_renders/`: `hero-full-width`, `hero-portrait`, `hero-portrait-camera`, `top-full-width`, `macro-full-width`, `macro-portrait`, `hold-full-width`, `hold-portrait` PNG. Full width + portrait.
- `motion/motion-evidence.mp4`, `motion/frames/frame_0001..0048.png`, `motion/motion-metrics.json`, `motion/video-metadata.json`. 48 rendered frames; 24fps; 2 sec; 960×540; no audio; no perpetual spin/repeated drop; settles.
- `threejs-camera.json` exact calibrated `THREE.PerspectiveCamera` `position`, `target`, `up`, `fov`, `aspect`, `near/far`, fullWidth + portrait; measured world bounds. `node-roles.json`, `technical-checks.json`, `render-settings.json`.
- `PROVENANCE.json`, `PROVENANCE.md`, `artifact-manifest.json`, `artifact-hashes.json`, `blender-production-result.json`, `execution-receipt.json`.

## Four named clips

`01_Converge` frames 1–24: separated scoped lender CD/title/insurance evidence -> inward; `02_Align_Check` 25–48 tolerance/comparison; `03_Arrest_Drop` 49–72 physical discrepancy arrest; `04_Human_Gate_Hold` 73–96 independent human hold/settled (empty hold track after export; no funding/approval animation). Source 96 frames @24fps. `Chamber_HumanGate` separate; `Deadbolt_FundingLock` severed; `Bar_PolicyArrestor` + `Wafer_OpticalStop` red physical stop. `Pod_01_LenderCD`, `Pod_02_TitleEscrow`, `Pod_03_HazardIns`, `Ring_ArbiterAperture`, `Gear_ToleranceIndex`, `Base_DatumPlinth`, `EvidencePath_01_LenderCD`, `EvidencePath_02_TitleEscrow`, `EvidencePath_03_HazardIns`. Existing V4 326-mesh professional instrument + conservative bevels; not primitive slabs. Original sources untouched.

## Factual synthetic M-495 (not production/funding)

`$495.00 Box A + $120.00 10% excess = $615.00 cure held`; **separate `$495.00` finance-charge understatement**; `APR 7.1163% -> 7.1288%`; `PENDING_REVIEW`; independent human `APPROVE/REJECT`; `expected_version`, `intent_hash`, `Idempotency-Key`; `release_allowed=false`; `HUMAN AUTH REQUIRED`; `FUNDING NEVER AVAILABLE`; no payment/disclosure delivery/funding; no real title/insurance; no older fee-regression fixture. This asset adds no factual claims to FRMS/Calibrated Ledger.

## Render / GPU

Blender `5.2.5 LTS`, `CYCLES`, `GPU` `OPTIX`, RTX 5090 Laptop (24463 MiB, driver 592.02 measured), no CPU fallback/permission bypass, OptiX denoising, `AgX - High Contrast`, exposure `-0.22`, seed 495. Stills 128 samples; macro 160; hold 128; motion 48. Existing local CC0/PolyHaven textures + studio HDRI packed. Nonblocking `HIPEW` warning not OptiX; `Material.use_nodes` deprecation. See `execution-receipt.json`. No `90+`/visual acceptance; no independent visual judgment; current model cannot inspect images. Technical checks are actual file/glTF/render measurements. Independent visual + factual review required. Shortcomings `DEFECTS.md`.
