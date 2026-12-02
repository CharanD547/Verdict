# Provenance and source paths

## Output-only

Everything generated is under `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\grand-prix-20261202a`. No `mortgage-backend` writes; no other agent workspace; no DevOS config; no Git; no external system. Local server reads output only. Chrome profile + receipts + Blender `.blend` + temporary captures inside output. `_chrome-profile` is not artwork.

## Authored here

- `common.css`, `common.js`, `direction-a/*`, `direction-b/*`, `direction-c/*`, `final/*`.
- `_blender/build_scenes.py`: procedural geometry/materials/light/camera; no downloaded textures/models. Blender output `_blender/direction-{a,b,c}.blend`, `direction-{a,b,c}/rendered/*.png`, `direction-b/rendered/evidence-braid.glb`.
- `_receipts/capture.cjs`, `_receipts/fallback_pass.cjs`, local CDP; generated receipts/screenshots.
- `fixture.json`, README/defects/changes/provenance/handoff/manifest.

## Read-only references (not assets)

- Existing **FRMS production contract**: `C:\Users\tld\DevOS\projects\mortgage-backend\docs\production\ACCEPTANCE.md`, `...\docs\production\DECISIONS.md`, `...\docs\openapi.json`, `...\src\mortgage\contracts.py`, `...\src\mortgage\arbiter`, `...\src\mortgage\services\proposals.py`.
- **Calibrated Ledger**: `C:\Users\tld\DevOS\projects\mortgage-backend\frontend\workspace\js\views\ledger.js`, `...\views\decide.js`, `...\js\api.js`; `PENDING_REVIEW`, `APPROVED/REJECTED`, `STALE/EXPIRED`, `APPROVE/REJECT`, `intent_hash`, `expected_version`, `Idempotency-Key`, `release_allowed=false`, no funding.
- Synthetic scenario: `C:\Users\tld\DevOS\projects\mortgage-backend\fixtures\synthetic\scenario_c\loan.json`; `...\tools\run_scenarios.py`; `...\evidence\api-examples.json`; M-495 values `49500`, `12000`, `61500`, `49500`, `7.1163`, `7.1288`. No fabricated other loans.
- Existing prototypes/artwork read-only: `C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-final-20261201`, `...\workspace-mobile-polish-20261201`, `...\artwork-v4`, `...\artwork-v5.2-cinematic`, `mortgage\artwork-*`; no clone/install/reference branding.
- Local proven motion/3D reference inspected; no GSAP/Lenis dependency added. Implementation uses native CSS transitions + no custom scrolling. No external `Playwright`.

## Local dependency copied unmodified

**Three.js r187.0 MIT** source `C:\Users\tld\DevOS\environment\DevOS\design-library\v2\vendor\three` → `vendor/three`; `vendor/three/LICENSE`; `build/three.module.js`, `examples/jsm/loaders/GLTFLoader.js` + dependencies. No npm install. No CDN. No external texture. No other third-party artwork.

**Blender 5.2.5 LTS** executable `C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe`; procedural geometry only. Local **Chromium** `C:\Program Files\Google\Chrome\Application\chrome.exe`, local server `127.0.0.1:4173`, CDP `127.0.0.1:9222`; no sandbox bypass. No paid inference or external service.

## Reference URLs (inspiration / documentation only; not fetched; not copied)

- Blender `https://www.blender.org/download/`, `https://docs.blender.org/manual/en/latest/`
- Three.js `https://threejs.org/docs/`, `https://github.com/mrdoob/three.js`
- glTF 2.0 `https://www.khronos.org/gltf/`, `https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html`
- Accessibility `https://www.w3.org/WAI/WCAG22/quickref/`, `https://www.w3.org/TR/WCAG22/`
- Motion `https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html`, `https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion`
- Existing local contract references above; no production claim. Unavailable/unfetched sources are distinguished, not treated as verified.

## Status

Synthetic creative artifact; **rejected / not accepted**, not production-ready, no independent Jury, no `90+` score. No live funding or disclosure action. No model/product/maker identity claim.
