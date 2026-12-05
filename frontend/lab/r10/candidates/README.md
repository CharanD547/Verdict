# Verdict — two consolidated candidates (Round 11)

Two complete public and operational candidates built on the **one accepted application
core** from Round 9 (`frontend/lab/r7/core`: one API client, one permission model, one
workflow, one set of contracts). The shared Round 11 workspace lives in
`frontend/lab/r10/shared/ws/`; each candidate sets a composition, not a second app.

Nothing in this folder is production. The production dossier, production workspace and
the isolated backend repository are untouched.

## Local routes

```text
# API (disposable synthetic workspace, already running)
APP_ENV=local DEMO_MODE=false STATIC_DEMO_TOKENS=false EMBED_WORKER=true \
DATABASE_URL="sqlite:///C:/Users/tld/DevOS/projects/Verdict/var/r9-workspace/workspace.db" \
ARTIFACT_DIR="C:/Users/tld/DevOS/projects/Verdict/var/r9-workspace/artifacts" \
uv run --locked uvicorn mortgage.api.app:app --host 127.0.0.1 --port 8093

# Frontend sandbox + same-origin /v1 proxy
VERDICT_API_PORT=8093 python tools/lab_server.py --port 8768 --directory frontend
```

| Surface | URL |
| --- | --- |
| Candidate index | http://127.0.0.1:8768/lab/r10/candidates/ |
| **C1 Blackglass** | http://127.0.0.1:8768/lab/r10/candidates/c1/ |
| C1 access | http://127.0.0.1:8768/lab/r10/candidates/c1/signin.html |
| C1 workspace | http://127.0.0.1:8768/lab/r10/candidates/c1/app.html#/overview |
| **C2 Plumb** | http://127.0.0.1:8768/lab/r10/candidates/c2/ |
| C2 access | http://127.0.0.1:8768/lab/r10/candidates/c2/signin.html |
| C2 workspace | http://127.0.0.1:8768/lab/r10/candidates/c2/app.html#/overview |
| Alternatives preserved | `/lab/r10/v02/` (Monograph), `/lab/r10/v03/` (Section) |

Synthetic R11 credentials and the zero-loan office live only in the disposable
workspace. No credential, invitation code or session cookie appears in this folder or
in any capture.

## The two compositions

* **C1 — Blackglass Professional (instrument).** A dark working surface: full-bleed A01
  precision mechanism in the hero, case figures as instrument readouts, a three-pane
  examination (finding index, fee table, selected finding), a queue beside the mission,
  and a decision sheet that reads like a signed instrument. A03 structural plate remains
  in the method, on request.
* **C2 — Plumb / Monograph hybrid (ledger).** Paper and rules: a pinned A05 portrait
  carrying 495 + 120 with the total in page type, a desktop A05 cinema band, case figures
  as a printed register, a two-pane examination with the selected finding below the
  table, and a paper decision sheet under a register row. Whitespace is measurement, not
  emptiness.

The interaction hierarchy differs as well as the look: C1 keeps the selected finding in
a fixed right-hand instrument; C2 moves it under the table as an annotation. C1 opens
the decision as a side instrument; C2 sets it as a full-width document.

## What is integrated

| Candidate | Hero | Secondary | Homepage grammar |
| --- | --- | --- | --- |
| C1 | A01 Precision Lock, full-bleed | A03 structural plate, on request | Film surface, black glass, instrument bands |
| C2 | A05 portrait equation, pinned still | A05 desktop type film, cinema band | Printed rules, red annotation, ledger columns |

## Financial example

Both homepages state the same representative cure and keep the other remedy separate:

```text
Underwriting fee   1,150.68 -> 1,645.68   +495.00   zero tolerance
Appraisal fee        650.00 ->   770.00   +120.00   ten-percent bucket
Total fee cure                             615.00   = 495 + 120
Finance charge understatement              494.88   separate finding
APR disclosed / computed          7.1163% / 7.1288%  separate finding
```

$494.88 is never added to $615, and the APR movement is not folded into either. No
principal is mixed into the cure. The workspace displays the server's figures; the
browser does not recompute authoritative financial values.

## Motion files

Media served from `media/` (h264, faststart, no audio):

| File | Dimensions | Duration | Use |
| --- | --- | --- | --- |
| `a01-master-1280x720.mp4` | 1280×720 | 9.0 s | C1 full-bleed hero (599 KB) |
| `a01-master-poster.jpg` | 1440×810 | — | C1 poster and reduced-motion still (62 KB) |
| `a05-portrait.mp4` | 720×1280 | 8.0 s | C2 pinned hero |
| `a05-desktop.mp4` | 1280×720 | 8.0 s | C2 cinema band |
| `a05-band-poster.jpg` | 1280×720 | — | C2 band still (495.00, honest alt) |
| `a02-optical.mp4` | 960×540 | 9.0 s | Optical method preview |
| `a03-960.mp4` | 960×540 | 8.0 s | C1 structural plate (R10 asset) |

The A01 master is rendered from the corrected R11 scene and replaces the earlier
960×540 web asset as the C1 hero; its 1440×810 master and 720×1280 portrait live in
`var/motion/r11/a01v2/`. A05 contains only `495.00 + 120.00 = 615.00`; the finance
charge and APR are absent from the film by design.

