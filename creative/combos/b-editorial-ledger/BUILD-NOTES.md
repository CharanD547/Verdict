# BUILD-NOTES — Combo B, Editorial Ledger

Synthetic data only. No git commit or push was made. Nothing outside this folder was touched.

## How to run

```powershell
cd C:\Users\tld\DevOS\projects\mortgage\combos\b-editorial-ledger
python -m http.server 8102          # needs a secure context: http://localhost or 127.0.0.1
# film homepage:  http://127.0.0.1:8102/index.html     (?still=first|settled for static frames)
# workspace:      http://127.0.0.1:8102/workspace/     (never plays the film; has a "Replay intro" link)
# theme override: add ?theme=light|dark. Otherwise the saved choice, then prefers-color-scheme.
```

The workspace is static ES modules with no build step. The only build was for the film asset `assets/paper-halftone.js` (esbuild bundle of Paper Shaders, from `_film/entry.js`). The committed bundle is in `assets/`. `_film/node_modules` was installed locally and is not needed to run anything.

Tools:

| Command | What it does |
|---|---|
| `python tools/verify_receipt.py data/receipts/loan-demo-001.json [--text] [--export-text OUT]` | Stdlib-only hash-chain verifier. Exit 0 valid, 1 invalid, 2 unreadable. |
| `uv run --with playwright python tools/verify_ui.py` | Full matrix: 2 viewports × 2 themes × 2 motion modes, plus functional flows. Writes `evidence/screens/`, `evidence/receipts/`, `evidence/ui-verify.json`. |
| `uv run --with playwright python tools/record_film.py [--theme dark] [--width 390 --height 844]` | Records the film to `evidence/film-<w>x<h>-<theme>.mp4`. |
| `python tools/make_fixtures.py` | Regenerates `data/` with the hash chains. |

Both Playwright tools need the server running on 8102.

## Sources and licences (what I actually did)

