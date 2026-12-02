# Closing Control — Visual Prototype Review (Specimen M-495)

**Status:** Stopped at visual selection gate (not integrated into production).  
**Workspace Root:** `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\`

---

## 1. Comparative Matrix

| Dimension | Direction A: Instrument Console | Direction B: Architectural Closing Folio | Direction C: Closing Assembly |
| --- | --- | --- | --- |
| **Composition** | Fixed 3-zone console (`100dvh`): top telemetry rail, left 5-station rail, center stage + dial, right calibration bay. | Split obsidian header + horizontal Roman chapter tabs (`I–V`) over a 2-column cream vellum folio (`1.45fr : 1fr`). | Spatial 6-node dependency stage + active view pane (`1.55fr`) paired with a contextual right-hand node/decision inspector (`360px`). |
| **Typography** | `HostGrotesk` display + `JBMono` tabular-nums rails + `InterLocal` operational text. | `InstrumentSerif` (roman & italic) headings + `HostGrotesk` tabs + `JBMono` ledger figures. | `HostGrotesk` + `InstrumentSerif Italic` mast accent + `JBMono` coordinate nodes. |
| **Color & Material** | Graphite (`#0a0c0e`), blue-grey chassis (`#18212b`), warm brass (`#c9b590`), cream (`#f0ede6`), calibrated red arrestor (`#e34837`). | Dark obsidian header (`#0d1116`), archival paper (`#f4efe6` / `#eae3d4`), slate blueprint (`#2c4257`), bronze (`#6e5020`), vermilion seal (`#a82418`). | Slate-blue assembly bench (`#0b1016` / `#121a23`), steel rails (`#3a4f66`), brass conduits, red arrestor boundary. |
| **Data Hierarchy** | Persistent right calibration bay keeps `$615.00` cure, `$495.00` FC, `APR 7.1163% → 7.1288%`, and `NEVER AVAILABLE` funding anchored across all 5 views. | Persistent right marginalia pairs financial summary with an architectural datum elevation diagram. | Persistent contextual inspector updates dynamically per selected spatial node while preserving the `$615.00` boundary below. |
| **State Clarity** | Concentric SVG dial maps `HELD`, `COLLECTING`, `READY` sectors and engages/retracts the mechanical arrestor pawl on Human Approval. | Four horizontal strata with bronze datum rods distinguish `Title & Escrow (COLLECTING)` from `Hazard (READY)` and `Arbiter (HELD)`. | Live SVG dependency conduits connect upstream parties → `04 Arbiter` → `05 Human` → severed `06 Funding (NEVER AVAILABLE)`. |
| **Interaction** | Working 5-station tabs, keyboard `ArrowUp/Down/Left/Right`, loan-scoped `Offline / AI · M-495` toggle, `Title` sandbox toggle, `Proposal v4` drafting, attestation-gated Human Approval, `Reset`. | Identical deterministic state engine (`shared/closing-state.js`) with Roman chapter tabs, inline ledger selection, draft revision, and attestation gate. | Interactive 6-node spatial buttons (`aria-pressed`), dependency focus jumps, ledger selection, proposal drafting, and attestation gate. |
| **Mobile (`390×844`)** | **Best mobile ergonomics:** `100dvh` locked shell (`scrollHeight: 844`), bottom 5-station bar, 1-tap `Cure $615` calibration drawer. Zero long vertical stack. | Clean wrapped Roman chapter tabs + 1-line summary strip, but right marginalia stacks vertically (`scrollHeight: 1770`). | Spatial conduits collapse into a clean 2×3 node grid (`scrollHeight: 1911`), pushing the inspector further down the scroll. |
| **Performance Risks** | Very low: zero third-party JS/CSS frameworks, inline state-derived SVG (`<10 KB`), local `woff2` fonts, `document-settled.png` loaded lazily on Audit tab only. | Very low: lightweight paper surface + inline datum SVG; `document-settled.png` loaded on Audit tab only. | Low: loads `v3-performance/media/section-40.webp` (148 KB) in inspector; spatial positioning uses simple absolute nodes on desktop and CSS grid on mobile. |

---

## 2. Browser Verification Evidence (`1440×900` & `390×844`)

