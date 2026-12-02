# Mortgage Closing Control Plane — Build Spec for All 3 Combos
**Date:** 2026-12-02 · **Product:** Mortgage Closing Control Plane (see `../PROJECT-OVERVIEW.md`)
**Status:** Locked free stack. Codex SaaS Dashboard is OUT for good (its UI was judged pretty bad).
**Purpose:** Build all three combos, then compare side by side and pick a winner. **Do not mix combos in one build** — each combo is a complete, self-contained film + workspace + tokens.

## Product facts — same for all 3 combos, do not invent others
- Governed post-application mortgage closing coordination and compliance arbiter. Synthetic data only, nothing real, no funding. `release_allowed=false` always. Highest state: `READY_FOR_EXTERNAL_REVIEW`.
- Core question for a closer: "What is blocking this loan, and what exact, reviewable correction would fix it?"
- Flagship Scenario A, loan-demo-001 / M-495: LE v1 → CD → version 2, HELD.
  - Box A zero-tolerance breach: **$495.00**
  - 10% bucket excess: **$120.00**
  - Total lender cure held: **$495 + $120 = $615.00**
  - Finance-charge understatement: **$495.00 separate, never netted** against the $615.
  - APR disclosed **7.1163%** → computed **7.1288%**
- Scenario B: insurance exception, DTI **40.00% → 43.43%** vs 43% demo threshold, flagged review not eligibility.
- Scenario C: hostile title / wire instruction, blocked by proposal firewall, payment adapter calls = 0, account digits masked.
- Scenario D regression: $1,261 → $800 on approval, never added to Scenario A.
- Rules: numbers from deterministic Decimal code only, never an LLM. Separate human approver (not proposer). Hash-chained audit receipt verifiable by stdlib-only script. Proposal pinned to exact version, `intent_hash`, expiry, freshness (new evidence = STALE).
- States that must read instantly: Observed / Proposed / Awaiting evidence / Awaiting authorization / Blocked / Authorized / Executed.
- Views: portfolio/dashboard, loan case tabs Overview / Compliance / Evidence / Tasks / Proposals / Audit / Agents, approvals inbox, decide view, counterparty, audit panel, Calibrated Ledger view.
- Public face: cinematic 3D film "The Closing Engine" (homepage only, D20 — workspace/deep links never replay it, Replay intro on request).
- Peers: Harborline Insurance :8082, Keystone Title :8083, separate origins.
- Workspace: plain static JS, no framework/build in the current product (PROJECT-OVERVIEW.md §6). Keep that constraint unless a combo explicitly says otherwise — do not add a build step to the workspace itself.
- Sizes: desktop 1440×900 and mobile 390×844 both required. Reduced motion must be respected. No glass / blur / motion over figures, Blocked states, or `intent_hash`.

## How the 3 builds are compared (score each 1–5)
1. Film impact — does the opening land in the first frame?
2. Ledger legibility — $495 / $120 / $615, APR, DTI, intent_hash readable at 1440×900 and 390×844, in dark and light?
3. State clarity — Blocked vs Awaiting authorization vs Authorized, instantly, without reading a paragraph?
4. Proof chain — LE → CD → cure → receipt, in order, with the $120 line shown?
5. Build speed — how many copy/download steps, how much re-skinning?
6. Free / licence cleanliness — all sources free, licences noted, no paid tier used?
Winner = highest total, not the prettiest film alone.

## Shared build rules — all 3 combos
- Free only. No Ledgerwise ($39), Taste Stack Intaglio/Redact ($3.99), Atelier Pro, React Bits Pro, Magic UI Pro, Scrolltide paid templates, MotionSites paid prompts, GetLayers Kelder (paid), or any Pro tier.
- Codex SaaS Dashboard is OUT. Do not use it in any combo.
- Numbers are from deterministic code only (integer cents), never an LLM. Do not animate a figure inside the ledger. Count-up / ticker is film-hero only.
- No glass / blur / motion over $495 / $120 / $615, APR, DTI, Blocked, or intent_hash.
- Synthetic data only. No real loan, borrower, or counterparty data.
- `release_allowed=false` always. No release button in any combo.
- Approver ≠ proposer, always. Show both names / roles in the approvals drawer.
- Audit receipt must be exportable / verifiable — hash chain, mono, plain text available.
- Desktop 1440×900 and mobile 390×844, light + dark where the combo has both, reduced motion respected.

