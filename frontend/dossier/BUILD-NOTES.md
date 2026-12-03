# BUILD NOTES — Mortgage Closing Control Plane (`kimi-closing-engine`)

Verdict serves this dossier at `/dossier/` and links it to the live `/workspace/`.
The default intro uses the desktop or mobile 30 fps render of the original scene
in `assets/film/`. Reduced motion uses the matching settled still. The Three.js
scene remains available at `/dossier/?live`. Regenerate the clips and stills
with `tools/render_dossier_film.py` from the repository root. The following
notes describe the original prototype.

## 1. Architecture & zero-build stack
- Static ES modules. No bundler, no runtime CDN. Vendored: `vendor/three` (r185), `vendor/lenis`. Fonts in `fonts/`, HDRI in `assets/hdri/`, synthetic data in `data/`.
- **Hero = the loan dossier** (the user rejected the micrometer: it had no link to the product).
  - `src/hero-dossier.js` (`ClosingDossierScene`): a closed obsidian-and-leather closing package on a dark stage. Boards are extruded geometry with creased normals, brass corner caps, hairline frames, an embossed ridge, spine straps and a latch. Five paper sections (BORROWER, PROPERTY, UNDERWRITING REVIEW, COMPLIANCE, CLOSING) each have a brass-edged tab divider. The cover is a hinge pivot that swings open. Lighting is AgX tone mapping, a CC0 EXR environment, a key light with shadows, cool rim lights, and an amber raking SpotLight plus an additive sheen shader on the cover.
  - `src/dossier-textures.js`: every texture is generated in code (paper fibre canvas, leather normal map, brushed brass, felt, ink, the crimson HELD stamp, the route slip). Page painters draw final values only. Text is clamped to a minimum of 42 texture px, so 3D text projects to ≥11px.
  - Pointer tilts the dossier (±0.16 rad yaw, 0.07 pitch). Scroll adds a lean and a page z-explode. The film itself is a deterministic 9.0s timeline, `setFilmTime(t)`.
  - `src/film-controller.js`: 9.0s, five beats. Closed dossier with the top bar only → cover opens and sections slide out in order → compliance close-up, with the rows landing by alpha only → CLOSING route inked (LE v1 → CD v2 → HELD → Cure $615 → REVIEW_READY → READY_FOR_EXTERNAL_REVIEW) → the HELD stamp is replaced by the "Awaiting authorization" slip, with the headline and next-action card → exits. Reduced motion, `?still=1` and any `#hash` deep link jump straight to the settled, opened dossier.
  - Adaptive texture resolution is chosen from projected size. On viewports ≤860px the camera crops to the active section instead of shrinking the dossier.
- `src/route-section.js`, `src/timeline-section.js`, `src/backdrop.js`: proof route, stats, version timeline (STALE as a break), audit journal, counterparty footer (unchanged from the previous round).
- **Workspace (`workspace/`)**: unchanged. Tokenised workspace ported from Combo A, `release_allowed=false`, no release control, `loan-demo-001` shows "Awaiting authorization".
- The `?hero=` toggle and the micrometer code path are removed from the shipped page. They remain only as an unlinked record in `archive/micrometer-hero/`. The Blender pack was never modified.

## 2. Dossier content (synthetic product facts only)
Borrower "Maya K. Lin" (no contact details); property ref `SYN-PROP-0495` (no address). UNDERWRITING REVIEW: DTI 40.00% → 43.43% vs the 43% demo threshold, labelled REVIEW FLAG and not an approval. COMPLIANCE: Box A $495.00 zero-tolerance breach, $120.00 10% bucket excess, $615.00 lender cure held, separate $495.00 finance-charge understatement never netted, APR 7.1163% → 7.1288%. CLOSING: LE v1 → CD v2 → v2 HELD → v3 REVIEW_READY, intent_hash `8a18a8fd7bbb…49caa8af`, expiry `2026-12-03T18:00:00Z`, approver != proposer. Counterparties: Harborline (insurer, "Awaiting evidence") and Keystone (title, "Executed"). No approve/release control anywhere.

## 3. Audited sources & licences

| Source / asset | Status | Licence | Notes |
|---|---|---|---|
| KIMI GRIDO1 (`combos/KIMI/`) | Structure and quality benchmark only | No licence file | No KIMI asset or code copied. |
| Dossier geometry and all textures | Original, generated in code | Project-original | No stock imagery, no photos of people or houses, no downloaded models. |
| Three.js 0.185.0 (`vendor/three/`) | Used | MIT | `vendor/three/LICENSE`. |
| Lenis 1.3.26 (`vendor/lenis/`) | Used | MIT | `vendor/lenis/LICENSE`. |
| Poly Haven `studio_small_09_2k.exr` | Used (already on disk) | CC0-1.0 | `assets/hdri/SOURCE.json`. |
| Cormorant Garamond, Inter, IBM Plex Mono | Used | SIL OFL 1.1 | `fonts/OFL-LICENSES.txt`. |
| Combo A workspace and `verify_receipt.py` | Adapted | Internal project code | Not edited in place. |
| Blender micrometer pack, micrometer hero code | Not in the shipped path | n/a | Archive only, in `archive/micrometer-hero/`. |
| Qalib | Skipped | NOT CLEARED | Per spec. |

## 4. Verification summary (last run)
- `tools/record_film.py`: both viewports (1440×900, 390×844), beats 0.5, 1.5, 2.5, 3.0, 4.0, 5.0, 6.6, 7.0, 8.0s and settled. It writes the contact sheets, before/after sheets and both MP4s. Audit result: `errors: []`.
  - 0 transient figure strings (the film is sampled every 0.1s and every figure string must belong to the final set).
  - 0 DOM text over any figure, 0 DOM text over the object silhouette, 0 DOM text <11px, 0 'Blocked' on the flagship, 0 horizontal overflow, 0 console errors.
  - Smallest projected 3D text: 12.05px on desktop and 11.86px on mobile.
  - Reduced motion settles at t=9. The `#route` deep link does not replay the film.
- `tools/selftest_scans.py`: the negative controls trip the figure-overlap, small-font and Blocked scans. Pointer tilt and scroll-open are confirmed to move the dossier.
- `tools/verify_ui.py`: `passed: true`, 0 failures, 0 console errors.
- `tools/verify_receipt.py`: VERIFIED on the real receipt, FAILED when tampered.
