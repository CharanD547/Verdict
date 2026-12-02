# COMBO A — Closing Instrument · Build Notes

> **Output directory:** `C:\Users\tld\DevOS\projects\mortgage\combos\a-closing-instrument\`
> **Architecture:** Film-first homepage (`index.html`, D20 rule) + zero-build static ES-module operational workspace (`workspace/`) + dark `#090b10` control plane + abrupt `#f7f4ee` Archival Parchment audit receipt. All data synthetic; `release_allowed=false` always.

---

## 1. Sources & Licence Table (Honest Audit)

No paid/Pro tiers, no account sign-ups, no credentials entered, and no global config mutations (`claude mcp add`, `/plugin`, global npm) were executed.

| # | Spec Source | Actually Fetched? | How Used (Code/Asset vs. Pattern) | Licence Found (Exact URL / Text Observed) |
| --- | --- | --- | --- | --- |
| 1 | **Scrolltide — NAÏADE + Fluxora** (`scrolltide.co/free`, `github.com/scrolltide/ai-studio-skill`) | **Yes** (`scrolltide.co/free`, `/terms`, GitHub `LICENSE`, `house-style.md`, `patterns/film.md`, `library/naiade.md`, `library/fluxora.md`). Note `/free/naiade` returned 404. | **Pattern-inspired** (progressive stacked cards in Beat 3, amber raking light & italic serif word-break in Beat 4, progress-driven film state). Zero remote Scrolltide R2 images/videos copied. | Skill docs/patterns: **MIT License** (`Copyright (c) 2026 Scrolltide`, `scrolltide/ai-studio-skill/LICENSE`). Template builds (`naiade.md`, `fluxora.md`): `Copyright (c) 2026 Scrolltide. All rights reserved` (unlimited personal/client sites; no template resale). |
| 2 | **ScrollHaus — Morphos** (`scrollhaus.ai`, `/templates/morphos/`, `/terms`, `/template-licence/`) | **Yes** (public listing, `/templates/morphos/`, `/terms`, `/template-licence/`). Source ZIP gated behind sign-in; **skipped auth**. | **Pattern-inspired only** — wrote original deterministic additive-blended converging particle system (`lighter` composite mode) in `film.js` for Beat 2. Zero ScrollHaus code/assets used. | **NOT VERIFIED** (`/template-licence/` rendered generic marketing directory copy without an explicit OSS or commercial licence text). |
| 3 | **freedesignmd — Champagne Foundry** (`freedesignmd.com/systems`, `/system/champagne-foundry.md`, `/pattern/app-shell.md`, `/about`) | **Yes** (note `/systems/champagne-foundry` 404'd; public spec lives at `/system/champagne-foundry.md`). | **Used tokens & DESIGN.md spec** — saved adapted spec as `DESIGN.md`; adopted `--gold-foil` brushed brass palette, Cormorant Garamond + IBM Plex Mono typography, 1px hairline rules, and `app-shell` sidebar/topbar grid in `tokens.css` & `workspace/`. | **MIT License** (`"Every system is open source and MIT licensed"` on `freedesignmd.com/systems` and `freedesignmd.com/about`). |
| 4 | **Devault — Editorial Ledger** (`devault.design/design-md/footer-cta/editorial-ledger--f12bb2a5`, `/terms`) | **Yes** (full design-md page + `/terms`). | **Token/palette reference only** per `BUILD-SPEC.md` §A.2 (`#090b10` Abyssal Void, `#f7f4ee` Archival Parchment, `#e3ded5` rules, `#121212` ebony ink, `#c94b43` Terracotta Flame, value-contrast without shadows). Authored all CSS independently; copied no demo text. | **NOT VERIFIED** as open source (`devault.design/terms` §07 grants personal non-exclusive revocable reference licence; §08 prohibits scraping/republishing; no MIT/Apache grant on spec page). |
| 5 | **VibePrompt — Approvals Queue & Data Table** (`vibeprompts.dev/dashboards/dashboards-approvals-queue-with-detail-drawer/`, `.../dashboards-data-table-with-toolbar/`) | **Yes** (both prompt specs + `sitemap.xml`; `/terms` 404'd). | **Pattern-inspired only** — built original vanilla static JS/CSS two-pane approvals queue + slide-over detail drawer + searchable sortable data table with status filter chips (`workspace/js/views.js`). | **NOT VERIFIED** (`/terms` returned 404; no licence file listed in `sitemap.xml`). |
| 6 | **ThreeUI Community — Engraved Certificate & Diagnostics Panel** (`github.com/MengTo/threeui`) | **Yes** (`LICENSE`, `kinetic-lathe-certificate.html`, `diagnostics-panel.html`, npm metadata). | **Code-ported in vanilla JS** (`workspace/js/instruments.js`): pure Canvas 2D guilloché lathe rosette (`r = R + A*sin(n*theta)`) & isometric compliance strata panel with reduced-motion handling. | **MIT License** (`Copyright (c) 2026 Meng To`, `github.com/MengTo/threeui/blob/main/LICENSE`). |
| 7 | **Magic UI — Animated Beam** (`magicui.design/r/animated-beam.json`, `github.com/magicuidesign/magicui`) | **Yes** (`LICENSE.md` + `r/animated-beam.json`). | **Pattern-adapted** — SVG curved `<path>` + animated `linearGradient` beam (`Evidence → Check → Authorization → Receipt`) implemented in vanilla SVG/CSS (`index.html`, `film.css`), pausing cleanly under `prefers-reduced-motion`. | **MIT License** (`Copyright (c) Magic UI`, `magicuidesign/magicui/blob/main/LICENSE.md`). |
| 8 | **React Bits — CountUp & Status Mark** (`reactbits.dev`, `github.com/DavidHDev/react-bits`) | **Yes** (`LICENSE.md`, `CountUp.tsx`, git tree). Note: `"Status Mark"` does **not** exist in the `react-bits` repo tree. | **CountUp pattern-adapted for film hero ONLY** (`film.js`, integer-cents interpolation, skipped under reduced motion, never used in ledger). Built bespoke 7-state geometric square **Status Marks** in `tokens.css` & `workspace/js/money.js`. | **MIT + Commons Clause License Condition v1.0** (`Copyright (c) 2026 David Haz`, `DavidHDev/react-bits/blob/main/LICENSE.md`). |
| 9 | **dithercn — Charts** (`dithercn.dev`, `/r/dither-core.json`, `/r/bar-chart.json`, `github.com/opencoredev/dithercn`) | **Yes** (`LICENSE`, `dither-core.json`, `bar-chart.json`, `progress-bar.md`). | **Code-ported in vanilla JS** (`workspace/js/dither.js`): `BAYER_4` 4×4 matrix & SVG `<pattern>` ordered-dither bars for TRID tolerance buckets and DTI `40.00% → 43.43%` chart. Texture kept off numeric text. | **MIT License** (`Copyright (c) 2026 Leo / Shadcn Labs`, `opencoredev/dithercn/blob/main/LICENSE`). |
| + | **Local Typography (`fonts/`)** | **Yes** (Latin WOFF2 subsets downloaded directly from Google Fonts CSS2 API). | **Bundled locally** (`Cormorant Garamond` 500/600 normal & italic, `Inter` 400/500/600, `IBM Plex Mono` 400/500) so zero external runtime font dependencies are needed. | **SIL Open Font License 1.1** (`fonts/OFL-LICENSES.txt`). |

---

## 2. How to Run & Verify

```powershell
# 1. Serve the self-contained build locally (port 8101; stop server when done)
cd C:\Users\tld\DevOS\projects\mortgage\combos\a-closing-instrument
python -m http.server 8101
# Open http://127.0.0.1:8101/             (Homepage film "The Closing Engine")
# Open http://127.0.0.1:8101/workspace/   (Operational workspace, D20 no-replay)

# 2. Verify exported SHA-256 hash-chained receipt (stdlib Python only)
python tools/verify_receipt.py data/audit-receipt-loan-demo-001.json

# 3. Record homepage film MP4 (Chrome + Playwright + ffmpeg)
uv run --with playwright python tools/record_film.py --base http://127.0.0.1:8101

# 4. Run full Playwright UI, responsive, reduced-motion, and governance checks
uv run --with playwright python tools/verify_ui.py --base http://127.0.0.1:8101
```

---

## 3. Build Speed & Re-Skinning Notes

- **Copy / download steps:** 10 direct static asset/doc fetches (9 CSS/spec/MIT repo lookups + 9 local Latin `.woff2` files downloaded once via script into `fonts/`). Zero `node_modules`, zero bundler config, zero Tailwind compile step, and zero framework build overhead.
- **Re-skinning effort:** Moderate-to-low. Because the workspace runs as plain static ES modules (`workspace/js/*.js`) and a shared token stylesheet (`tokens.css`), React/Tailwind JSX examples from VibePrompt, Magic UI, ThreeUI, and dithercn were cleanly re-expressed in ~1,700 lines of zero-build vanilla HTML/CSS/Canvas/SVG while preserving exact mathematical algorithms (`BAYER_4` matrix, guilloché rosette polar curve, WebCrypto SHA-256 matching Python stdlib).

---

## 4. Proposed Rubric Scores (1–5 Scale)

1. **Film impact: 4 / 5** — Lands immediately in Frame 1 (`SPECIMEN M-495`, machined brass micrometer dial, crimson arrestor) and progresses through 5 legible beats to `$495.00 + $120.00 = $615.00`; Canvas 2D precision instrument is super crisp, though a pre-rendered Blender Cycles pass (as in V5.2) would add deeper physical reflections.
2. **Ledger legibility: 5 / 5** — `$495.00`, `$120.00`, `$615.00`, separate `$495.00` understatement, `APR 7.1163% → 7.1288%`, `DTI 40.00% → 43.43%`, and 64-char `intent_hash` are tabular `IBM Plex Mono`, zero animation in ledger, verified readable at `1440×900` and `390×844` in both dark void (`#090b10`) and light parchment (`#f7f4ee`).
3. **State clarity: 5 / 5** — All 7 states (`Observed`, `Proposed`, `Awaiting evidence`, `Awaiting authorization`, `Blocked`, `Authorized`, `Executed`) use distinct square geometric marks + text labels; Scenario C displays plain-text `"Blocked — hostile wire instruction, payment adapter calls = 0"` with zero glass/blur.
4. **Proof chain: 5 / 5** — `Evidence → Check → Authorization → Receipt` appears in the film Beat 4 beam, Evidence tab (`ThreeUI` Engraved Certificate + Diagnostics Strata + `dithercn` tolerance charts), Proposals (`intent_hash`, `STALE` simulation, self-approval block), and `#f7f4ee` Parchment Audit Receipt verified by stdlib `tools/verify_receipt.py` (tested valid + tampered).
5. **Build speed: 4 / 5** — Pure zero-build static HTML/CSS/ES-modules ran cleanly end-to-end in one pass, though porting React/Tailwind source specs (VibePrompt, ThreeUI, dithercn) into vanilla JS modules took deliberate hand-crafting.
6. **Free / licence cleanliness: 4 / 5** — Zero paid/Pro tiers or gated downloads used; MIT sources (`Champagne Foundry`, `ThreeUI`, `Magic UI`, `dithercn`, `Scrolltide` skill patterns) and `SIL OFL 1.1` fonts clearly documented, while 3 inspiration-only web pages (`Morphos`, `Devault`, `VibePrompt`) had no verifiable OSS licence and are strictly pattern/token-only with zero copied code.

---

## 5. Best Moment, Worst Moment & Known Defects

- **Best moment:** The abrupt chromatic transition inside `loan-demo-001` → `Audit` (`11-loan-audit-parchment-1440.png`) where the abyssal dark instrument workspace drops straight into a `0px`-radius `#f7f4ee` Archival Parchment legal receipt whose SHA-256 chain is verified live in-browser via WebCrypto and exports identically to `tools/verify_receipt.py`.
- **Worst moment:** During Playwright verification before final fixes, forgetting `subscribe(render)` in `app.js` initially hid live state mutations until fixed, and the Approvals Drawer stayed open across hash changes until `closeDrawer()` was wired into `hashchange`.
- **Known defects / limitations:**
  1. **Client-side synthetic state only:** Because this build is a self-contained static workspace (`python -m http.server 8101`), approvals, `STALE` evidence simulation, and hash-chain appends persist in `sessionStorage` rather than a live PostgreSQL/FastAPI backend.
  2. **Counterparty cross-origin demos are representational:** Harborline (`:8082`) and Keystone (`:8083`) desks display scoped origin provenance (`#counterparties`) and fixture task states rather than opening live separate localhost HTTP processes on `:8082`/`:8083` (forbidden by port isolation constraints).
  3. **2D Canvas instrument vs. WebGL/Cycles:** The homepage instrument uses a high-DPI 2D Canvas projection rather than a multi-megabyte `.glb` / Cycles render; while instantaneous (~20ms load, zero memory spikes), metallic specular depth is stylized 2D CAD rather than ray-traced.

---

## 6. Acceptance Checklist (§A.5 — Honestly Verified)

- [x] `$495`, `$120`, `$615` all appear in the film, in order, with the computed sum `$495.00 + $120.00 = $615.00` shown (`02-film-settled-1440.png`, `evidence/closing-engine-intro.mp4`)
- [x] `$495` finance-charge understatement appears separately and is never netted against `$615.00` (`02-film-settled-1440.png`, `08-loan-compliance-1440.png`, `11-loan-audit-parchment-1440.png`)
- [x] APR `7.1163% → 7.1288%` and DTI `40.00% → 43.43%` (review, not eligibility) legible, mono, tabular (`05-portfolio-1440.png`, `14b-scenario-b-dti-1440.png`)
- [x] `Blocked` reads instantly in dark and light, at `1440×900` and `390×844` with `"Blocked — hostile wire instruction, payment adapter calls = 0"` (`14-blocked-scenario-c-1440.png`, `15-blocked-scenario-c-390.png`)
- [x] Zero glass/blur/motion over any figure, `Blocked` state, or `intent_hash` (21/21 automated DOM + computed-style geometry assertions in `tools/verify_ui.py` passed with `blurEls=0`, `issues=0`)
- [x] Reduced motion: film renders immediately as static instrument + `$615.00`, zero autoplay motion (`03-film-reduced-1440.png`, `dataset.state === "settled"`)
- [x] All sources used are free; licences (and `'NOT VERIFIED'` flags where unverified) audited in §1 above
- [x] Audit receipt verification passes on valid export (`VERIFIED`, exit 0) and fails cleanly on tampered copy (`FAILED VERIFICATION`, exit 1) via stdlib `tools/verify_receipt.py`