## Comparison sheet (filled in by the coordinator after all 3 are built)
Film impact · Ledger legibility · State clarity · Proof chain · Build speed · Free/licence cleanliness · Total · Best moment · Worst moment · Keep/drop.

---
# COMBO A — Closing Instrument  (Tagline: Film-first, then a dense ledger. Recommended pick.)
Best for overall impact, and fixing all three gaps in the current film (missing $120 line, missing ledger beat, illegible small labels).

## A.1 Sources — free only, in build order
1. Scrolltide — NAÏADE + Fluxora — free templates. https://www.scrolltide.co/free . Free skill (Claude Code plugin commands: `/plugin marketplace add scrolltide/ai-studio-skill`, `/plugin install ai-studio@scrolltide`) ships 9 free builds. Licence: skill instructions MIT; build source © 2026 Scrolltide — unlimited personal/client sites, do not resell as templates.
2. ScrollHaus — Morphos — free to build. https://scrollhaus.ai/ ("Free to build" filter).
3. freedesignmd — Champagne Foundry — free, MIT. https://freedesignmd.com/systems — download its DESIGN.md, save as `DESIGN.md` in the project root.
4. Devault — Editorial Ledger — free-to-read spec, verify licence before shipping. https://devault.design/design-md/footer-cta/editorial-ledger--f12bb2a5 — copy its 4 paste-ready agent prompts.
5. VibePrompt — Approvals queue with detail drawer + Data table with toolbar. https://vibeprompts.dev — output is Tailwind CSS markup.
6. ThreeUI Community — Engraved Certificate. https://threeui.com/ui-elements — `npm install @designcodeio/threeui`. Free, MIT. Pro excluded.
7. Magic UI — Animated Beam. https://magicui.design/ — `npx shadcn@latest add @magicui/animated-beam`. Free, MIT. Pro excluded.
8. React Bits — Status Mark (and CountUp for hero only). https://reactbits.dev/ — `npx shadcn@latest add @react-bits/CountUp-TS-TW`. Free, MIT + Commons Clause. Pro excluded.
9. dithercn — charts. https://dithercn.dev — `pnpm dlx skills add https://dithercn.dev`. Free, open-source.

## A.2 Tokens
- Workspace ground #090b10 (Devault Abyssal Void), panels #121927 / #1a1d26.
- Receipt ground #f7f4ee (Archival Parchment), border #e3ded5, ink #121212.
- Brass: brushed champagne-gold from Champagne Foundry — dial, hairlines, focus states, and the $615 figure accent ONLY. Do not gold-wash the page.
- Crimson #c94b43 (Devault Terracotta Flame) — Blocked, cure-held, $495 breach only. One red job.
- Type: display serif (Cormorant Garamond / Editorial New / Newsreader fallback) for headlines and receipt masthead; Inter for UI 11–16px; IBM Plex Mono / Geist Mono, tabular figures, for $495 / $120 / $615, APR, DTI, intent_hash.
- Radius 6–8px workspace, 0px on receipt/ledger rules. No drop shadows; depth from value contrast + line weight.

## A.3 Film — "The Closing Engine", 7–9 seconds, homepage only
1. Material Study (0–1s): brass micrometer dial, glass core, red arrestor. Top bar: Mortgage / CLOSING COORDINATION / SPECIMEN M-495. No numbers yet except M-495.
2. Convergence (1–2.5s): four parts fly in — Lender, Borrower, Title, Insurance — Morphos particle morph, additive-blended, near-black canvas. Each part lands with a mono label.
3. Exception (2.5–4s): NAÏADE card 1 lands: **$495.00 Exception — Release Held**. Card 2: **$120.00 10% bucket excess**. Card 3: **$615.00 TOTAL LENDER CURE**. Show the sum, do not make the viewer add it.
4. Proof chain (4–6s): Animated Beam, Evidence → Check → Authorization → Receipt. Fluxora amber raking light across the dial, headline breaks to italic serif on the word doing the work.
5. Decision (6–7.5s): headline "THE CLOSING ENGINE" + sub "Four parties converge on one closing decision. Release waits for human authorization." Right: $615.00, LIVE OPS / LOAN-DEMO-001 • V2 • HELD. Bottom: SEPARATE THE ASSEMBLY / REPLAY FILM / INSPECT THE EXCEPTION / OPEN THE WORKSPACE.
6. Exits: SKIP FILM top right, REPLAY FILM bottom, OPEN THE WORKSPACE — workspace never replays the film on deep links.