Verified in installed Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`, `--headless=new`) with `allow-file-access-from-files`, `prefers-reduced-motion: reduce` media check, and programmatic DOM/contrast/keyboard audit (`evidence/browser-audit.json`):

- **Comparison Index (`index.html`)**: `1440×900` (`overflow: false`, `scrollWidth: 1425`, `fontsLoaded: 6`, `brokenImages: []`, `errors: []`); `390×844` (`overflow: false`, `scrollWidth: 375`).
- **Direction A (`direction-a/index.html`)**:
  - Desktop `1440×900`: `overflow: false`, `scrollWidth: 1440`, `scrollHeight: 900`, `minContrastSample: 8.88:1`, `keyboardArrowOk: true`, `errors: []`.
  - Mobile `390×844`: `overflow: false`, `scrollWidth: 390`, `scrollHeight: 844`, `minContrastSample: 9.24:1`, `keyboardArrowOk: true`, `errors: []`.
- **Direction B (`direction-b/index.html`)**:
  - Desktop `1440×900`: `overflow: false`, `scrollWidth: 1440`, `scrollHeight: 900`, `minContrastSample: 8.25:1`, `keyboardArrowOk: true`, `errors: []`.
  - Mobile `390×844`: `overflow: false`, `scrollWidth: 375`, `scrollHeight: 1770`, `minContrastSample: 8.25:1`, `keyboardArrowOk: true`, `errors: []`.
- **Direction C (`direction-c/index.html`)**:
  - Desktop `1440×900`: `overflow: false`, `scrollWidth: 1440`, `scrollHeight: 900`, `minContrastSample: 9.63:1`, `keyboardArrowOk: true`, `errors: []`.
  - Mobile `390×844`: `overflow: false`, `scrollWidth: 375`, `scrollHeight: 1911`, `minContrastSample: 9.63:1`, `keyboardArrowOk: true`, `errors: []`.
- **Functional State Checks (all 3 directions):** `disabledBeforeAttest: true` (Human Approval buttons blocked until checkbox attestation), `hasProposalV4: true`, `hasApprovedGate: true`, `hasFundingNeverAvailable: true`, `hasRegressionNote: true` (`$1,261.00 → $800.00` explicitly excluded from M-495 `$615.00` cure).
- **Captured Visual Artifacts (11 PNGs inspected):** Located in `C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots\` (`compare-desktop.png`, `compare-mobile.png`, `dir-a-desktop.png`, `dir-a-desktop-proposal.png`, `dir-a-mobile.png`, `dir-b-desktop.png`, `dir-b-desktop-compliance.png`, `dir-b-mobile.png`, `dir-c-desktop.png`, `dir-c-desktop-orchestration.png`, `dir-c-mobile.png`).

---

## 3. Recommended Direction & Integration Path

**Recommendation:** Select **Direction A — Instrument Console** as the primary production shell for Closing Control, and selectively adopt **Direction C's 6-node spatial dependency map** inside Direction A's `03 Orchestration` station.

**Evidence for Selection:**
1. **Only `844px`-locked mobile architecture (`scrollHeight: 844` vs `1770` / `1911`):** Direction A eliminates vertical card stacking on phones via its fixed bottom 5-station bar and 1-tap `Cure $615` calibration drawer.
2. **Direct V3 Performance visual lineage:** Warm brass, obsidian graphite, blue-grey chassis rails, cream `tabular-nums` figures, and calibrated crimson arrestor match `v3-performance/media/hero.webp` without forcing an abrupt theme shift when transitioning from the hero instrument into operational Closing Control.
3. **Unambiguous invariant visibility:** The docked right Calibration Bay keeps `$615.00` (`$495.00 + $120.00`), separate `$495.00` Finance Charge understatement, `APR 7.1163% → 7.1288%`, `Proposal v3`, `Human Approval` status, and `Funding: NEVER AVAILABLE` continuously visible without intrusive toasts.

**Concrete Integration Path (Post-Selection Gate):**
1. Map Direction A's `station-rail` + `telemetry-rail` + `calibration-bay` tokens and CSS layout into the production Closing Control shell, preserving existing semantic state keys (`COLLECTING`, `HELD`, `READY`, `UNAVAILABLE`).
2. Bind `shared/closing-state.js` selectors to the real backend DTOs once `mortgage-backend` M5 endpoints stabilize (keeping loan-scoped `Offline / AI` mode and `fundingAvailable: false` invariant enforced server-side and client-side).
3. Embed `ClosingDiagrams.renderConsoleDialSvg` in Dashboard and `ClosingDiagrams.renderAssemblyConduitsSvg` (Direction C's spatial node view) in Orchestration so users get both tolerance calibration and dependency topology.

---

## 4. Exact Output Paths & Source Provenance

### Output Files Created (all isolated under `visual-prototypes/workspace-20261201/`)
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\index.html`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\compare.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\shared\fonts.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\shared\closing-state.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\shared\diagrams.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\direction-a\index.html`, `console.css`, `console.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\direction-b\index.html`, `folio.css`, `folio.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\direction-c\index.html`, `assembly.css`, `assembly.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\evidence\README.md`, `evidence\browser-audit.json`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\REVIEW.md`

### Reused Source & FRMS Provenance (Unchanged)
- **Fonts (SIL OFL 1.1):** `artwork-v4/fonts/HostGrotesk-Latin.woff2`, `instrument-serif.woff2`, `instrument-serif-italic.woff2`, `Inter.woff2`, `JetBrainsMono-Regular.woff2`, `JetBrainsMono-Bold.woff2` (see `artwork-v4/fonts/ThreeUI-FONT-LICENSES.md`).
- **Media:** `v3-performance/media/hero.webp`, `v3-performance/media/section-40.webp`, `assets/document-settled.png`.
- **Scenario & Regression Fixture:** `README.md`, `PROVENANCE.md`, `v3-performance/index.html`, `artwork-v4/PROVENANCE.md`, `artwork-v4/REFERENCE-COMPARISON.md`.

### Limitations
- `C:\Users\tld\DevOS\projects\mortgage-backend` is outside this session's sandbox read boundary (`Access is denied`), so live M5 backend screenshots and source files were not read and no workspace restrictions were bypassed.
- Loopback TCP sockets (`127.0.0.1`) are restricted inside this terminal sandbox (`WinError 10013`), so Chrome verification ran directly against `file://` URLs with `--allow-file-access-from-files`; PNG screenshots were saved in the persisted session scratch directory because `run_command` has read-only permissions on the mortgage directory while `write_file` wrote all HTML/CSS/JS/JSON/MD deliverables cleanly inside `visual-prototypes/workspace-20261201/`.