Playback: muted, `playsinline`, both heroes attempt autoplay when
`prefers-reduced-motion: no-preference`; explicit Play/Pause, Replay and Skip; progress
from `timeupdate`; the hero pauses when the film leaves the viewport; the still is shown
under reduced motion or after Skip. Secondary films have `preload="none"`; the C2 band
is click-to-play.

## Verification

Harnesses: `tools/r11_home_shots.mjs` and `tools/r11_final_pages.mjs` (headless Chrome
over CDP, exact device metrics, console and failed-request capture). Evidence:
`var/r11/final/` and `var/r11/final/pages.json`.

- Home and sign-in captured at **1440×900, 1280×800, 768×1024, 390×844** for both
  candidates; every capture had 0 console errors, 0 failed requests and
  `scrollWidth === innerWidth`.
- Workspace routes captured at all four sizes: overview, loans, new loan, examination,
  documents, correction, tasks, activity, settings and approvals. The zero-loan office
  was captured separately in both compositions at all four sizes. 120 captures total.
- Sign-in was exercised through each candidate's own form; it lands on
  `app.html#/overview`. Signed-out app access redirects to the access page.
- The creation form was exercised end to end: it created `SYN-R11-0615-C` at version 1,
  the sample Closing Disclosure processed to version 2, and the server returned HELD
  with real findings. The form now records the Loan Estimate's amount financed
  separately from the principal.
- An unevaluated case says "No reconciliation exists yet"; it does not claim that no
  finding remains before an evaluation exists.
- Approval was exercised against the server, not mocked: a proposal was **rejected**
  (`REJECTED`, version unchanged, cure credit 0, reason `EVIDENCE_INSUFFICIENT`) and
  another **approved** (`APPROVED`, version 2 -> 3, cure credit 61,500).
- The counterparty loop was exercised in both compositions: an invitation is accepted
  through the candidate's own form, routed to `app.html#/task/{id}`, submitted with the
  permitted insurance fields and returned `VALIDATED`. The receipt survives a hard
  reload by restoring the normalized submission per task, and both compositions pass
  that reload check. Evidence: `var/r11/final/counterparty.json`,
  `c1-counterparty-reload.png`, `c2-counterparty-reload.png`. A and B advanced to v6
  `REVIEW_READY` after binder evidence; C remains `HELD` on the 139,050 cure shortfall.
- The correction surface now distinguishes a covered cure from an actionable one: it
  offers evidence or a readiness proposal instead of a no-op correction. The examination
  opens on the first blocking finding, and activity labels/actor names are humanised.
- A consolidated read-only journey passed **24/24** steps with 0 console errors
  (`var/r11/final/journey.json`): both homepages, both access pages, closer workspace,
  creation, A/B/C case tabs, tasks, activity, approver queue, admin access, empty office
  and signed-out redirect.
- Homepage full-page records: `var/r11/final/c1-home-full-final.png` and
  `c2-home-full-final.png`. Decision evidence: `var/r11/decisions/`.

## Accessibility and performance

- Skip link, semantic landmarks, visible focus rings, labelled video elements and alt
  text on fallback stills.
- Controls are 34–44 px high (40 px+ on touch); reduced motion is honoured in CSS and
  JavaScript.
- No framework and no runtime dependencies; each homepage is one HTML file with small
  inline JavaScript.
- Hero media is delivered at 720p/810p classes; secondary films are deferred; posters
  are small JPEGs. No WebGL and no cinematic inside the workspace.

## Asset provenance

Rendered in Blender 5.2.5 (Cycles/OptiX), 24 fps, by `tools/motion_r11/`. Sources:
`var/motion/r11/{a01v2,a02,a05v2}/*.blend`; Round 10 sources were not modified.
Materials: ambientCG **CC0** (Metal048A, Concrete048), Poly Haven **CC0**
(studio_small_09 HDRI), procedural machined steel. Typeface: Bahnschrift (installed
Windows font, baked into the scenes). No third-party models or footage. Per-scene
receipts, including defects, are in `var/motion/r11/*/receipt.json`.

## Known limitations

1. No 1920×1080 master or 1080×1920 portrait. A01 and A05 are delivered at 1440×810
   (A01 web: 1280×720) and 720×1280; these are render resolutions, not upscales.
2. A03 was not rebuilt with a new structure; the R10 plate is labelled as an earlier
   sequence. A06 remains diagnostics only and is rejected for production.
3. A05's 16:9 frame places 615 low with a large dark upper field; the portrait is the
   stronger composition, and the page carries the equation in type.
4. The case tab strip scrolls horizontally on a 390 px screen; History is reached by
   scrolling rather than wrapping.
5. The counterparty task and audit detail are shared-core surfaces rather than
   composition-specific redesigns, though both were exercised end to end in each
   candidate and pass at all four widths.
6. The peer task endpoint does not return submissions. The receipt survives a reload on
   the submitting device from a browser-saved normalized copy; a new browser sees the
   validated state without the field copy and the page says so. No receipt timestamp is
   shown unless the server supplied one.

## Candid comparison with production

Better than `frontend/dossier` / `frontend/workspace`: the fold carries a product film
with readable messaging; financial figures are treated as the subject; the arithmetic
is presented as two fee buckets plus a separate remedy; status language is plain; the
workspace is denser without decorative chrome. The two candidates are materially
different compositions, not recolours.

Still inferior: neither candidate replaces production, and the long tail remains
shared-core styling. There is no 1080 master and no new A03/A06 sequence. The R11 workspace is synthetic and disposable; it currently holds three cases (A and B
for the approval acceptance paths, C for the creation/intake path).