## A.4 Workspace
- Shell: sidebar + top bar, sticky header, inset panel scrolling under it. Sidebar badges "3 pending", "1 overdue".
- Portfolio triage: data table — searchable, status chips, filters by Observed / Proposed / Blocked / Awaiting authorization. Row = loan; columns loan, borrower, state, cure held, APR delta, due.
- Loan case tabs: Overview / Compliance / Evidence / Tasks / Proposals / Audit / Agents.
  - Overview: KPI row $495 / $120 / $615 / APR 7.1163% → 7.1288%, mono, plain high-contrast.
  - Compliance: Box A breach + bucket excess, separate $495 finance-charge understatement, never netted.
  - Evidence: Engraved Certificate as the proof-chain visual; diagnostic panels for Compliance/Audit strata. Dithered charts for DTI 40.00% → 43.43% and tolerance buckets — texture around numbers, never on them.
  - Proposals: pinned to version + intent_hash + expiry + freshness. STALE if new evidence arrives.
  - Audit: hash-chained receipt, mono slugs, square status marks, typeset tables.
  - Agents: agent proposals awaiting closer confirmation, status mark per agent call.
- Approvals inbox: Approvals queue — list left, selected request right, intent_hash in the drawer, Approve/Reject by a different human than the proposer. Slide-to-confirm for Approve, not a casual click.
- Blocked state: crimson only, plain text "Blocked — hostile wire instruction, payment adapter calls = 0", no glass, no animation over it.
- Mobile 390×844: table becomes labeled cards, one figure per row, $615 stays at the top, tabs become a horizontal scroll row.

## A.5 Acceptance checklist
- [ ] $495, $120, $615 all appear in the film, in order, with the sum shown
- [ ] $495 finance-charge understatement appears separately, never netted
- [ ] APR 7.1163% → 7.1288% and DTI 40.00% → 43.43% legible, mono, tabular
- [ ] Blocked reads instantly in dark and light, at 1440×900 and 390×844
- [ ] No glass/blur/motion over any figure, Blocked state, or intent_hash
- [ ] Reduced motion: film becomes a static instrument + $615, no auto-play motion
- [ ] All sources used are free, licences noted in the build notes

---
# COMBO B — Editorial Ledger  (Tagline: Receipt-first. Most legible.)
Best for audit/legibility priority, and a workspace that reads like a serious paper.

## B.1 Sources — free only, in build order
1. NightMarquee — Nordlys Fintech — free, no account. https://nightmarquee.com/prompts/landing — copy prompt, 5 variants (Lovable/Bolt/Cursor/Claude/Codex). Free = personal/portfolio; client work needs a paid plan. Footage needs a free account.
2. Qalib — Swiss Broadsheet No. 127 + Column No. 117 — no price stated, free-to-read/copy-prompt. https://qalib.omardeek.tech/en/d/swiss-broadsheet and https://qalib.omardeek.tech/en/d/column — copy-prompt (5,044 / 5,456 chars) + demos: `curl -s https://qalib.omardeek.tech/demos/swiss-broadsheet/en.html`, `curl -s https://qalib.omardeek.tech/demos/column/en.html`. Demo text is fictional — never copy it.
3. Tastefolio — Broadsheet skill — free-to-use, verify licence before shipping. https://tastefolio.github.io/skills/broadsheet/ (Claude Code plugin: `/plugin marketplace add tastefolio/tastefolio.github.io`, `/plugin install broadsheet@tastefolio`).
4. Superdesign — Midnight Editorial Style + Swiss Style — free, no price shown on library page. https://superdesign.dev/library — copy prompt, or `npx skills add superdesigndev/superdesign-skill`.
5. Paper Shaders — halftone / paper texture — free, Apache-2.0. https://shaders.paper.design/ — `npm i @paper-design/shaders-react`.
6. Cult UI — Kanban Board — free, MIT. https://cult-ui.com — `npx shadcn@latest add @cult-ui/kanban-board`. AI SDK Agents is a separate paid purchase — EXCLUDED.
7. VibePrompt — Data table with toolbar + Four-metric row. https://vibeprompts.dev

