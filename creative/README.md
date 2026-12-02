# Verdict creative archive

Open [the study index](index.html) from a local static server rooted in this
directory. The [V5.2 browser composition](artwork-v5.2-cinematic/index.html)
and the [OptiX cinematic prototype](visual-prototypes/blender-optix-production-20261202u/site/index.html)
have separate production notes. [Project overview](PROJECT-OVERVIEW.md) records
the earlier workstation layout and milestone history.

The archive includes the authored studies, scene sources, playable media,
provenance, and selected review evidence. Local agent records, browser profiles,
databases, backups, raw frame caches, and external reference copies were omitted.
The 105,209,607-byte generated V5.2 Blender scene exceeds GitHub's per-file
limit. Its three numbered parts and [restoration instructions](visual-prototypes/blender-pipeline-repair-20261202/v52-render/README.md)
are included alongside the builder source.

---

## Original competing visual studies

Independent Stage A–D creative studies for a **governed post-application mortgage closing coordination and compliance arbiter**. The figures are synthetic demonstration data. These pages neither process real mortgage transactions nor certify a regulatory implementation.

Open `index.html` through a local HTTP server, then choose [Intaglio Guilloché](intaglio.html) or [Raking Light](raking-light.html). Each page contains a playable opening, a landing hero, and a closing-exception workspace. Replay, skip, provenance drawer, and the synthetic human-review request are functional. The request does not send data or release a file.

## Scenario and boundaries

| Finding | Synthetic value |
| --- | ---: |
| Box A zero-tolerance breach | $495.00 |
| 10% bucket excess | $120.00 |
| Total lender cure held | $615.00 |
| Separate finance charge understatement | $495.00 |
| Release | HELD pending explicit human approval |

The older title-fee correction `$1,261.00 → $800.00` remains a **separate regression fixture** in the workspace provenance drawer. It is not added to this scenario's cure.

## Reproduce

From `C:\Users\tld\DevOS\projects\mortgage`:

```powershell
& 'C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe' --background --factory-startup --python artwork\render_document.py
& 'C:\Users\tld\DevOS\runtime\windows\python\Scripts\python.exe' -m http.server 8765
```

In another terminal:

```powershell
& 'C:\Users\tld\DevOS\runtime\windows\python\Scripts\python.exe' artwork\browser_acceptance.py
```

The Blender script produced `assets/document-{initial,climax,settled}.png` and `artwork/closing-instrument.blend` using the RTX 5090 OptiX device. It uses original geometry, typography and procedural paper/slate texture; no external artwork is embedded. Chrome was tested by the installed Playwright Python package. The 32 composition screenshots and [machine-readable report](evidence/acceptance.json) are under `evidence/`.

## Review map

- Opening: initial, climax and settled captures for each study at 1440×900 and 390×844.
- Continuity: `document-initial.png`, `document-climax.png`, `document-settled.png` compare the physical light states; browser CSS crossfades those exact rendered states.
- Landing and workspace: corresponding `*-hero.png` and `*-workspace.png` captures at both sizes.
- Reduced motion: `*-reduced.png` captures use the real `prefers-reduced-motion: reduce` media emulation and start settled.
- [Timing and interaction specification](TIMING.md); [asset and reference provenance](PROVENANCE.md).

These are vertical visual studies for creative review. Application workflows, lender integrations, regulatory engines and live approvals are outside this stage.
