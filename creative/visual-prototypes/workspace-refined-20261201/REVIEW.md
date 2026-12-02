# Refined Closing Control Prototype — Review & Evidence

**Status:** Stopped at selection/integration gate (not integrated into production).  
**Refined Candidate Root:** `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\`  
**Prior Prototypes Preserved:** `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-20261201\` (untouched)

---

## 1. Visual & Functional Refinements Implemented

1. **Combined Architecture (A + C + B):**
   - **Direction A Shell:** Precision dark graphite (`#0a0c0e`), blue-grey chassis (`#17202b`), warm brass rules (`#c9b590`), cream `tabular-nums`, calibrated crimson arrestor (`#e34837`), docked right-hand inspector (`Case Ledger` drawer on mobile).
   - **Direction C Dependency Map:** Interactive 6-node SVG + button participant topology (`01 Lender`, `02 Title & Escrow`, `03 Hazard Insurance` → `04 Compliance Arbiter` → `05 Human Authority` → `06 Funding Execution`) dynamically reflecting the selected loan.
   - **Direction B Editorial Ledger:** `Instrument Serif` headings and tabular `Committed` vs `Proposed` vs `Cure` columns in `Compliance Ledger` and `Evidence & Audit`.
2. **Reduced Chrome & Clear Portfolio State (No Hardcoded `$615`):**
   - Replaced redundant counters and dense tags with a clean loan selector (`M-495 · HELD`, `M-512 · COLLECTING`, `M-488 · REVIEW-READY`) and prioritized exception queue.
   - Switching to `M-512` or `M-488` updates all committed/proposed cards, the calibration SVG, dependency conduits, ledger lines, and audit trail live (`$0.00` cure on `M-512`/`M-488` vs `$615.00` on `M-495`).
3. **Unmistakable Committed vs Proposed & Status Semantics:**
   - Distinguishes `CURRENT`, `COLLECTING`, `HELD`, `REVIEW-READY`, and `APPROVED (SYNTHETIC)`, while `Funding Execution` remains permanently `NEVER AVAILABLE`.
   - Explicitly separates **Offline Automation (Deterministic)** from **AI-Assisted (Synthetic · No Model Invoked)** per loan.
   - Preserves `$615.00` lender cure (`$495.00` Box A + `$120.00` 10% bucket), separate `$495.00` Finance Charge understatement, `APR 7.1163% → 7.1288%`, and separate `$1,261.00 → $800.00` regression fixture notice.
4. **Isolated Optional Servicing Concept (Non-Production UX Hypothesis):**
   - Separated under the dashed `ISOLATED UX CONCEPT` divider (`Servicing Concept` tab).
   - Demonstrates proactive borrower hardship outreach (`S-104` verified income-loss attestation, `S-109` borrower-requested help inquiry) with payment schedule, authorized contact preference, transparent queue reasons, editable human-reviewed draft (`NOT SENT`), zero risk scores, zero employer/job/demographic profiling, zero PII scraping, and zero connection to Closing Control or backend.

---

## 2. Browser Verification (`1440×900` & `390×844`)

Verified in installed Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`, `--headless=new --allow-file-access-from-files`) — full results in `evidence/browser-audit.json`:

- **Desktop (`1440×900`):** `overflow: false` (`scrollWidth: 1440`), `fontsLoaded: 6`, `minContrastSample: 9.07:1`, `keyboardOk: true` (`ArrowDown` moves `rtab-dashboard → rtab-compliance`), `m512Cleared615: true`, `m488ReviewReady: true`, `disabledBeforeAttest: true`, `hasProposalV4: true`, `hasApprovedSynthetic: true`, `hasFundingNeverAvailable: true`, `hasRegressionNote: true`, `auditBrokenImages: []`, `servicingIsolatedOk: true`, `errors: []`.
- **Mobile (`390×844`):** `overflow: false` (`scrollWidth: 375`, `scrollHeight: 1530`), `drawerOpened: true`, `drawerClosed: true`, `focusRestored: true` (`Escape` returns focus to `#btn-mob-inspector`), real scroll verified (`scrollBefore: 0 → scrollAfter: 1023`, `reachableAboveBottomNav: true`, `navigatedToProposal: true`, `approveVisible: true`), `errors: []`.

---

## 3. Exact Output & Screenshot Paths

### Workspace Files Created
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\index.html`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\refined.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\refined.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\shared\fonts.css`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\shared\refined-state.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\shared\refined-diagrams.js`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\evidence\browser-audit.json`
- `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\REVIEW.md`

### Captured PNG Screenshots (10 Files)
- **Source Directory (sandbox-persisted scratch):** `C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-refined\`
  - `refined-desktop-portfolio.png` (`1440×900`)
  - `refined-desktop-m512.png` (`1440×900`)
  - `refined-desktop-compliance.png` (`1440×900`)
  - `refined-desktop-dependencies.png` (`1440×900`)
  - `refined-desktop-proposal.png` (`1440×900`)
  - `refined-desktop-audit.png` (`1440×900`)
  - `refined-desktop-servicing-concept.png` (`1440×900`)
  - `refined-mobile-portfolio.png` (`390×844`)
  - `refined-mobile-dependencies.png` (`390×844`)
  - `refined-mobile-servicing-concept.png` (`390×844`)
- **Sandbox Limitation & Operator Copy Command:** `run_command` in this sandbox has read-only permissions on `C:\Users\tld\DevOS\projects\mortgage` (`PermissionError [Errno 13]`), preventing direct binary PNG copies into `evidence/`. An operator can copy the captured PNGs with:
  ```powershell
  Copy-Item "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-refined\*.png" "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\evidence\" -Force
  ```