## B.2 Tokens
- Light receipt: #F4EFE6 / #FFFDF9, ink #141210, muted #5E574E, accent #C92A2A, accent2 #1F4E5F, line #D8D0C3, radius 0px (Swiss Broadsheet).
- Dark workspace counterpart: #111111 / #1A1A1A, ink #F2F2F2, accent #E5383B (Qalib Review No. 118, dark).
- Column red #7A1E1E (Qalib Column No. 117).
- Type: Bodoni Moda / Newsreader headlines and body, Space Mono slugs/figures, Inter UI. No rounded cards, no gradients, no big colourful buttons. Hairline rules, double rules for boxes, 3px rules for section heads.
- Layout: double-ruled masthead with dateline, asymmetric 3-column front page with vertical rules, classified index/colophon at the foot, max-width 1200px.

## B.3 Film — editorial, 5–7 seconds
1. Masthead (0–1s): centred serif nameplate "THE CLOSING ENGINE", ruled dateline beneath, LOAN-DEMO-001 • V2 • HELD.
2. Count-up (1–3s): count-up — $495, then $120, then $615, one figure at a time, mono, with labels. No animation inside the ledger itself, only here.
3. Lead (3–5s): red uppercase kicker → serif headline → italic deck → small-caps byline: "Four parties converge on one closing decision. Release waits for human authorization."
4. Ledger reveal (5–7s): newsroom ledger — mono slugs, square status marks, typeset LE vs CD table. Halftone plate for the instrument, made with Paper Shaders dot screens.
5. Exits: SKIP / REPLAY / OPEN THE WORKSPACE.

## B.4 Workspace
- Shell: editorial front page, not a SaaS dashboard. Masthead top, ruled columns below.
- Portfolio: four-metric row — $495 / $120 / $615 / APR — big numbers with labels, plain type. Below it, data table with toolbar, status chips.
- Loan case: Qalib Column layout — hero editorial (huge headline over a rule, 3 columns: lead, photo, side notes), Figures row (4 numbers), numbered rows for findings → proposals → decisions, "Practice areas" list pattern for rule-pack references.
- Approvals inbox: Tastefolio newsroom ledger — mono slugs, square status marks, typeset tables. No cards, no shadows — hierarchy from size, weight, rules.
- Audit receipt: parchment side, Newsreader, Plex Mono stamps for intent_hash, hairline borders, single-line receipt bar at the foot.
- Tasks: Kanban — Held → Review Ready → Ready for External Review, four columns, movable cards, live counts.
- Mobile: 3 columns collapse to 1, masthead stays, Figures row becomes 2×2, tables become labeled cards.

## B.5 Acceptance checklist
- [ ] Masthead + dateline + $495 / $120 / $615 / APR figures row all legible at 390×844
- [ ] LE vs CD table is a typeset table, not a card grid
- [ ] Blocked / Awaiting authorization / Authorized are square status marks, not coloured dots alone
- [ ] No rounded corners, no gradients, no glass over figures
- [ ] Reduced motion: count-up becomes static figures, no scroll animation required to read the loan
- [ ] All sources free; Qalib / Tastefolio licences verified before shipping (no price stated on their pages)

---
# COMBO C — Dark Terminal  (Tagline: Compliance-first. Densest.)
Best for a workspace that feels like a terminal, and a film benchmark that is already proven.

## C.1 Sources — free only, in build order
1. KIMI GRIDO1 — SonoJS template — free, $0.00. https://sonojs.com/templates/sonojs-portfolio-07 (download ZIP, unzip, `npx serve .`). Live demo (view only): https://kimi-landing-page-two.vercel.app/ . Zero-build static HTML, Three.js r185, Lenis smooth scroll.
2. Meridian by Upfork — Aurum / Midnight — free, MIT, release ZIP 1.0.0. https://meridian.upfork.dev — ZIP via a free Upfork account, or via MCP for free installs: `claude mcp add --transport http upfork https://upfork.dev/mcp --scope user`. Do not use the `git archive` command in the companion article as a download.
3. NightMarquee — Junction Board — free, no account. https://nightmarquee.com/prompts/dashboard — copy prompt. Free = personal/portfolio.
4. Superdesign — Red Noir Style — free. https://superdesign.dev/library — copy prompt, or `npx skills add superdesigndev/superdesign-skill`.
5. Unslop — bloomberg-terminal-dense + fintech-institutional — free, MIT. https://github.com/avivgerz-hue/unslop — `npx -y unslop-mcp init --preset bloomberg-terminal-dense`, `npx -y unslop-mcp init --preset fintech-institutional`, `npx -y unslop-mcp audit .`.
6. AgnosticUI — Data Grid, TanStack Panel — free / open-source. https://www.agnosticui.com/playbooks/grid.html — copy `PROMPT-3-FRAMEWORKS.md` / `PROMPT-3-FRAMEWORKS-V2.md`.
7. Magic UI — Animated Beam + Number Ticker (hero only). https://magicui.design/ — `npx shadcn@latest add @magicui/animated-beam`, `npx shadcn@latest add @magicui/number-ticker`. Free, MIT. Pro excluded.

