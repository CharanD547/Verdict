# Mortgage Closing Control Plane — KIMI-Level Cinematic Build Spec
**Date:** 2026-12-02
**Bar:** KIMI GRIDO1 = 90/100 (local copy: `combos/KIMI/`). Not a dashboard with animation. A cinematic page built on the product description itself, the way KIMI is built on the driver story.
**Rule:** Stat numbers can change. The structure cannot — every section must come from PROJECT-OVERVIEW.md, not from a generic template.
**Previous scores, recalibrated absolute (KIMI = 90):** Original film 35, Combo A 28, Combo B 25, Combo C 18. All three combos are horrible for this bar. Do not reuse their film openings. Keep only what maps 1:1 below.

## The KIMI principle
KIMI is not a generic hero + stats + timeline. It is:
- Hero object = the driver's helmet, interactive 3D, the product itself
- Circuit trace = the season, drawn as a route
- Next race card = the next event that matters
- Season stats = races / podiums / points, clean, no count-up artefacts
- Timeline = karts → F1, 2012 → 2026
- Paddock journal = the story, in entries
- Footer = the driver's world, not a generic footer
Every element is the product description, turned into a page. Do the same here.

## 1:1 mapping — KIMI → Mortgage Closing Control Plane
| KIMI (SonoJS template) | Mortgage Closing Control Plane — same job, product description only |
|---|---|
| 3D helmet hero, interactive, GLB, turns on hover / scroll | **Brass micrometer instrument, interactive 3D, the product itself.** Dial, glass core, red arrestor. Turns on hover / scroll. The hero, full frame for the first 2 seconds. Not a background watermark, not 2D Canvas. If it cannot be 3D, do not ship a film — ship a static hero instead. |
| Circuit trace — Spa, a lap drawn on scroll | **Proof chain trace — LE → CD → cure → receipt, drawn as a route on scroll.** One line, inking itself: LE v1 → CD v2 → HELD → Cure $615 → REVIEW_READY → READY_FOR_EXTERNAL_REVIEW. The route IS the product. |
| Next race card — Belgian GP, Spa | **Next action card — Awaiting authorization.** "Human approver required. Proposer cannot approve. intent_hash: [hash]. Expires: [expiry]." The next event that matters, not a generic CTA. |
| Season stats — 12 races / 3 podiums / 118 points | **Flagship stats — $495 / $120 / $615 / APR.** Land cleanly, one at a time, no count-up artefacts. $495 zero-tolerance breach, $120 10% bucket excess, $615 total lender cure held, APR 7.1163% → 7.1288%. Separate $495 finance-charge understatement, never netted, its own stat, not added to $615. |
| Timeline — karts → F1, 2012 → 2026 | **Version timeline — LE v1 → CD → v2 HELD → v3 REVIEW_READY.** Each version a stop, with what changed and who proposed it. New evidence = STALE, shown as a timeline break, not a footnote. |
| Paddock journal — entries, dates, stories | **Audit journal — hash-chained receipt entries.** Each entry: what happened, who, when, hash. Verifiable by stdlib-only script. The journal, not a log viewer with severity filters. |
| Driver bio / footer — Italy, rookie season 2026, Mercedes-AMG F1 | **Counterparty footer — Harborline Insurance :8082, Keystone Title :8083, Lender, Borrower.** Four parties, separate origins, each with its own state. Not a generic footer. |
| Helmet / car / track imagery | **Instrument / ledger / receipt imagery only.** Brass, parchment, ink, guilloché, halftone. No stock photos, no generic SaaS illustration. |

## Film — "The Closing Engine", homepage only, 7–9 seconds
No workspace chrome in the film: no tabs, no tables, no timeline panel, no audit journal panel in the film itself.
1. **Hero (0–2s):** Brass instrument, full frame, close-up. Top bar only: Mortgage / CLOSING COORDINATION / SPECIMEN M-495. No other text. Dial turns slowly. Light rakes across it, amber.
2. **Trace (2–4s):** Proof chain draws itself across the screen, LE → CD → cure → receipt. One line, one route. No panels yet.
3. **Stats (4–6s):** $495 lands, clean. $120 lands, clean. $615 lands, clean, with "$495 + $120 = $615" underneath. APR 7.1163% → 7.1288% lands as a fourth stat, smaller. No count-up, no transient numbers (e.g. $410.92, $189.25). If a number cannot land clean, do not animate it.
4. **Decision (6–8s):** Headline "THE CLOSING ENGINE" + one line: "Four parties converge on one closing decision. Release waits for human authorization." Next action card: Awaiting authorization, human approver required, intent_hash shown.
5. **Exits (8–9s):** SKIP FILM / REPLAY FILM / OPEN THE WORKSPACE. Workspace never replays the film on deep links.

