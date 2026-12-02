# COMBO C — Dark Terminal (`DESIGN.md`)

**Role:** Compliance-first, ultra-dense dark terminal workspace paired with a 4-beat Three.js & SVG proof-chain film (*"The Closing Engine"*).  
**Scope:** Self-contained static implementation for the Mortgage Closing Control Plane (synthetic fixtures only, `release_allowed=false` everywhere).

---

## 1. Visual Thesis & Re-Skin Discipline

COMBO C synthesizes:
- **Unslop `bloomberg-terminal-dense` + `fintech-institutional` rules**: near-black `#090B10`/`#0A0B10` ground, 1px hairline separation (`#232738` / `#32374D`), zero decorative shadows, zero cyan, strict tabular figures, and dense labels that never drop below legible contrast.
- **Meridian Aurum re-skin**: Aurum's warm consumer gold is re-skinned to **brushed compliance brass** (`#C8A253` / `#D8B86F`), used sparingly for active dial rings, focus outlines, active navigation markers, and computed cure totals.
- **Superdesign Red Noir crimson**: restricted strictly to **`Blocked`**, **`HELD`**, and the **`$495.00` zero-tolerance breach** (`#C94B43` / `#E5383B`) — one red job only.

## 2. Hard Invariants (Non-Negotiable)

1. **Zero glass / blur / animation over financial figures, `Blocked` state, or `intent_hash`.**
   - `backdrop-filter: none` everywhere in the workspace.
   - Number Ticker runs **only** in the homepage film hero (Beat 2) and disables under `prefers-reduced-motion: reduce`.
   - Meridian's privacy toggle blurs non-state monetary amounts **only** when explicitly enabled by the user; it defaults **OFF**.
2. **Exact Integer-Cents Formatting (`workspace/js/format.js`).**
   - All monetary math uses safe integers in cents (`49500 + 12000 === 61500`).
   - Zero `toFixed()` calls anywhere in the project.
   - Negatives always render with Unicode minus `U+2212` (`−`, e.g., `−$461.00`).
   - The `$495.00` finance-charge understatement is always presented on its own line and **never netted** against the `$615.00` cure.
   - The Scenario D regression (`$1,261.00 → $800.00`, `−$461.00`) is isolated to `loan-demo-004` and **never added** to Scenario A.
3. **Seven States Never Rely on Colour Alone.**
   Every state renders a distinct 14×14px SVG geometric mark alongside uppercase/title text:
   - `Observed` — hollow target ring
   - `Proposed` — brass diamond outline
   - `Awaiting evidence` — split half-circle
   - `Awaiting authorization` — double key-ring
   - `Blocked` — crimson octagon + cross
   - `Authorized` — check-diamond
   - `Executed` — solid check-box
4. **Segregation of Duties & Non-Release Seal.**
   - `release_allowed=false` everywhere; no release action exists.
   - Approver must differ from proposer (`approver !== proposer`); self-approval is actively blocked in the UI.
   - Any new evidence invalidates active proposals (`FRESH → STALE`).

## 3. Typography & Hierarchy (Zero Serif in Workspace)

- **Display (film & terminal header titles):** `League Spartan`, `Inter Tight`, `Inter`, sans-serif (`-0.025em` tracking).
- **UI Body & Controls:** `Inter`, `Geist`, system sans (`12px–14px`).
- **Numeric / Hashes / Logs / Money:** `IBM Plex Mono`, `Geist Mono`, monospace with `font-variant-numeric: tabular-nums`.

## 4. Responsive & Accessibility Contract

- **Desktop (`1440×900`):** 240px collapsible sidebar (64px icon mode), sticky top bar, sticky table header + sticky first column (`Loan ID`), density switcher (`Compact` / `Standard` / `Comfortable`), `⌘K` / `Ctrl+K` palette.
- **Mobile (`390×844`):** Sidebar collapses into top mobile navigation drawer, data table transforms automatically into labeled key-value cards (`<768px`), horizontal scrollable case tabs, `Blocked` banner and `$615.00` / `$495.00` figures remain crisp with zero horizontal overflow.
- **Reduced Motion (`prefers-reduced-motion: reduce`):** Film opens directly in static settled state with brass-and-crimson instrument frame and final figures; circuit beam animations and particle drift are off.
