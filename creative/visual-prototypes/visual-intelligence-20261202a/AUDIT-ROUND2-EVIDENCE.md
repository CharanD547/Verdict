# Round-2 Visual Inspection Audit & Asset Inventory (`grand-prix-20261202a`)

**Reviewed Screenshots (Inspected Directly via Image Input):**
1. `visual-prototypes/grand-prix-20261202a/_receipts/round-2/final/1440x900-hero.png`
2. `visual-prototypes/grand-prix-20261202a/_receipts/round-2/final/1440x900-story.png`
3. `visual-prototypes/grand-prix-20261202a/_receipts/round-2/final/1440x900-workspace.png`
4. `visual-prototypes/grand-prix-20261202a/_receipts/round-2/final/390x844-hero.png`

---

## 1. Observed Composition & Defects (Reject Decision — No Invented Scores)

| Screenshot | Direct Visual Observations | Concrete Defects Requiring Reset |
| :--- | :--- | :--- |
| **`1440x900-hero.png`** | Warm cream backdrop (`#edeae2` range), top utility rule (`CLOSING INSTRUMENT` left; `Replay mechanism` / `Open workspace` right). Left column oversized serif headline breaks **`Discrepanci / es`** mid-word across lines; deck copy clips at bottom edge of `900px` viewport without reaching hero CTAs. Right column places a sharp `#2c2d30` rectangle (`~620×390px`) containing two angled white card planes with black horizontal lines over a chamfered grey slab and a flat salmon-red bar on a post. | 1. **Mid-word typographic fracture** (`Discrepanci` / `es`).<br>2. **Detached dark box on cream page** breaks spatial continuity.<br>3. **Primitive un-textured geometry** (flat planes + uncalibrated salmon block) fails to communicate lender/title/hazard evidence or mechanical arrest.<br>4. **Above-fold CTA pushed below 900px**. |
| **`1440x900-story.png`** | Plain text heading (`Two documents. One check. A physical stop.`), 4 flat horizontal tab buttons (`Inputs`, `Align`, `Arrestor`, `Human review`), followed by a 2-column numbered prose list (`1. Lender + title + insurance`, `2. Deterministic discrepancy`, `3. Independent human authorization`) divided by thin horizontal lines. | **Ordinary text/button accordion masquerading as interactive story**: zero 3D canvas or spatial choreography synced to the 4 beats; relies purely on prose bullets. |
| **`1440x900-workspace.png`** | Static 4-row HTML comparison table (`Box A zero tolerance` `$0` / `$495` / `$495 cure`, `10% tolerance bucket` `+$120`, `Total cure` `$615 HELD`, `Finance charge` `understated $495`) paired beside a vertical red rule and static text card (`Separate independent review`, `PENDING_REVIEW; expected_version + intent_hash + Idempotency-Key; release_allowed=false.`). | **Flat static table & non-functional mock UI**: no case switching (`M-495` / `M-512` / `M-488`), no live Calibration SVG gauge, no Warm Parchment plate toggle, and no interactive human attestation gate. |
| **`390x844-hero.png`** | Mobile header wraps `CLOSING / INSTRUMENT` beside two cramped wrapped buttons; full headline + paragraph + 2 buttons + 4 lines of monospace telemetry fill `~580px`, pushing the dark 3D box down where its lower half and caption (`One mechanism: inputs -> align -> check -> arrestor. No funding stage.`) hit the bottom fold. | Top-heavy copy stack pushes the visual subject below the fold while retaining the detached rectangular frame and primitive slab illustration. |

**Audit Outcome:** **REJECT**. Round-2 Direction A fails artistic identity, typography discipline, 3D craft, motion choreography, and functional workspace proof.

---

## 2. Verified High-Quality Local Assets & Prototypes Worth Retaining

Direct inspection of prior local directories confirms production-grade assets already inside `mortgage/`:

| Asset / Prototype Path | Inspected Visual Strengths | What to Retain / Reuse |
| :--- | :--- | :--- |
| **`artwork-v4/direction-a/hero-desktop-clean.png`** & **`closing-engine-v4.blend`** | Machined obsidian-and-brushed-steel radial ring with golden brass inlays, inner gear teeth, twin lapped chrome guide rods, converging radial evidence carriages, and red caliper indicator sitting on a continuous dark brushed studio plane. | Retain the **3-pod converging mechanical closing instrument** concept (`Lender`, `Title & Escrow`, `Hazard Insurance` sliding along calibrated shafts into the central arbiter ring). |
| **`artwork-v5.1/direction-b/macro-01-policy-gate.png`** & **`suspended-estate-v51.blend`** | Deep ruby-crimson anodized collar (`ArrestorCrimsonV51`), machined titanium 28-tooth `LockGear` (`Metal051A`), brushed C360 brass (`Metal009`), lapped steel guide shafts (`Metal034`), subtle non-blooming optical hold beam (`PolicyHoldBeamV51`), HDRI studio lighting (`photo_studio_loft_hall_2k.exr`). | Adopt **exact material calibration & bevel tolerances** so the arrestor bar/collar reads as heavy machined anodized metal—never flat salmon pink. |
| **`v3-performance/evidence/mobile-dpr2-hero.png`** & **`media/film-2560.mp4`** | Crisp mobile framing (`CLOSING ENGINE.` + `$615.00 TOTAL LENDER CURE`), blue-grey radial aperture housing, engraved metal chamfers (`VERIFICATION ...`), and zero-margin visual edge bleed. | Retain clear numeric cure prominence (`$615.00`) paired with a compact visual stage above mobile fold. |
| **`visual-prototypes/workspace-mobile-polish-20261201/`** & **`workspace-final-20261201/`** | Verified dark Calibrated Ledger aesthetic (`#0a0c0e` / `#10151c` / `#c9b590` brass / `#e34837` crimson / `#f4efe6` parchment), Instrument Serif + Host Grotesk + JetBrains Mono, `>=12px` Calibration SVG (`final-desktop-approval.png`), `>=44px` touch controls, and working case/approval/parchment state machine. | Reuse **Calibrated Ledger state model, Warm Parchment Closing Disclosure plate, and interactive Human Authorization Gate** rather than a static 4-row table. |
| **`artwork-v4/fonts/`** | Bundled local `.woff2` fonts (`HostGrotesk-Latin`, `instrument-serif`, `instrument-serif-italic`, `Inter`, `JetBrainsMono-Regular`, `JetBrainsMono-Bold`). | Retain 100% local typography without network font requests. |
