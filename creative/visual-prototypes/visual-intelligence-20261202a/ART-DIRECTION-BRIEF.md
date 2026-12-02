# Image-First Art Direction Brief — Mortgage Closing Instrument (`visual-intelligence-20261202a`)

## 1. Selected Direction & Reference Benchmarks
**Single Cohesive Direction:** *The Convergent Compliance Instrument & Calibrated Ledger* — uniting a **full-bleed machined radial mechanical instrument** (continuous horizon `#070a0f -> #0d1218` obsidian studio stage, reusing `closing-engine-v4` radial geometry + `v5.1` anodized brass/steel/ruby-crimson material calibration) directly into the **interactive Calibrated Ledger Workspace** (modeled on `workspace-mobile-polish-20261201`).

- **Reference Benchmarks (Design Craft Targets — general industry benchmarks; no unverified live URL claims):**
  - **Lusion:** Seamless dark-canvas WebGL/Three.js camera & lighting horizon integration with zero hard `<div>` box borders around 3D scenes.
  - **Apple Pro Hardware Reveals:** Anodized metallic specularity, chamfered edges catching subtle cool rim light, restrained deceleration (`cubic-bezier(0.22, 1, 0.36, 1)`), and unmistakable silhouette.
  - **Stripe / Linear:** High-signal tabular typography, immediate visual hierarchy separating cure totals (`$615.00`) from separate finance-charge understatements (`$495.00`), crisp `>= 44px` interactive controls, and keyboard accessibility.

---

## 2. Layout Proportions & Typographic Discipline

### Desktop (`1440×900`)
- **Full-Bleed Unified Studio Stage (`100vw × 100vh`, `min-height: 780px`):**
  - Background `#070a0f` with subtle radial studio lighting behind the mechanism centered at `(66%, 50%)` so the dark brushed studio ground vanishes imperceptibly into HTML canvas—**never** frame 3D inside a dark rectangle on a cream card.
  - **Left Editorial Zone (`left: 52px`, `width: min(460px, 38vw)`):**
    - Eyebrow (`12px` `JBMono`, uppercase, `letter-spacing: 0.12em`, brass `#c9b590`): `CLOSING CONTROL · LOAN M-495 · SYNTHETIC`
    - Display Headline (`Instrument Serif` + `Host Grotesk`, `clamp(42px, 3.9vw, 56px)`, `line-height: 1.04`, `word-break: normal; overflow-wrap: normal; hyphens: none`):
      - Line 1 (italic cream): *"Discrepancies"*
      - Line 2 (roman warm ivory): *"stop closing."*
      - Line 3 (crimson/brass accent): *"Nothing releases funds."*
      - **Hard Guarantee:** Zero mid-word breaks at `1440px`, `1280px`, or `390px`.
    - Concise Deck (`15px`, `#c7d0dc`, max `40ch`), immediately followed inside the `900px` viewport by:
      - **Compact Cure Telemetry Bar:** `+$615.00` TRID cure held (`+$495.00 Box A` + `+$120.00 10% excess`), separated cleanly from `-$495.00` Finance Charge (`APR 7.1163% → 7.1288%`), plus **`HUMAN AUTH REQUIRED`** badge and **`FUNDING: NEVER AVAILABLE`**.
      - Primary CTA: `Inspect M-495 Ledger & Gate →` + Secondary CTA: `Scrub Mechanism`.

### Mobile (`390×844` and `320×568`)
- Decoupled CSS Grid column flow (zero text over 3D geometry collision):
  1. Compact Masthead (`<= 56px`): Title + `HUMAN AUTH REQUIRED` pill (`>= 12px` font).
  2. Crisp Editorial Copy (`~150px`): Non-breaking headline (`30px–34px`), compact deck, and `$615.00` cure pill strip.
  3. **Bounded Seamless 3D Plate (`aspect-ratio: 16 / 10`, zero white-box border, soft top/bottom studio gradient)**: shows all 3 converging carriages, central arbiter aperture gear, and crimson arrestor latch clearly within the first `640px`.
  4. Horizontal Stage Controls + Primary Workspace CTA visible within the `844px` fold (`min-height: 44px`).

---

## 3. Asset-Level Blender Specification (`High -> Low -> UV -> Baked PBR -> Multi-Clip GLB`)

Replace primitive cubes/planes with an exact 5-assembly mechanical Closing Instrument exported cleanly from Blender Cycles (`blender/export_closing_instrument_glb.py`):

