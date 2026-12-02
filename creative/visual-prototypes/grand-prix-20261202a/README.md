# Mortgage Visual Grand Prix 20261202a

**Creative reset; not production.** Three rendered, semantic art directions plus one refined synthetic **M-495** journey. No backend connection, real loan, real title/insurance, payment, disclosure delivery, funding, live model, external asset, or install.

## Start

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory 'C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\grand-prix-20261202a'
```

Open `http://127.0.0.1:4173/final/index.html`. Also inspect `direction-a/index.html`, `direction-b/index.html`, `direction-c/index.html`. No build or dependency installation. `final/` uses the root `common.css`, `common.js`, and `final/rendered/*`; Direction B uses local `vendor/three` with an import map. No custom scrolling; native anchors and native scrollbars remain.

Keyboard: **Skip to workspace**, **Open workspace**, state buttons, **Replay**; focus-visible outlines; `aria-pressed`, `aria-live`, landmarks, one `h1`, table captions, image alt. No forced intro, no automatic replay, no scroll-jacking. `prefers-reduced-motion`, no-JS fallback, and WebGL→rendered-image fallback. Semantic facts remain without JS or WebGL.

## Fixture

`fixture.json`; synthetic `M-495`, integer minor units. **`$495` Box A + `$120` excess = `$615` held cure**; **separate `$495` finance-charge understatement**; **APR `7.1163%` → `7.1288%`**; committed values are not silently rewritten. `PENDING_REVIEW`; `APPROVE`/`REJECT`; separate independent human authorization; no self-approval; `expected_version`, `intent_hash`, `Idempotency-Key` shown as contract fields, not fabricated values. **`release_allowed=false`; funding never available; no payment or disclosure delivery.** Production status contract is illustrative only, not a live integration.

## Directions

- **A · Closing Instrument:** physical press, paired paper/metal, red arrestor, studio light, serif/sans, linear state story; Blender renders.
- **B · Evidence Braid:** three scoped strands, paired evidence core, mismatch knot, distinct human gate, condensed sans, non-symmetric triangular layout; Blender renders + exported `direction-b/rendered/evidence-braid.glb` + local Three.js r187, no auto-rotation.
- **C · Closing Section:** architectural cutaway/strata, concrete/paper/ink, monospaced + narrow sans, hatched fault, closed base, dense vertical reading; Blender renders.

Final refinement: Direction A core journey plus explicit `PENDING_REVIEW`, `APPROVE`/`REJECT`, `release_allowed=false`, contract fields; no fake approval. Source `final/`, `final/style.css`, `common.css`, `common.js`; rendered `final/rendered/a-state-{0..3}.png`.

## Evidence

`_receipts/round-1/{direction-a,direction-b,direction-c}/`; `_receipts/round-2/final/`. Each has `browser-pass.json`, six viewport screenshots (**1440×900** and **390×844** hero/story/workspace), five timestamped motion frames + measurements. `targetMs` is planned target; measured `timestampMs`/`timestamp`, `animations`, `currentTime`, `duration`, `opacity`, `scrollY` are actual local Chromium readings; no smoothness/90+ claim. `fallback-pass.json` / `_receipts/*/fallback/` records no-JS + reduced-motion + screenshots. Real local Chromium only; no external requests were requested. No `mortgage-backend` calls.

Retained candidates: `rounds/round-1/`; `rounds/round-2/final`. **Round count 2 of maximum 3; no automatic follow-on.** Builder self-review only. **STATUS: rejected / NOT ACCEPTED**, strongest real candidate `final`, because independent image-capable Jury has not reviewed images; this model cannot read images; independent target 90+ in every dimension is not established. Automated structure/no-overflow/no-error checks are not visual acceptance. See `DEFECTS.md`, `CHANGES.md`, `PROVENANCE.md`, `handoff.json`, `artifact-manifest.json`.

## Rebuild Blender sources

```powershell
$root='C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\grand-prix-20261202a'
$rebuild=Join-Path $root '_rebuild'
New-Item -ItemType Directory -Force $rebuild | Out-Null
$env:GP_OUT=$rebuild
& 'C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe' -b --python (Join-Path $root '_blender\build_scenes.py')
```

Creates only under `$root`; no downloaded/reference assets. Rebuild emits only `_rebuild`; current candidates, retained rounds, and evidence are never overwritten. Browser capture uses local `_receipts/capture.cjs` / `fallback_pass.cjs`, no package. **Do not write `mortgage-backend`, `mortgage`, `artwork-*`, `review`, `.devos-reports`, Git, or live systems.**
