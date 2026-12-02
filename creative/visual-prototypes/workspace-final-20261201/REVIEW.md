# Calibrated Ledger Final Refinement — Review & Acceptance Evidence

**Status:** Stopped at design acceptance gate (no production changes, no backend edits).  
**Candidate Root:** `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\`  
**Preserved Prior Prototypes:** `workspace-refined-20261201/`, `workspace-20261201/`, `artwork-v4/`, `artwork-v5/`, `artwork-v5.1/`, and `mortgage-backend`.

---

## 1. Seven Before / After Findings

| # | Before (`workspace-refined-20261201`) | After (`workspace-final-20261201`) |
| --- | --- | --- |
| **1. Case Bleed & Servicing Isolation** | Selecting `?loan=M-512` still showed `M-495` in the footer status line; Servicing Concept displayed Closing loan picker, Offline/AI toggle, and `M-495` inspector. | Footer, live announcements, calibration SVG, and inspector derive 100% from selected `loan` (`fix1_noBleed: true`). Switching to `Servicing Intake` hides all closing controls, swaps to a dedicated `Servicing Concept` header + intake inspector, and separates `Borrower-Reported Facts` from `Verified System Facts` with zero scoring or relief promises (`fix1_servicingIsolated: true`). |
| **2. Centralized Bindings & Developer Copy Removal** | Developer strings (`No hardcoded single-case totals`, `Synthetic Sandbox`) appeared in operational UI; bindings were scattered inline. | Centralized DOM bindings (`BIND` map in `final.js`) and store (`shared/ledger-store.js`), removed developer-facing phrasing, and documented production DTO mapping below. |
| **3. Approval Gate Hierarchy & Gate States** | Superseded proposal history pushed the Human Approval Gate down; only Approve / Return states existed. | Active Committed vs. Proposed diff and Independent Human Authorization Gate render FIRST; `Revision History & Draft Revision` is collapsed inside `<details>` (`fix3_gateAboveHistory: true`, `fix3_histCollapsed: true`). Supports `PENDING_HUMAN_REVIEW`, `APPROVED_FOR_REDISCLOSURE`, `RETURNED_FOR_REVISION`, and `STALE_EXPIRED` (`Simulate Stale / Expired` + automatic invalidation on upstream change). Funding remains `NEVER AVAILABLE`. |
| **4. Warm Parchment Document Mode** | Compliance had table view only without readable disclosure sheet framing. | Added `Warm Parchment Document` toggle (`?view=compliance&doc=1`) rendering fixture lines on `#f4efe6` archival parchment with clear `$615.00` (`$495.00 + $120.00`) cure explanation, separate `$495.00` finance charge understatement, and `APR 7.1163% → 7.1288%` (`fix4_parchmentDoc: true`). |
| **5. Mobile Ergonomics & Touch Targets** | Portfolio metrics preceded active exceptions; some buttons/tabs were `< 44px` tall. | Verified `1440×900`, `768×1024`, `390×844`, and `320×568` (`overflow: false` across all four, `minTouchHeight: 44`). Reordered mobile Portfolio so active exceptions appear before summary counts (`exceptionBeforeMetrics: true`), with single-page natural scroll and `Escape`-restoring `Case Ledger` drawer. |
| **6. Anchored Dependency Connectors** | Desktop SVG paths used static coordinates and no edge labels; mobile collapsed to disconnected 2×3 boxes. | `syncDependencyConnectors` reads live DOM port bounding boxes (`ResizeObserver`) and renders directional arrowheads + edge status pills (`CURE HELD $615`, `COLLECTING`, `READY`, `STOPPED`, `NEVER AVAILABLE`) (`fix6_desktopConnectors: true`). Mobile renders a connected vertical flow with directional step connectors (`fix6_mobileConnectors: true`). |
| **7. Inspectable Lineage & Noise Reduction** | Audit displayed a decorative `document-settled.png` render; redundant brass/synthetic tags crowded the inspector. | Removed decorative image (`fix7_noDecorativeImage: true`), added clickable `Inspect Artifact` lineage buttons jumping directly to Warm Parchment or Dependency nodes (`fix7_lineageLinksAndJump: true`), isolated `$1,261.00 → $800.00` into a collapsed historical fixture panel, and trimmed redundant inspector metadata. |

---

## 2. Browser Verification (`1440×900`, `768×1024`, `390×844`, `320×568`)

Verified in installed Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`, `--headless=new --allow-file-access-from-files`) — machine-readable report at `evidence/browser-audit.json`:
- `desktop_1440`: `overflow: false`, `scrollWidth: 1440`, `fontsLoaded: 6`, `minTouchHeight: 44`, `errors: []`.
- `tablet_768`: `overflow: false`, `scrollWidth: 753`, `fontsLoaded: 6`, `minTouchHeight: 44`, `errors: []`.
- `mobile_390`: `overflow: false`, `scrollWidth: 375`, `fontsLoaded: 6`, `minTouchHeight: 44`, `exceptionBeforeMetrics: true`, `mobile_drawerEscapeFocus: true`, `errors: []`.
- `mobile_320`: `overflow: false`, `scrollWidth: 305`, `fontsLoaded: 6`, `minTouchHeight: 44`, `exceptionBeforeMetrics: true`, `errors: []`.

---

## 3. Production Integration Mapping & Unsupported Operations

| Prototype Selector / Action | Intended Production Binding (Future M5+ Integration) | Unsupported / Permanently Disabled in Closing Control |
| --- | --- | --- |
| `loan` (`committed`, `proposed`, `lines`) | Read-only Closing Disclosure comparison DTO + deterministic TRID tolerance engine | Direct fee editing or tolerance waiver |
| `parties[]` (`COLLECTING` / `READY` / `HELD`) | Upstream document collection status stream + deterministic Compliance Arbiter gate | Bypassing Compliance Arbiter hold |
| `approval` (`PENDING` / `APPROVED` / `RETURNED` / `STALE_EXPIRED`) | Authenticated Closing Officer re-disclosure disposition endpoint with optimistic version/etag check | Auto-approval from AI draft, or execution of loan funding (`fundingAvailable` is permanently `false`) |
| `aiMode` (`offline` / `assisted`) | Loan-scoped draft explanation flag (no live LLM invoked in prototype) | Automated approval, underwriting, or term modification |
| `servicing` (`Servicing Intake`) | **Unvalidated UX hypothesis only** — disconnected from Closing Control and backend | Automated relief offers, risk scoring, demographic/job profiling, or outbound message dispatch |

---

## 4. Accessibility Limitations & Remaining Defects

- **Accessibility Limitations:** The desktop dependency graph uses `aria-hidden="true"` on the decorative SVG conduit overlay while exposing interactive `<button>` nodes (`aria-pressed`); screen-reader users inspect directional edge relationships via the selected node detail panel rather than SVG edge paths. High-contrast forced-colors mode (`forced-colors: active`) was not explicitly emulated.
- **Remaining Defects / Sandbox Constraints:**
  - `Copy-Item` of the 12 rendered PNG screenshots into `visual-prototypes/workspace-final-20261201/evidence/` was denied by the terminal sandbox (`UnauthorizedAccessException`).
  - **Exact Source Directory:** `C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-final\` (`final-{desktop,mobile}-{m512,approval,document,dependencies,audit,servicing}.png`).
  - **Operator Copy Command:**
    ```powershell
    Copy-Item "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-final\*.png" "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\evidence\" -Force
    ```

---

## 5. Exact Output Files

- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\index.html`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\final.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\final.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\shared\fonts.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\shared\ledger-store.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\shared\renderers.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\evidence\browser-audit.json`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201\REVIEW.md`
