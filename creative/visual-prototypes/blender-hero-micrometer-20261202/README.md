# Closing Arbiter Micrometer — Standalone 3D Hero Asset Pack

Original precision micrometer closing instrument built for the Mortgage Closing Control Plane hero (`Specimen M-495`), matching the design tokens `#090b10` (obsidian), brushed champagne-gold brass, satin steel, sapphire transmission glass, and `#c94b43` crimson lacquer exclusively on the physical arrestor & `HELD` datum arc.

## Directory Layout

- `build_micrometer.py` — Reproducible headless Blender 5.2.5 script (procedural SDF texture generation, BMesh modeling, Cycles + glTF PBR wiring, NLA animation baking, GLB exports, 1K HDR export, and 5 Cycles OptiX renders).
- `verify_pack.py` — Automated luminance/clipping audit + Playwright Chrome WebGL2 screenshot & GLB report harness.
- `micrometer-hero.blend` — Packed Blender source scene.
- `micrometer-hero-web.glb` — Web-ready GLB (`2,356,208` bytes / `2.25 MB`, `EXT_meshopt_compression` + WebP, `32,860` triangles, Y-up, normalized `1.000 × 0.896 × 0.147 m` centered at `(0,0,0)`).
- `micrometer-hero-debug.glb` — Uncompressed debug GLB (`19,933,608` bytes / `19.01 MB`).
- `hdr/studio_small_09_1k.hdr` — Linear 1024×512 Radiance `.hdr` copy of Poly Haven CC0 `studio_small_09_2k.exr` for Three.js `PMREMGenerator`.
- `textures/` — 22 baked PNG textures (albedo, packed ORM `[R=AO, G=Roughness, B=Metallic]`, OpenGL tangent normals).
- `renders/` — 5 Cycles OptiX GPU (`AgX`) stills for static/reduced-motion fallbacks (`hero-desktop.png`, `hero-portrait.png`, `macro-dial-arrestor.png`, `hero-amber-raking.png`, `hero-transparent.png`).
- `viewer/` — Standalone Three.js v0.187.0 (vendored MIT) verification viewer (`index.html`, `viewer.js`, `vendor/three/`).
- `evidence/` — Playwright WebGL2 screenshots, `glb-report.json`, and `luminance-report.json`.

## Rebuild Instructions

```powershell
& 'C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe' --background --python 'C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\blender-hero-micrometer-20261202\build_micrometer.py'
```

## Three.js Integration Guide

- **Decoders**: Register `MeshoptDecoder` (`await MeshoptDecoder.ready; gltfLoader.setMeshoptDecoder(MeshoptDecoder)`).
- **Color & Tone Mapping**:
  - `renderer.outputColorSpace = THREE.SRGBColorSpace`
  - `renderer.toneMapping = THREE.AgXToneMapping`
  - `renderer.toneMappingExposure = 1.05`
- **Environment Lighting**:
  - Load `hdr/studio_small_09_1k.hdr` via `HDRLoader` + `PMREMGenerator.fromEquirectangular(...)` (`scene.environmentRotation = new THREE.Euler(0, THREE.MathUtils.degToRad(26), 0)`, `scene.environmentIntensity = 1.05`).
  - Set `envMapIntensity = 0.62`, `ior = 1.49`, `roughness = 0.012` on transmissive sapphire materials (`Sapphire_Glass_Core`) to keep dial numerals crisp without specular glare.
  - Pair with subtle 3-point studio directional fills (`#fff5e6` overhead key, `#eaf4ff` soft side fill, `#d9eaff` cool rear rim).
- **Recommended Cameras (`Y-up`)**:
  - Desktop (`>= 1024px`): `pos: [0.40, 0.22, 2.14]`, `target: [0, 0, 0]`, `52 mm` horizontal lens (`38.2°` hFOV; `vFOV = 2 * atan(tan(hFOV/2) / aspect)`).
  - Mobile portrait (`< 600px`): `pos: [0.46, 0.14, 1.46]`, `target: [0, -0.08, 0]`, `50 mm` horizontal lens (`39.6°` hFOV).
  - Macro dial + arrestor: `pos: [0.12, 0.14, 0.92]`, `target: [-0.14, 0.08, 0.02]`, `62 mm` horizontal lens.
- **Interactive Named Nodes**:
  - `Instrument_Root` (root container)
  - `Frame` (C-frame, grip inlays, anvil, graduated sleeve, dial case/guilloché face, `RELEASE` datum ring, plaque)
  - `Dial_Crystal` (domed sapphire cover child of `Frame`)
  - `Glass_Core` (hollow optical chamber revealing `RELEASE` datum ring)
  - `Spindle` (advances along `-X` toward `RELEASE`, physically halted at `-0.155` by `Arrestor`)
  - `Arrestor` (crimson lacquer `#c94b43` stop block + brass thumbscrew + gunmetal saddle)
  - `Thimble` (engraved vernier cone + 3D diamond-knurled drum + 36-fluted ratchet)
  - `Dial_Rotor` (24-tooth skeletonized brass gear + crimson-tipped lancet needle)
- **Baked Animation Clips (`THREE.AnimationMixer`)**:
  - `01_Idle_Turn` (`3.0 s`) — subtle precision inspection oscillation around the arrested pose.
  - `02_Arrest` (`3.0 s`) — spindle + thimble advance while `Arrestor` drops into place and halts motion short of `RELEASE`.
  - `03_Hold` (`2.0 s`) — locked calibration hold in `HELD` state.
