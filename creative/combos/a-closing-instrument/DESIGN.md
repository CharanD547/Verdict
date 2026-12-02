# COMBO A — Closing Instrument · DESIGN.md

> **Base system:** *Champagne Foundry* (MIT License, [freedesignmd.com/system/champagne-foundry.md](https://freedesignmd.com/system/champagne-foundry.md))
> **Operational overlay:** *Combo A — Closing Instrument* for the Mortgage Closing Control Plane (`BUILD-SPEC.md` §A.2).

---

## 1. Overview & Personality

The Closing Instrument pairs a machined dark control plane (`#090b10` Abyssal Void, panels `#121927` and `#1a1d26`) with a sudden, high-contrast archival parchment audit receipt (`#f7f4ee` ground, `#e3ded5` rules, `#121212` ebony ink). Depth comes exclusively from value contrast, 1px hairline rules, and calibrated line weight — **never** drop shadows, **never** frosted glass or blur over financial figures, `Blocked` states, or `intent_hash`.

- **Brushed Brass (`#c9a24b` / `#e6c77a`):** Champagne Foundry's signature metal. Used strictly for the micrometer dial, 1px hairline borders, focus rings, the single primary foil button, and the `$615.00` total cure accent. Never gold-wash panels.
- **Crimson (`#c94b43`):** One red job only — `Blocked` states, cure-held locks, and the `$495.00` breach.
- **Typography:**
  - Display serif: `Cormorant Garamond` (500, 600, roman + italic) — film headlines and receipt masthead (`Editorial New` / `Newsreader` fallbacks).
  - UI sans: `Inter` (400, 500, 600, 11–16px) — navigation, controls, table headers, labels.
  - Telemetry mono: `IBM Plex Mono` (400, 500, `font-variant-numeric: tabular-nums`) — all monetary figures (`$495.00`, `$120.00`, `$615.00`), APR, DTI, `intent_hash`, and receipt hashes.
- **Radii:** `6px` / `8px` in the dark operational workspace; `0px` on receipt, ledger cells, and rule tables. Zero drop shadows.

---

## 2. Color & Surface Tokens

### Dark Control Plane (`.theme-void` / default)

| Role | Token | Value | Usage |
| --- | --- | --- | --- |
| Workspace ground | `--bg-void` | `#090b10` | Main canvas (Devault Abyssal Void) |
| Primary panel | `--bg-panel` | `#121927` | Cards, ledger tables, drawers |
| Elevated surface | `--bg-elevated` | `#1a1d26` | Table headers, active sidebar item, inset wells |
| Primary ink | `--ink-primary` | `#ffffff` | Headings, active figures |
| Secondary ink | `--ink-muted` | `#9fa6b2` | Labels, metadata, column headers |
| Subtle ink | `--ink-dim` | `#6d7584` | Placeholders, timestamps |
| Brass primary | `--brass` | `#c9a24b` | Dial, focus rings, `$615.00` accent, hairlines |
| Brass highlight | `--brass-bright` | `#e6c77a` | Foil sheen, active dial indicator |
| Brass hairline | `--line-brass` | `rgba(201, 162, 75, 0.24)` | Subtle borders |
| Structural hairline | `--line-void` | `rgba(255, 255, 255, 0.09)` | Ledger rules, panel dividers |
| Crimson (one red job) | `--crimson` | `#c94b43` | `Blocked`, cure-held, `$495.00` breach |
| Crimson surface | `--crimson-surface` | `rgba(201, 75, 67, 0.12)` | Solid-backed crimson banner tint (no blur) |
| Authorized / pass | `--sage` | `#7ab98c` | `Authorized` / `Executed` / `REVIEW_READY` |
| Brushed gold foil | `--gold-foil` | `linear-gradient(135deg, #b8913a 0%, #e6c77a 48%, #c9a24b 100%)` | Primary confirmation button & primary film CTA only |

### Archival Parchment Receipt (`.surface-parchment`)

| Role | Token | Value | Usage |
| --- | --- | --- | --- |
| Receipt ground | `--parchment` | `#f7f4ee` | Exportable / printable audit receipt surface |
| Receipt well | `--parchment-well` | `#eae5dc` | Input wells & key blocks on parchment |
| Receipt ink | `--parchment-ink` | `#121212` | Masthead, hashes, tabular audit entries |
| Receipt muted | `--parchment-muted` | `#636059` | Field labels, timestamps, colophon |
| Receipt rule | `--parchment-border` | `#e3ded5` | 1px / 2px hairline dividers (`0px` radius) |
| Receipt breach/seal | `--crimson` | `#c94b43` | Breach line & official hold stamp |

---

## 3. Non-Negotiable Operational Rules

1. **Integer cents everywhere:** All monetary math runs in integer minor units (cents). Never call `.toFixed()` for currency formatting. Negative values use true minus sign U+2212 (`−`).
2. **Computed sum visible:** Always compute and display `$495.00 + $120.00 = $615.00`; `$495.00` finance-charge understatement is a **separate** finding and is never netted.
3. **Zero motion / zero blur in the ledger:** Count-up runs only in the homepage film hero. Inside the workspace/ledger, figures never animate, and no `backdrop-filter`, `filter: blur`, or animated overlay may intersect any financial figure, `Blocked` notice, or `intent_hash`.
4. **Seven readable states (text + square geometric mark, never colour alone):**
   - `Observed` (`□` open square)
   - `Proposed` (`◩` half-filled square)
   - `Awaiting evidence` (`⬚` dashed square)
   - `Awaiting authorization` (`▣` nested brass-ringed square)
   - `Blocked` (`■` solid crimson square + explicit block message)
   - `Authorized` (`◪` / `☑` double-framed sage square)
   - `Executed` (`■` solid sage-checked square)
5. **Segregation of duties & `release_allowed=false`:** Approver must differ from proposer; self-approval is hard-blocked in the UI. Highest state is `READY_FOR_EXTERNAL_REVIEW`; there is no release button.
6. **Reduced motion (`prefers-reduced-motion: reduce`):** Film resolves immediately into the static precision instrument with `$615.00` cure readout and interactive assembly inspection; all looping canvas/SVG beam motion stops.

---

## 4. Base Champagne Foundry Reference (freedesignmd.com, MIT)

Adapted from Champagne Foundry (`https://freedesignmd.com/system/champagne-foundry.md`):
- Display scale: Cormorant Garamond 500, tracking `-0.02em` to `-0.015em`, line-height `1.0`–`1.12`.
- Tracked uppercase micro labels (`11px`, weight `500`, tracking `0.14em`–`0.22em`).
- Mono reference telemetry (`12px`–`14px`, `IBM Plex Mono`, tabular-nums).
- 4px spacing scale (`4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`).
- Easing tokens: `--ease-out: cubic-bezier(0.19, 1, 0.22, 1)`, `--ease-standard: cubic-bezier(0.4, 0, 0.2, 1)`.
- Zero drop shadows on operational cards/buttons (adapted from Devault Editorial Ledger rule: "depth from value contrast and line weight").
