# Artwork V5.2 Shot Plan — The Suspended Estate (Continuous 9.0s Cinematic Motion)

- **Canvas & Timing:** `216 frames` @ `24.0 fps` (`9.00 seconds`), single continuous camera + scene transform trajectory (no timed still swaps or cross-dissolved stills).
- **Render Targets:**
  - Preview: `960×540` @ `32` Cycles OptiX samples (`frames/preview_desktop/`), optional portrait `432×768` (`frames/preview_mobile/`).
  - Final Web-Ready: `1920×1080` @ `96` Cycles OptiX samples (`frames/final_desktop/`) + `780×1386` portrait (`frames/final_mobile/`), encoded cleanly to H.264 `.mp4` (`+faststart`, `yuv420p`, muted `-an`) and VP9 `.webm`.
- **Source Continuity:** Inherits `artwork-v4/lib_v4.py` and `artwork-v5.1/direction-b/build_v51.py` materials, geometry, and lighting discipline (AgX High Contrast, `exposure=-0.28`, crisp `ObsidianSurveyBase`, `ArchitecturalTravertineV51`, and deep ruby `ArrestorCrimsonV51`).

## Six Continuous Motion Beats

| Beat | Frames | Time (`s`) | Camera & Lens Motion | Physical 3D Scene Transforms & Lighting |
| :--- | :--- | :--- | :--- | :--- |
| **1. Foundation** | `1–34` | `0.00–1.42` | Low raking close-up (`(2.65, -5.65, 0.90)` → `(0.40, -8.30, 1.55)`), `68mm → 54mm`, `f/3.2` | `Stratum_02` rests compressed near foundation piers (`Z=0.84`), `Stratum_03` roof lowered (`Z=4.20`), tension wires scaled `0.627`, `EscrowTrench` datum beam warms (`0.35 → 1.25`). |
| **2. Assembly** | `35–82` | `1.42–3.42` | Wide architectural sweep (`(-7.60, -12.40, 3.15)`), `44mm`, `f/4.5` | `Stratum_02_LivingVolume` lifts smoothly along brass/chrome cables (`Z: 0.84 → 1.85`); `Stratum_03_RoofAssembly` ascends (`Z: 4.20 → 6.25`); wires and top turnbuckles extend in lockstep (`scale.z: 0.627 → 1.006`). |
| **3. Verification** | `83–124` | `3.42–5.17` | Slow front-glazing push (`(3.40, -8.10, 3.45)`), target on smoked walnut interior (`(-0.90, 0.35, 2.70)`), `54mm`, `f/3.6` | `InteriorPendantGlow` (`35W → 320W`) and `InteriorWallWash` (`20W → 220W`) illuminate authored travertine, oak stairs, credenza, and lounge chair through anti-reflective glazing without clipping. |
| **4. Mechanical Hold** | `125–156` | `5.17–6.50` | Tight diagonal convergence on `PolicyArrestor_Micrometer` (`(7.45, -7.55, 5.65)` → `(6.75, -6.95, 5.42)`), `66mm`, `f/3.2` | `CrimsonCollar` and `ArrestorBridge` descend along twin steel guide shafts (`Z: +0.36 → +0.18`), `_LockGear` rotates `-135°`, micrometer knob turns `-270°`, **halting cleanly** with the `0.52m` physical air gap open above `_ReceiverRing`. `PolicyHoldBeamV51` wafer fires (`0.08 → 1.45 → 1.10`). |
| **5. Hero Settle** | `157–190` | `6.50–7.92` | Arcs back to canonical V5.1 `CamDesktop` (`(11.6, -20.2, 7.2)`), target `(0.0, -0.1, 3.25)`, `50mm`, `shift_x=-0.12`, `f/5.6` | Architectural strata resting in full suspended equilibrium; crimson hold beam steady at `1.10`, arrestor visibly locked in non-release hold. |
| **6. Workspace Handoff** | `191–216` | `7.92–9.00` | Gentle vertical ascent (`(11.6, -20.2, 7.2)` → `(11.3, -18.5, 9.5)`), `48mm`, `shift_x=-0.12` | Calm elevated overview preserving negative space on upper/left graphite canvas for the live HTML hero headline, `$615.00` cure breakdown, and Closing Control workspace handoff CTA. |

## Reduced-Motion & Accessibility Contract

- When `prefers-reduced-motion: reduce` is active (or before rendered MP4/WebM files are present on disk), `index.html` presents the high-resolution static V5.1 clean architectural renders (`../artwork-v5.1/direction-b/hero-desktop-clean.png` on desktop, `hero-mobile-clean.png` on mobile) with immediate access to all controls, compliance ledger totals, and workspace handoff.
- Video playback starts muted (`muted`, `-an` audio-free streams), never autoplays sound, and provides keyboard-accessible `Pause / Play`, `Replay`, and `Skip to settled hero` buttons.
- Mobile viewports (`<= 820px`) decouple copy and artwork using CSS Grid stacking so headline lines never overlap the roof ridge.
