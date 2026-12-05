# Round 8 · cinematic homepage candidate

`index.html` is a public Verdict homepage candidate that explains the product, its audience
and how to start **before** any artwork appears. The three films sit below that explanation and
are labelled as pre-rendered context, not live 3D inside the product.

## Films

| Film | Duration | Frames | Render | File |
| --- | --- | --- | --- | --- |
| C01 Physical reconciliation | 8.00 s | 192 @ 24 fps | 800×450, 6 samples + denoise | `media/c01.mp4` (707 KB) |
| C02 Structural integrity | 8.00 s | 192 @ 24 fps | 800×450, 6 samples + denoise | `media/c02.mp4` (1.15 MB) |
| C03 Precision examination | 8.00 s | 192 @ 24 fps | 800×450, 6 samples + denoise | `media/c03.mp4` |

Sources: `tools/cine_r8.py` (scene builders, `--mode diag` for keyframes, `--mode seq` for the
sequence), `var/cine/r8/<scene>/` (diag stills, frames, preview, receipt). Materials use the
ambientCG CC0 PBR sets and the Poly Haven CC0 studio HDRI already in the repository.

## What each sequence does

- **C01** — two records arrive from opposite sides, settle into a brass tray, their figures become
  dimensional type, and the $120.00 shortfall lands as a physical card. Camera dollies from wide
  to the figures.
- **C02** — steel columns, beams, a brace and a keystone assemble into a load-bearing frame; a
  conflicting component arrives late, stops short, and the frame is left visibly held. The verdict
  type only enters after the hold exists.
- **C03** — a machined loupe racks over the record; the disclosed 615.00 and recorded 495.00
  separate under macro framing.

## Page behaviour

- Autoplay is muted, one film at a time, only when `prefers-reduced-motion` is not `reduce`.
- `prefers-reduced-motion: reduce` shows the settled still instead of the video, and disables
  transitions.
- Every film has explicit Play / Replay controls, reachable by keyboard, with an `aria-label`.
- No request leaves the page origin; fonts are system fonts; no trackers.

## Captures

`shots/desktop.png` 1440×900, `shots/wide.png` 1280×800, `shots/tablet.png` 768×1024,
`shots/mobile.png` 390×844 — generated with `tools/lab_shots.py` (iframe at exact viewport, then
1:1 crop), verified with `ffprobe`.

## Known weaknesses

- Sequences render at 800×450 with 6 samples: these are motion previews, not final masters.
- C01's paper is lit high-key and reads near-white; C02's steel is reflective enough to clip on the key.
- C03's loupe leaves frame before the final beat, so the last seconds are figures only.
- No Three.js interactive scene: the round's films are pre-rendered, and the operational workspace
  never depends on them.
