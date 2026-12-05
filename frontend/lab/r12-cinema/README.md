# Round 12 · Four Cinemas

Four isolated, full-viewport cinematic introductions for Verdict's closing
record, specimen M-495. Each is a live Three.js film in which the artwork is the
landing composition, not a video placed beside marketing copy.

## The four studies

| # | Study | Territory | What happens |
|---|-------|-----------|--------------|
| I | **The Closing Engine** | The dossier identity, evolved | A leather folio opens into five monumental sections standing in a stone arcade. The route inks to HELD and the five leaves settle into the closing record. |
| II | **The Sounding** | A foundry, a bell, an inscription | A cast bronze bell gathers, swings, strikes and turns its dedicatory frieze toward the viewer. The rule is cast into the metal: no release without a human hand. |
| III | **The Terrain of Record** | A physical relief of the argument | A dark cut-paper relief of a river basin, inlaid with brass contours and one vermilion proof route ending at a HELD survey marker. |
| IV | **The Hanging Record** | An archive in the air | Thirty pages hang on brass wires beneath a skylight. One red-threaded page descends out of the orchard and becomes the page carrying the closing record. |

Each study is a single continuous camera move lasting 14–15 seconds, followed by
a settled landing composition. The films are live; there are no video plates.

## Running

From the repository root, serve `frontend/` and open:

- `http://127.0.0.1:8768/lab/r12-cinema/` — the screening index
- `http://127.0.0.1:8768/lab/r12-cinema/01-five-bays/`
- `http://127.0.0.1:8768/lab/r12-cinema/02-sounding/`
- `http://127.0.0.1:8768/lab/r12-cinema/03-terrain/`
- `http://127.0.0.1:8768/lab/r12-cinema/04-orchard/`

The existing demo server on port 8768 already serves these paths. Every study
supports:

- normal playback with **Skip intro** and **Replay intro**
- `?still` / `prefers-reduced-motion` for a reduced-motion settled state
- `?capture` to hide the film chrome for clean frame capture
- `window.__setFilmTime(t)` and `window.__cinema` for the capture tooling
- a full landing section below the stage; the stage itself is a full viewport

Capture frames with:

```sh
python tools/r12_capture.py five-bays
python tools/r12_capture.py sounding
python tools/r12_capture.py terrain
python tools/r12_capture.py orchard
```

Frames are written to `var/r12/captures/` and are comparison artifacts, not
shipped assets.

## What is shared

`shared/cinema.js` holds the renderer, HDR environment loader, PBR texture
loader, Hermite camera rig, deterministic film clock and canvas typography.
`shared/cinema.css` holds the stage, masthead, landing overlay and below-fold
proof vocabulary. Each study has its own `scene.js` and `style.css`; there is no
shared "look" beyond the typographic system.

## Preservation

- The visual production dossier remains the reference, including its 9-second
  film and live `?live` scene. Round 11's `?next=` return-navigation change in
  `frontend/dossier/src/main.js` is preserved; it is not part of Round 12.
- Round 11's operational frontend work is preserved and was not modified by
  Round 12.
- No study replaces the existing introduction. Replacement requires explicit
  human acceptance.

## Assets

All HDRI and PBR source assets are CC0 from Poly Haven; see `CREDITS.md`.
Narrative content, page art, terrain, bell inscription and all type set in the
scenes are synthetic M-495 material. No external brand assets or proprietary
imagery are used.

## Acceptance gate

The four studies are playable candidates, not a release. The settled stage is
the proposal; the original production dossier remains live until a human
accepts one candidate and the acceptance is recorded. Nothing here grants
release control, and no study changes the approval rule: the approver cannot be
the proposer.