Film fail conditions:
- Instrument is a background watermark — fail.
- All panels on screen from frame 0 — fail.
- Any transient wrong number during a count-up — fail.
- Any figure under 11px, grey-on-black, in the film — fail.
- $120 missing, or $495 + $120 ≠ $615 on screen — fail.
- Blocked used for the flagship loan — fail. Blocked is only the Scenario C wire instruction.

## Workspace — built on the product description, not a template
After OPEN THE WORKSPACE, the page becomes the product, in the same order as the film:
1. Portfolio triage: loans, each with state (Observed / Proposed / Awaiting evidence / Awaiting authorization / Blocked / Authorized / Executed), cure held, APR delta, due. Flagship loan-demo-001 reads Awaiting authorization, never Blocked.
2. Loan case: the product's own tabs — Overview / Compliance / Evidence / Tasks / Proposals / Audit / Agents.
3. Compliance: Box A $495 breach + $120 bucket, separate $495 finance-charge, APR, DTI 40.00% → 43.43% (Scenario B, review not eligibility).
4. Evidence: LE v1, CD, v2, v3 — versioned, pinned, with intent_hash. Evidence is documents, not cards.
5. Proposals: pinned to exact version + intent_hash + expiry + freshness. STALE if new evidence arrives.
6. Approvals inbox: list left, selected request right, intent_hash in the drawer. Approver ≠ proposer, always. Slide-to-confirm for Approve.
7. Audit: hash-chained receipt, mono, plain text available, verifiable by stdlib-only script. VERIFIED on real, FAILED on tampered.
8. Agents / Counterparties: Harborline, Keystone, Lender, Borrower — four parties, separate origins, each with a state. Scenario C: Blocked, payment adapter calls = 0, account digits masked.

## Tokens — from the product, not a theme library
- Ground #090b10 obsidian, panels #121927
- Receipt #f7f4ee parchment, border #e3ded5, ink #121212
- Brass: brushed champagne-gold, dial / hairlines / focus only
- Crimson #c94b43: Blocked / cure-held / $495 breach only
- Type: serif display for headlines (Cormorant Garamond / Newsreader), Inter for UI 11–16px, IBM Plex Mono / Geist Mono tabular for all figures, intent_hash, APR, DTI
- Radius 6–8px workspace, 0px receipt / ledger rules. No shadows, no glass, no blur over figures, Blocked, or intent_hash.
- Sizes: desktop 1440×900, mobile 390×844. Reduced motion: film becomes static instrument + $495 / $120 / $615, no auto-play.

## Sources — free only, KIMI-level, copy-prompt / download
Do not use Codex SaaS Dashboard (rejected), no paid tiers, no source with no copy/download path.
- KIMI GRIDO1 SonoJS — https://sonojs.com/templates/sonojs-portfolio-07 — free, $0. Local copy at `combos/KIMI/`. Structural benchmark, not a theme to copy.
- Scrolltide free — SELENE / NAÏADE / Fluxora — https://www.scrolltide.co/free
- ScrollHaus Morphos — https://scrollhaus.ai/ (Free to build filter)
- freedesignmd Champagne Foundry — https://freedesignmd.com/systems — free, MIT
- Devault Editorial Ledger — https://devault.design/design-md/footer-cta/editorial-ledger--f12bb2a5 — verify licence before shipping
- Qalib Swiss Broadsheet / Column — NOT CLEARED FOR SHIPPING; verify or replace before shipping
- ThreeUI Engraved Certificate — https://threeui.com/ui-elements — free, MIT
- Paper Shaders — https://shaders.paper.design/ — free, Apache-2.0
- dithercn — https://dithercn.dev
- VibePrompt Approvals queue / Data table — https://vibeprompts.dev

## Acceptance — KIMI bar, absolute, no curve
Score film only, 0–100, KIMI = 90. Publishable = 80+. Draft = 50–79. Not usable = <50.
- [ ] Hero instrument fills the frame for 2 seconds, interactive, 3D if at all possible
- [ ] Proof chain draws as a route, LE → CD → cure → receipt, in order
- [ ] $495, $120, $615 land cleanly, one at a time, sum shown, no transient wrong numbers
- [ ] $495 finance-charge separate, never netted
- [ ] APR and DTI correct, mono, tabular
- [ ] Next action card is Awaiting authorization, with intent_hash and expiry, approver ≠ proposer
- [ ] No workspace chrome in the film, no tabs / tables / journal panels in the film
- [ ] No glass / blur / motion over figures, Blocked, or intent_hash
- [ ] Blocked only for Scenario C wire, flagship is Awaiting authorization
- [ ] Reduced motion: static instrument + figures, readable without animation
- [ ] Desktop 1440×900 and mobile 390×844, 0 horizontal overflow, 0 console errors
- [ ] Receipt verifier: VERIFIED on real, FAILED on tampered, stdlib-only
- [ ] All sources free, licences noted, no paid tier, no Codex SaaS

## Next step
Build ONE KIMI-level film + workspace from this mapping, not three generic combos. Score it against KIMI 90, absolute. If it is <80, fix the film first — hero, trace, stats — before touching the workspace.
