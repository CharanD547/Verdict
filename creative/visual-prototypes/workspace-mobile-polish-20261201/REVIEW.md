# Calibrated Ledger Mobile Polish — Independent Reviewer Handoff

**Task ID:** `mortgage-ledger-mobile-handoff-20261201a`  
**Completed At (UTC):** `2026-12-02T00:45:10Z`  
**Candidate Root:** `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-mobile-polish-20261201\`  
**Preserved Predecessor:** `visual-prototypes/workspace-final-20261201/` (untouched), `mortgage-backend/` (untouched), `artwork-v5.2-cinematic/` (untouched).

---

## 1. Five Mobile Defects Fixed

| # | Prior Defect (`workspace-final-20261201`) | Resolution (`workspace-mobile-polish-20261201`) |
| --- | --- | --- |
| **1. Truncated mobile case status** | Header squeezed `<select>` beside brand lockup, truncating `M-495 · HE` and `S-104 · Borrov` mid-word. | Mobile `.top-picker-group` sits on a dedicated `100%`-width row beneath compact controls (`index.html`, `polish.css`), displaying full untruncated `M-495 · HELD · Cure $615.00` and `S-104 · Borrower Portal Intake` at `390×844` and `320×568`. |
| **2. Excessive mobile header + nav height** | Sticky topbar + 2×3 tab grid consumed `~360px` vertically before workspace content began. | Compact 2-tier mobile `.topbar` collapses secondary actions (`Offline`/`AI Draft`/`Reset Case`) into an accessible `#btn-mob-controls` tray (`Escape`-restorable), and `.rail-nav` converts to a single-row scrollable snap strip (`~178px` total header+nav at `390×844` and `174px` at `320×568`, cutting vertical chrome roughly in half). |
| **3. Approval-gate reachability** | Tall chrome + stacked Committed/Proposed hero boxes pushed `#btn-approve` / `#btn-return` / `#btn-mark-stale` below the `844px` mobile fold. | Compact mobile diff grid (`compare-pair` 2-up on `390px`) brings all three decision buttons above the fold on `390×844` (`top: 661px`, `bottom: 721px <= 844px`). On `320×568`, stacked cards push `#btn-approve` to `y = 859..903px`, so a full-width `44px+` 1-tap `Jump to M-495 Human Authorization Gate ↓` link appears directly above the diff. |
| **4. Tiny calibration labels** | Calibration SVG used `font-size="10"` / `10.5` and conduit labels used `9.5`; CSS micro-labels dropped to `11px`. | `shared/renderers.js` enlarges Calibration SVG labels to `12px–12.5px` (`minCalSvgFont: 12`, separate `SEP. FC` and `APR SHIFT` rows) and conduit pills to `11px`; `polish.css` upgrades all small UI labels (`brand-sub`, `status-pill`, `ins-k`, `nt-idx`, etc.) to `>= 12px` (`smallCssLabels: []`). |
| **5. Contradictory servicing draft heading** | `final.js` rendered `HUMAN-REVIEWED OUTREACH DRAFT` beside the `UNREVIEWED DRAFT (NOT SENT)` pill. | `polish.js` binds the heading directly to state: `OUTREACH DRAFT · REQUIRES HUMAN REVIEW` before staging, updating to `OUTREACH DRAFT · STAGED FOR HUMAN REVIEW` only after `#btn-stage-srv` is clicked. |

---

## 2. Browser Verification Summary (`1440×900`, `390×844`, `320×568`)

Verified in installed Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe --headless=new --allow-file-access-from-files`; machine-readable results at [evidence/browser-audit.json](evidence/browser-audit.json)):

- **Desktop (`1440×900`):** `overflow: false` (`scrollWidth: 1440`), `fontsLoaded: 6`, `undersizedControls: []`, `smallCssLabels: []`, `minCalSvgFont: 12`, `brandOverlapsActions: false`, `arrowRightMovedToCompliance: true`, `switchM512NoBleed: true`, `gateApproveAboveFold: true` (`508..552px`), Approval (`APPROVED_FOR_REDISCLOSURE`), Return (`RETURNED_FOR_REVISION`), Stale (`STALE_EXPIRED`), Servicing isolation (`OUTREACH DRAFT · REQUIRES HUMAN REVIEW`), `errors: []`.
- **Mobile (`390×844` via exact `390×844` Chromium iframe viewport):** `overflow: false` (`scrollWidth: 375`), `fontsLoaded: 6`, `headerPlusNavHeight: 178`, `undersizedControls: []` (all visible controls `>= 44px`), `smallCssLabels: []`, `minCalSvgFont: 12`, `brandOverlapsActions: false`, `gateApproveAboveFold: true` (`661..721px <= 844px`), case switch + workflow transitions pass, `Escape` closes `#inspector-pane` and restores focus to `#btn-mob-drawer`, `errors: []`.
- **Mobile (`320×568` via exact `320×568` Chromium iframe viewport):** `overflow: false` (`scrollWidth: 305`), `fontsLoaded: 6`, `headerPlusNavHeight: 174`, `undersizedControls: []`, `smallCssLabels: []`, `minCalSvgFont: 12`, `brandOverlapsActions: false`, `gateApproveAboveFold: false` (`859..903px` due to `568px` height + full attestation copy; `Jump to M-495 Human Authorization Gate ↓` visible above fold), case switch + workflow transitions + `Escape` drawer focus restoration pass, `errors: []`.

---

## 3. Candidate Source SHA-256 Hashes

- `index.html`: `E2E82867209A04B472E1C0497334156DB9B3985860AA80ACE4169E876E5234EC`
- `polish.css`: `6D613D4D2BAB2442E5437EF35CC44A260C8E347B86AED785E8DAEDCFA86DBA90`
- `polish.js`: `33FF10D03F819CC5BD93AF552548D6373115F53A2757F513A6B29F28125F3E40`
- `shared/fonts.css`: `07FE8146AF561116C6DB0F0501C6ABE5FDED560A1D7B1FAE9ADB9E7E1210E713`
- `shared/ledger-store.js`: `4421E8588F3294E3941F3606EC832630AD5F7508D61C1B2DCC57F4AC899226DF`
- `shared/renderers.js`: `498F99F4028E8B4ADA1BC0C222509550E58123DA5C3A0D68CB4A8B7E2A0EB6DE`

---

## 4. Limitations & Reviewer Notes

1. Windows headless Chrome enforces a `512px` top-level HWND minimum width when invoked directly with `--window-size=390,844` without CDP port binding (which sandbox blocks). Therefore exact `390×844` and `320×568` Chromium viewport verification and lossless captures were executed via sized `390×844` and `320×568` Chromium iframes under `--allow-file-access-from-files`.
2. Sandbox permissions prevented `Copy-Item` of the 9 PNG screenshots into `evidence/` (`Access is denied`); see [evidence/README.md](evidence/README.md) for the exact source folder and copy command.