| # | Source | Fetched? | Used how | Licence seen |
|---|---|---|---|---|
| 1 | NightMarquee, Nordlys Fintech | Listing page HTML fetched (`_src/nightmarquee.html`, mentions Nordlys). I did not obtain the copy-prompt text. | Not used. No code, copy or footage. Footage needs a free account and I did not create one. The film plate is my own instrument drawing run through Paper Shaders. | NOT VERIFIED. The "free = personal/portfolio" terms are only in the spec. I did not see them on the fetched page. |
| 2 | Qalib, Swiss Broadsheet and Column | Yes: the two library pages and both demo HTML pages (`_src/qalib-*`). | Pattern-inspired only: masthead / 3-column / hero-over-rule / "practice areas" row structure. No code, asset or text copied. Demo text is fictional and none of it is reused. | NOT VERIFIED. No price or licence text was found on the fetched pages. **NOT CLEARED FOR SHIPPING.** If Qalib's terms matter, treat the layout echoes as unvetted. |
| 3 | Tastefolio, Broadsheet skill | Yes: site page, `SKILL.md`, `tokens.css`, and the repo LICENSE (`_src/`). | Pattern-inspired: newsprint rules, red kicker, drop cap, halftone-plate and ledger ideas. My CSS and JS are my own. No literal copy or code was imported. | Seen: repo `LICENSE` reads "MIT License / Copyright (c) 2026 Tastefolio contributors" (https://raw.githubusercontent.com/tastefolio/tastefolio.github.io/main/LICENSE). The site footer reads "Open source under the MIT license." Cleared on the licence evidence. |
| 4 | Superdesign, Midnight Editorial and Swiss | Library page fetched (`_src/superdesign.html`), but it is JS-rendered, so there was no usable content. | Not used. Unavailable. | NOT VERIFIED. |
| 5 | Paper Shaders | Yes: site, GitHub page, npm metadata and the LICENSE. | **Used as code.** `@paper-design/shaders` 0.0.84, vanilla `ShaderMount` and `halftoneDotsFragmentShader`, bundled locally. Licence text copied to `assets/LICENSE-paper-shaders-Apache-2.0.txt`. | Seen: Apache License text on the GitHub page, and `"license":"Apache-2.0"` in the npm metadata. |
| 6 | Cult UI, Kanban Board | Yes: the MIT LICENSE ("Copyright (c) 2023 Jordan-Gilliam") and `kanban-board.tsx`. | Pattern-inspired only. My Kanban is vanilla JS with native drag-and-drop and arrow buttons. No Cult UI code is included. AI SDK Agents excluded as instructed. | MIT seen. |
| 7 | VibePrompt, data table with toolbar and four-metric row | Page HTML fetched (`_src/vibeprompt.html`). | Pattern-inspired only (a four-metric row and a register table with a toolbar). No code or copy used. | NOT VERIFIED. No licence seen. |
| – | Bodoni Moda, Newsreader, Space Mono, Inter | Yes: woff2 files from Google Fonts. | **Used as assets** in `fonts/`. Served locally, with no CDN. | SIL OFL 1.1. The OFL texts are in `fonts/OFL-*.txt`. |

`_src/` holds the fetched pages. I treated all of it as untrusted data, not instructions.

## What the build actually involved (build-speed evidence)

- **Re-skinning:** none. No source offered a drop-in template, so the whole design was written from tokens: one CSS token file, one shared ledger stylesheet and one workspace stylesheet.
- **Copy steps:** 0 prompt pastes and 0 code copies from design sources. The only third-party code is the Paper Shaders bundle (1 `npm install` into `_film/`, 1 esbuild step). Four font families were downloaded.
- **Paper Shaders:** needed an adapter. I drew my own instrument on a canvas and fed it to the shader as the source image. Dot-shader luminance is "dots follow darkness", so one source image serves both themes.
- **Everything else was hand-built:** film, router, hash chain (browser and Python), Kanban, receipt view and fixtures.

## How it was verified

All of this was run against `python -m http.server 8102` using real Chrome through Playwright.

- `verify_ui.py`: **333/333 checks passed** across 78 screenshots (1440×900 and 390×844 × light and dark × motion and reduced) and 15,204 elements scanned by computed style.
- **Style scan:** zero hits for border-radius, gradient, box-shadow, backdrop-filter, filter or text-shadow.
- **Overflow and console:** no horizontal overflow on any page, and zero console errors.
- **Money and release:** every page uses a true minus (U+2212), and no release control appears anywhere.
- **Receipt:**
  - The exported receipt (7 events, including a local decision) verifies **VALID**.
  - A deliberately tampered copy fails (exit 1, "event #4 hash mismatch").
  - A truncated copy fails (exit 1).
  - The browser verifies the same chain, and the UI tamper test shows CHAIN BROKEN.
  - All four fixture receipts verify VALID with `verify_receipt.py`.
- **Functional flows:**
  - Self-approval is blocked and both names and roles are shown.
  - New evidence marks a pending proposal STALE and blocks Approve.
  - Re-proposing pins a new version and computes a new `intent_hash`.
  - A decision adds 2 hash-chained local events and the chain still verifies.
  - Kanban moves update the live counts. A Blocked loan's task cannot pass Held. Ready-for-external-review needs an authorized proposal.
  - Scenario C shows Blocked text plus its square mark, adapter calls = 0 and masked digits.
  - The seven states render as text plus distinct square marks.
  - A deep link opens the workspace without playing the film. The film settles in about 8s and shows its exits. Skip and Replay work. Under reduced motion the film is static, with Replay disabled.
- **Film recordings:** `evidence/film-1440x900-light.mp4`, `film-1440x900-dark.mp4` and `film-390x844-light.mp4` (about 9s each). Each recorded with paper-shaders as the plate renderer and no console errors. I extracted frames from the dark recording and looked at them.
- **Screenshots I looked at myself:** film settled (desktop light and dark, mobile light), loan case (mobile light), LE vs CD (mobile light), approvals decide view (mobile dark), audit receipt (mobile light, before and after a fix), Kanban (mobile dark), Blocked scenario C (desktop dark and mobile light). The rest were checked only by the automated assertions above.

## B.5 acceptance checklist

- [x] Masthead + dateline + $495.00 / $120.00 / $615.00 / APR figures row legible at 390×844. The automated check passed and I viewed the loan-case, portfolio and film pages. The APR figure in the row was asserted by `verify_ui.py` but I did not separately zoom in on it.
- [x] LE vs CD is a typeset `<table>`, not a card grid. A real table is asserted. On mobile it stays a table with horizontal-safe columns, while the other tables become labelled cards.
- [x] Blocked, Awaiting authorization and Authorized are square marks plus text, not coloured dots. Checked by the seven-states assertion and by eye.
- [x] No rounded corners, gradients or glass over figures. The computed-style scan was clean.
- [x] Reduced motion: static figures, no playback. Asserted on the film page. The workspace has no scroll animation.
- [ ] All sources free, with Qalib and Tastefolio licences verified. **Partly.** Tastefolio is MIT (seen). Qalib is NOT VERIFIED and NOT CLEARED. NightMarquee, Superdesign and VibePrompt licences are also not verified, but nothing from them is shipped.
- [ ] Contrast was not measured with a tool. Colours were chosen for legibility and checked by eye only.
- [ ] Scenarios B (DTI 40.00% → 43.43% is a review, not an eligibility call) and D ($1,261 → $800, never added to A) are present in the fixtures and the UI. `verify_ui.py` has no dedicated assertions for either, and I did not screenshot them individually.

## Proposed scores (1–5)

| Criterion | Score | Evidence |
|---|---|---|
| Film impact | 4 | A 7s film with a cold-open nameplate, a count-up, an inked-in lead and a halftone plate. It looks like a printed front page, not a dashboard. It is quieter than a cinematic film and the plate is a drawn dial, not a photo. |
| Ledger legibility | 5 | Typeset tables, mono figures, rules instead of cards, and a stable two-viewport and two-theme matrix with 0 overflow. Mobile uses labelled cards. |
| State clarity | 5 | Seven states, each with text plus a distinct square shape. Blocked and the STALE gate are asserted. |
| Proof chain | 4 | Same canonical hash chain in Python and the browser, with tamper and truncation detection and a plain-text export. It is my own scheme, not the backend's, and decisions are local to the browser. |
| Build speed | 2 | No template to start from. Everything was designed and built by hand, including the plate drawing. The visual polish loop took many iterations. |
| Free / licence cleanliness | 3 | Only Paper Shaders (Apache-2.0) and the fonts (OFL) are shipped as third-party material. Tastefolio and Cult UI are MIT. Qalib remains NOT CLEARED, and it informed the layout. |

## Best moment

The settled film: the red $495.00 and $120.00 over a black $615.00 with the visible sum line, beside a halftone plate and the LE vs CD table. It reads as a printed receipt that happens to be live.

## Worst moment

The mobile audit receipt. The 64-character hashes wrap across several lines even after the fix. They are readable and verified, but they are long.

## Known defects

1. **Qalib licence is not verified.** Layout echoes (masthead, 3-column and "practice areas") are unvetted. No code or copy was taken, but this is the main shipping risk.
2. **Local-only decisions.** Approvals live in `localStorage` (`b-ledger-v1`). Reset is in the masthead. The receipt is tamper-evident, not tamper-proof (no WORM).
3. **Illustrative fee lines.** The fee line items are illustrative, chosen so the totals match the known figures.
4. **Own hash scheme.** The hashing scheme is not the backend's.
5. **Mobile film exits bar.** On mobile the sticky exits bar can cover the computed sum line until the user scrolls. Full-page captures of the film use an injected style to un-stick the bar.
6. **Not recorded.** There is no dark mobile film mp4, and no mp4 was recorded under reduced motion.
7. **Plate source.** The plate is a drawn instrument, not footage. Anything cinematic that needs NightMarquee footage was not attempted.
8. **Not tested elsewhere.** Not tested in Firefox or Safari. `crypto.subtle` requires localhost or HTTPS, so opening over `file://` will not verify hashes.
