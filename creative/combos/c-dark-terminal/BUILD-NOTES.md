# COMBO C — Dark Terminal · Build Notes

**Output folder:** `C:\Users\tld\DevOS\projects\mortgage\combos\c-dark-terminal\`  
**Architecture:** Zero-build static HTML/CSS/ES modules for both the homepage film (`index.html`, with vendored Three.js r185) and the compliance-first workspace (`workspace/index.html`). Synthetic fixtures only (`data/loans.json`); `release_allowed=false` everywhere.

---

## 1. Sources & Licence Audit Table

Every C.1 source from `BUILD-SPEC.md` and supporting assets was checked directly against public pages/repositories without creating accounts, using paid tiers, or modifying global MCP/CLI configs.

| Source | Actually Fetched? | How Used (Code/Asset vs Pattern-Inspired vs Skipped) | Licence Found & Evidence |
| --- | --- | --- | --- |
| **KIMI GRIDO1 — SonoJS** (`https://sonojs.com/templates/sonojs-portfolio-07`, `https://kimi-landing-page-two.vercel.app/`, `https://github.com/MiladJoodi/SonoJS`) | Yes (template page, live demo, GitHub README & LICENSE) | **Pattern-inspired only** (beat structure: Hero 3D -> Circuit Trace + 4-stat row -> Timeline + Journal -> Next Action Card). ZIP download skipped because template README states `Download: member (signed-in free)`; no account created and zero template code/assets copied. | **MIT** on SonoJS GitHub repo (`https://raw.githubusercontent.com/MiladJoodi/SonoJS/main/LICENSE`, "Copyright (c) 2026 SonoJS"); template ZIP itself requires free sign-in and was NOT downloaded. |
| **Three.js r185** (`https://cdn.jsdelivr.net/npm/three@0.185.0/`, `https://raw.githubusercontent.com/mrdoob/three.js/r185/LICENSE`) | Yes | **Actually used (vendored static ES module)** in `vendor/three/three.module.min.js`, `vendor/three/three.core.min.js`, and `vendor/three/LICENSE` for the 3D Brass & Crimson Closing Instrument in `index.html`. | **MIT** (`vendor/three/LICENSE`, "The MIT License — Copyright © 2010-2026 three.js authors"). |
| **Meridian by Upfork** (`https://meridian.upfork.dev`, `/emis`, `/invoices/list`, `https://upfork.dev`) | Yes (public demo & Upfork product pages) | **Pattern-inspired & originally re-implemented** in vanilla JS/CSS (collapsible sidebar + `3 pending`/`1 overdue` badges, privacy toggle default OFF, entity/role switcher, Cure Simulator inspired by `/emis`, Approvals + Receipt preview inspired by `/invoices/list`). ZIP skipped because ZIP requires free account; MCP global config not modified. | **MIT, Free v1.0.0** stated on `https://upfork.dev` ("License: MIT, Price: Free, Version: 1.0.0"); full ZIP licence file **NOT VERIFIED** inside archive since account sign-up was skipped. |
| **NightMarquee — Junction Board** (`https://nightmarquee.com/prompts/dashboard`, `/p/junction-board`, `/license`) | Yes (public catalog, detail page, and license page) | **Pattern-inspired only** from public description ("SVG track diagram, grey-normal, single-line dispatch, timing tower, held train"). Prompt/starter skipped because catalog JSON marks Junction Board `tier: "paid"` / `See plans` (`/pricing?prompt=junction-board`). Implemented 100% original SVG/JS Held Signal Board. | **NOT VERIFIED / PAID TIER SKIPPED** for Junction Board starter (`tier: "paid"` on catalog JSON); general terms inspected at `https://nightmarquee.com/license`. |
| **Superdesign — Red Noir Style** (`https://superdesign.dev/library/red-noir-style`, `https://github.com/superdesigndev/superdesign-skill`) | Yes | **Pattern-inspired & token-referenced** for dark obsidian polarity + crimson focus (`#C94B43` / `#E5383B`), deliberately stripping Red Noir's `backdrop-filter: blur(8px)` and glowing blobs per non-blur rules. | **MIT** on `superdesign-skill` repo (`https://raw.githubusercontent.com/superdesigndev/superdesign-skill/main/LICENSE`, "Copyright (c) 2026 Superdesign"); standalone web prompt page licence **NOT VERIFIED**. |
| **Unslop** (`bloomberg-terminal-dense` + `fintech-institutional`, `https://github.com/avivgerz-hue/unslop`) | Yes (`README.md`, `LICENSE`, and both preset JSON files from `main`) | **Rules & tokens applied by hand** in `tokens.css`, `DESIGN.md`, and `workspace/css/workspace.css` (`#0A0B10` ground, 1px hairline separation, zero ambient shadows, tabular figures, fixed-height non-shifting live tail). `npx unslop-mcp init` not executed to avoid writing agent config outside project scope. | **MIT** (`https://raw.githubusercontent.com/avivgerz-hue/unslop/main/LICENSE`, "MIT License — Copyright (c) 2026 VibeFoundry"). |
| **AgnosticUI — Data Grid / TanStack Panel** (`https://www.agnosticui.com/playbooks/grid.html`, `PROMPT-3-FRAMEWORKS-V2.md`, `PROMPT-TANSTACK.md`) | Yes (GitHub `master` playbook markdown & license) | **Pattern-inspired & re-implemented in zero-build vanilla JS/CSS** (global search, status chips, multi-sort + priority badges, column visibility menu, row selection + bulk dialog, page-size select, pagination, `<768px` labeled mobile cards). | **Apache-2.0** (`https://raw.githubusercontent.com/AgnosticUI/agnosticui/master/LICENSE`, "Copyright 2020-present, Rob Levin"). |
| **Magic UI — Animated Beam + Number Ticker** (`https://magicui.design/`, `magicuidesign/magicui` repo) | Yes (`LICENSE.md`, `number-ticker.tsx`, `animated-beam.tsx`) | **Pattern-inspired & re-implemented in vanilla JS/SVG** (quadratic SVG `<linearGradient>` beam in Beat 2; hero-only `easeOutExpo` integer-cents counter in `film.js` — omitting React's `toFixed` and never used inside workspace). | **MIT** (`https://raw.githubusercontent.com/magicuidesign/magicui/main/LICENSE.md`, "MIT License — Copyright (c) Magic UI"). |

---

## 2. How to Run & Verify

Serve from `C:\Users\tld\DevOS\projects\mortgage\combos\c-dark-terminal`:

```powershell
python -m http.server 8103 --bind 127.0.0.1
```

Open:
- **Homepage Film (only place film auto-plays):** `http://127.0.0.1:8103/`
- **Workspace (never replays film, D20):** `http://127.0.0.1:8103/workspace/`
- **Deep link example:** `http://127.0.0.1:8103/workspace/#loan/loan-demo-001/compliance`

Automated checks:

```powershell
# 1. Integer-cents format & zero-toFixed check (Node v24)
node tools/test_format.mjs

# 2. Stdlib-only SHA-256 hash-chain receipt verifier + plain-text export
python tools/verify_receipt.py data/receipt-loan-demo-001.json --text-out data/receipt-loan-demo-001.txt

# 3. Real-Chrome Playwright verification (desktop 1440x900, mobile 390x844, reduced motion)
uv run --with playwright python tools/verify_ui.py --base http://127.0.0.1:8103

# 4. Record H.264 MP4 film to evidence/closing-engine-film.mp4
uv run --with playwright python tools/record_film.py --base http://127.0.0.1:8103
```

---

## 3. Build Speed & Re-Skinning Notes

- **Copy/download steps:** 1 asset download (`three.module.min.js`, `three.core.min.js`, `LICENSE` vendored locally). Zero template ZIPs downloaded; zero npm/Tailwind build pipeline in workspace (`workspace/` runs directly as static ES modules).
- **Re-skinning required:** Moderate (~25% styling effort, 75% original domain implementation). Meridian Aurum's gold was re-tuned to restrained brushed brass (`#C8A253`/`#D8B86F`), Superdesign Red Noir's glass blur and neon glow were removed and confined to institutional crimson (`#C94B43`/`#E5383B`), and all React/Next/Lit playbook patterns were written from scratch in zero-build vanilla JS/CSS.

---

## 4. Proposed Rubric Scores (1–5) & Evidence

1. **Film impact: 4 / 5** — Immediate 3D WebGL brass-and-crimson Closing Arbiter Instrument on frame 1 (`evidence/film-beat-1-1440x900.png`) and recorded 262-frame H.264 MP4 (`evidence/closing-engine-film.mp4`), though at `390×844` mobile the inline circuit SVG text scales down small.
2. **Ledger legibility: 5 / 5** — `$495.00 + $120.00 = $615.00`, separate `$495.00` finance-charge understatement, APR `7.1163% → 7.1288%`, DTI `40.00% → 43.43%`, `$1,261.00 → $800.00 (Δ −$461.00)`, and `intent_hash` are crisp tabular mono with zero glass/blur/motion (note: COMBO C is dark-only per spec).
3. **State clarity: 5 / 5** — All 7 states (`Observed`, `Proposed`, `Awaiting evidence`, `Awaiting authorization`, `Blocked`, `Authorized`, `Executed`) combine distinct 14×14px SVG geometric marks with text labels; `Blocked` reads immediately at `1440×900` and `390×844` (`evidence/ws-held-signal-1440x900.png`, `evidence/ws-mobile-held-390x844.png`).
4. **Proof chain: 5 / 5** — Circuit route `LE v1 → CD v2 → Cure Held $615.00 → SHA-256 Receipt` explicitly shows `$120.00` and `$495.00 + $120.00 = $615.00`; browser WebCrypto verifier (`4/4` chains) and stdlib `tools/verify_receipt.py` produce identical SHA-256 hashes and reject tampered copies.
5. **Build speed: 4 / 5** — Fast static assembly with zero build toolchain, though skipping gated ZIPs (Meridian/KIMI/NightMarquee) required hand-authoring every vanilla JS component cleanly.
6. **Free / licence cleanliness: 5 / 5** — Zero paid tiers, zero accounts created, MIT/Apache-2.0 licences verified for every code/asset dependency (`vendor/three/LICENSE`), paid NightMarquee Junction Board avoided and documented honestly.

**Best moment:** `ws-loan-case-compliance-1440x900.png` & `ws-approvals-sod-1440x900.png` — LE vs CD table, integer-cents `$120.00` Cure Simulator, unblurred `intent_hash`, and active Proposer-cannot-approve Segregation of Duties banner feel like a genuine institutional compliance terminal.  
**Worst moment / Known defects:**
1. On `1440×900` Portfolio (`ws-portfolio-1440x900.png`), the rightmost `Actions` column sits slightly inside the horizontal scroll region of `.table-scroll-wrap` (while `Loan ID` stays pinned left); users scroll ~90px horizontally inside the table container to click `Inspect`/`Review` when all 8 columns are visible.
2. On `390×844` film (`film-mobile-390x844.png`), the `760px` wide SVG proof-chain circuit scales proportionally, making the small SVG caption labels (`LE v1 OBSERVED`, `CURE HELD $615.00`) tiny (~6px rendered height) even though the large metric cards directly underneath remain clear.
3. On `390×844` Portfolio (`ws-mobile-cards-390x844.png`), the wrapped top bar + 4 KPI cards fill the initial `844px` viewport above the fold so the `.mobile-loan-card` list starts just below the fold (`ws-mobile-cards-scrolled-390x844.png`).

---

## 5. C.5 Acceptance Checklist

- [x] KIMI film beats map 1:1 — hero (3D brass instrument), circuit (`LE → CD → Cure → Receipt`), timeline (`LE v1 → CD v2 → v2 HELD → v3 REVIEW_READY` + audit excerpt), next-action card (`Awaiting authorization — human approver required`) — zero F1 copy (`evidence/film-beat-1..4-1440x900.png`, `evidence/closing-engine-film.mp4`)
- [x] Meridian Aurum re-skin is brass-and-crimson (`#C8A253`/`#D8B86F` + `#C94B43`/`#E5383B`), zero cyan verified across all CSS files
- [x] `$495.00 + $120.00 = $615.00` computed in integer cents via `workspace/js/format.js` (`node tools/test_format.mjs` passed; zero `toFixed`; U+2212 `−` verified for `−$461.00`)
- [x] Tables dense, tabular, sortable (multi-sort with Shift+click + order badges), filterable, with sticky `<thead>` + sticky `Loan ID` first column (`evidence/ws-portfolio-1440x900.png`, `evidence/ws-ledger-1440x900.png`)
- [x] `Blocked` is crimson + octagonal X SVG mark + text, readable at `1440×900` and `390×844` (`evidence/ws-held-signal-1440x900.png`, `evidence/ws-mobile-held-390x844.png`)
- [x] Reduced motion verified (`evidence/film-reduced-motion-1440x900.png`): `dataset.state === 'settled'` immediately, static instrument + `$615.00` figures remain, no auto-play motion
- [x] All sources free, licences inspected & recorded above (`vendor/three/LICENSE` vendored MIT); zero paid tiers or account sign-ups used
- [x] Hash-chain verifier tested against valid (`data/receipt-loan-demo-001.json` exit 0) and tampered (exit 1, `TAMPER DETECTED`) receipts; WebCrypto in-browser check verified 4/4 chains
- [x] Computed-style Playwright scan confirmed 0 `backdrop-filter`, 0 `filter: blur`, 0 CSS `animation` over figures/`Blocked`/`intent_hash`, 0 horizontal overflow across 1440×900 & 390×844, and 0 console/page errors