## C.2 Tokens
- Ground near-black #0A0B10 / #090b10, support #1A1D2B, ink #E8EAF2.
- Accent brass/amber — Aurum preset from Meridian, re-skinned to brass. Crimson #c94b43 / #E5383B for Blocked / cure-held only.
- Type: Geist / Inter UI; Geist Mono / IBM Plex Mono, tabular figures, for all numbers. Display: League Spartan / Inter Tight for the terminal headline, no serif in the workspace.
- Layout: 240px sidebar, top bar with global search + profile, 2-column workspace, sticky header + first column on tables, density control, row selection + bulk bar, CSV export. Zero decoration, dense tables, hairline rules.

## C.3 Film — KIMI as benchmark, 7–9 seconds (swap KIMI's subject 1:1)
1. Hero object (0–1.5s): 3D brass instrument, not helmet, turning on hover/scroll. Interactive GLB-style hero.
2. Circuit trace (1.5–3.5s): circuit runs a lap — here the proof chain LE → CD → cure → receipt, drawn as a route. Season stats row becomes $495 / $120 / $615 / APR.
3. Timeline (3.5–5.5s): KIMI's 2012→2026 timeline becomes LE v1 → CD → v2 HELD → v3 REVIEW_READY. Paddock journal becomes the audit log.
4. Next race card (5.5–7s): Spa next-race card becomes the next action card: "Awaiting authorization — human approver required".
5. Exits: SKIP FILM top right, REPLAY FILM bottom, OPEN THE WORKSPACE.

## C.4 Workspace
- Shell: Meridian Aurum — inset panel scrolling under a sticky header, collapsible icon sidebar, entity switcher, nav with badges ("3 pending", "1 overdue"), icon rail, header with period picker, privacy toggle that blurs amounts (NOTE: blur applies only when the user toggles privacy; default state never blurs figures), ⌘K palette.
- Portfolio triage: AgnosticUI TanStack-style panel — global search, column filters, multi-sort, column visibility, row selection, bulk approve dialog, page-size select, pagination. Mobile <768px: card layout.
- Loan case: Meridian Loans pattern — prepayment simulator becomes the cure simulator (what if $120 bucket changes?), before/after balance becomes LE vs CD before/after.
- Held/Blocked screen: NightMarquee Junction Board — dark signalling dashboard, held state, delay-cost figures, timeline along the bottom. Map: train held → loan held, delay cost → cure held, timeline → audit timeline.
- Money discipline: every total is a sum of parts, integer cents, no `toFixed`, true minus sign U+2212 for negatives. Format all amounts through one format file.
- Approvals: Meridian Invoicing pattern — invoice #5099 becomes receipt # / intent_hash, preview next to the list.
- Audit: log viewer with live tail, severity filters, pause — mono lines, no colour alone for state.

## C.5 Acceptance checklist
- [ ] KIMI film beats map 1:1 — hero, circuit, timeline, next-action card — no beat left as F1
- [ ] Meridian Aurum re-skin is brass-and-crimson, not the default Aurum gold alone, and not cyan
- [ ] $495 + $120 = $615 is a computed sum in integer cents, shown as a sum, not typed text
- [ ] Tables dense, tabular, sortable, filterable, with sticky header + first column
- [ ] Blocked is crimson + text, not colour alone, and reads at 390×844
- [ ] Reduced motion: particle/circuit motion off, static instrument + figures remain
- [ ] All sources free, Meridian MIT, Unslop MIT, KIMI $0 — no paid tier used