| Mesh Node Name (Exact GLB Hierarchy) | Geometric Detail & Bevels | Material & Map Recipe | Mechanical Meaning |
| :--- | :--- | :--- | :--- |
| `Base_DatumPlinth` | Octagonal chamfered machined base (`bevel >= 0.015m`, weighted normals) sitting seamlessly on dark horizon. | `Marble016` / brushed dark `Metal009` (`metallic: 0.90`, `roughness: 0.36`, baked 2K Normal/AO/Roughness). | Grounded deterministic settlement engine frame. |
| `Pod_01_LenderCD`, `Pod_02_TitleEscrow`, `Pod_03_HazardIns` | Three machined radial evidence sleds sliding on twin lapped steel guide rails (`0.014m` shafts, brass micrometer lead screws & knurled collars). | Brushed Titanium (`Metal051A`, `rough: 0.28`) + Smoked Walnut/Brass datum plaque inlays + Sapphire optic datum lens (`IOR 1.50`). | Lender CD (`+$495 Box A`), Title (`+$120 10%`), & Hazard evidence converging independently. |
| `Ring_ArbiterAperture` & `Gear_ToleranceIndex` | Concentric `32`-tooth involute brass tolerance gear + satin dark steel outer collar (`0.003m` chamfered teeth). | Brushed C360 Brass (`Metal009`, `metallic: 0.98`, anisotropic `0.35`, baked Normal/Roughness). | Deterministic TRID & APR arbiter indexing discrepancy. |
| `Bar_PolicyArrestor` & `Wafer_OpticalStop` | Heavy anodized deep-ruby arresting caliper bridge straddling twin steel rods with subtle linear crimson optical datum wafer. | `ArrestorCrimsonV51` (`base: (0.38, 0.018, 0.014)`, `metallic: 0.90`, `rough: 0.22`, clearcoat `0.35`, **zero pink washout**); wafer emission `<= 1.2` (`AgX High Contrast`). | Physically drops to lock release open when discrepancies occur (`$615.00` + `$495.00` FC). |
| `Chamber_HumanGate` & `Deadbolt_FundingLock` | Separate isolated downstream brass sign-off cam + permanently open/severed chrome interlock gap (`0.52m` physical air break). | Brushed Steel (`Metal034`) + recessed matte charcoal warning plate (`NEVER AVAILABLE`). | Independent human review is required; automated funding path is physically disconnected. |

- **Lighting & Color Management:**
  - Blender Cycles GPU (`OPTIX` verified when permitted), `AgX - High Contrast`, `exposure = -0.22`.
  - Studio 3-point rig: warm raking key (`-12, -10, 7.5`, `3200K`, spread `46°`), cool steel rim (`11, 10, 8.5`, `6800K` soft reflection edge catch), overhead skylight (`1200 W`, hidden from camera/glossy planes to prevent clipped white rectangles).
  - Three.js Real-Time Parity: `ACESFilmicToneMapping`, `toneMappingExposure = 0.92`, `PMREMGenerator` neutral studio environment + directional warm key & cool rim lights matching Blender rig; static Cycles high-res still + poster fallback when WebGL2 unavailable or `prefers-reduced-motion: reduce` is active.

---

## 4. Choreographed 4-Beat Motion & Seamless Workspace Transition

Continuous timeline (`8.0s`, **4 named GLTF clips** + synced HTML overlay state; never autoplay audio, never force blocking intro):
1. **`01_Converge` (`0.0s–2.2s`):** Three radial sleds (`Pod_01_LenderCD`, `Pod_02_TitleEscrow`, `Pod_03_HazardIns`) glide inward along lapped rails toward the central arbiter turret (`easeOutCubic`).
2. **`02_Align_Check` (`2.2s–4.4s`):** `Gear_ToleranceIndex` rotates `-42°` indexing Box A (`+$495.00`) + 10% bucket (`+$120.00`), while HTML highlights the separate `$495.00` finance-charge shift (`APR 7.1163% → 7.1288%`).
3. **`03_Arrest_Drop` (`4.4s–6.2s`):** `Bar_PolicyArrestor` descends solidly onto the datum stop **halting** the mechanism (`Wafer_OpticalStop` illuminates crisp ruby crimson; `Deadbolt_FundingLock` remains visibly severed).
4. **`04_Human_Gate_Hold` (`6.2s–8.0s`):** Camera settles into balanced hero framing (`x: 66%` composition) opening cleanly into the interactive **Calibrated Ledger Workspace** (with instant Skip/Scrub controls and `prefers-reduced-motion` settled hold).

---

## 5. Clear Prototype Acceptance Criteria (For ChatGPT / Human Visual Confirmation)
1. **Desktop Hero (`1440×900`):** Zero mid-word breaks; headline + `$615.00` cure breakdown + primary CTA all above fold; full-bleed dark studio stage with **no** rectangular image box.
2. **Mobile Hero (`390×844`):** Headline + `$615.00` badge + full mechanism visual visible cleanly above fold with zero overlap and `>= 44px` controls.
3. **Interactive Story + 3D Continuity:** Clicking beats `1..4` drives actual 3D state/clip scrub (`01_Converge .. 04_Human_Gate_Hold`) and highlights matching M-495 mechanical parts, not static prose tabs.
4. **Functional Workspace:** Real `M-495` / `M-512` / `M-488` switching with zero bleed, Warm Parchment Closing Disclosure plate toggle, port-anchored dependency graph, and working `PENDING / APPROVED / RETURNED / STALE` human gate with `Funding: NEVER AVAILABLE`.
5. **Blender/GLB Proof:** High/low baked maps + Cycles OptiX storyboard renders + verified GLB animation clips (with graceful pre-rendered still/video fallback on low-power GPUs).
