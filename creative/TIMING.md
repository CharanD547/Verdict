# Motion and composition contract

## Study A / Intaglio Guilloché · 4.80 s

| Interval | Event |
| --- | --- |
| 0.00–0.80 | Macro burin field appears. Four separately authored bands are visible. |
| 0.80–1.80 | Pullback reveals the four participant paths. |
| 1.80–2.85 | Crimson title-ingress thread diverges and stops before the vertical policy gate. |
| 2.85–3.75 | Authored 64-petal WORM rosette settles. |
| 3.75–4.40 | Editorial headline and cure values arrive. |
| 4.40–4.80 | Settled hold. |

The SVG uses 15 individually varied-width lines per band and a 64-part radial rosette. The rosette is a security-seal illustration, not a loading indicator. Desktop places title left and engraving center-right. Mobile places title above the centered engraving and controls in the lower quarter.

## Study B / Raking Light · 5.00 s

| Interval | Event |
| --- | --- |
| 0.00–0.80 | Rendered near-dark cotton document receives edge light. |
| 0.80–1.90 | Printed columns emerge. |
| 1.90–3.00 | Rendered 12° grazing strip peaks at the Box A row; oxide bracket is revealed. |
| 3.00–4.00 | Full source instrument and held cure emerge under diffused fill. |
| 4.00–4.60 | Headline and figures settle. |
| 4.60–5.00 | Settled hold. |

`render_document.py` places the strip 0.72 scene units above the document across a 3.39-unit horizontal run: `atan(0.72/3.39) = 12.0°`. The film is three actual Blender Cycles renders, not live primitive geometry. Chrome transitions between the fixed image states. The same scene was rendered at three light intensities to compare the 12° still with a relit sequence.

## Interaction and fallback

- Replay resets the sequence clock once. Skip finishes the sequence and moves to the landing hero.
- Browser capture can seek to `?frame=initial`, `?frame=climax` or `?frame=settled` for deterministic review.
- `prefers-reduced-motion: reduce` immediately shows the settled state and disables transitions.
- There is no WebGL or remote media dependency in the browser. If a physical render is missing, the page text, controls and workspace remain available; the missing image raises a console error and fails acceptance.
- The workspace's approval button records a **local study-only review request**. The release state stays HELD.
