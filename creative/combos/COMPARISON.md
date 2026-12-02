# Combo comparison — 2 December 2026

Scored by the coordinator from the builds' own screenshots, films and BUILD-NOTES, not copied from the workers' self-scores. Each criterion is 1–5. Winner = highest total.

## Scores

| | Combo A — Closing Instrument | Combo B — Editorial Ledger | Combo C — Dark Terminal |
|---|---|---|---|
| Film impact (1–5) | **4** — clean dial opens on a dark stage; the settled frame stacks $495 / $120 / $615 with the sum and a separate $495 finance-charge line | **4** — strong editorial title and a settled frame with the three figures, the LE v1 vs CD v2 table and a halftone plate | **3** — the first frame is a busy dashboard with a faint ring behind it, not a hero object that lands at once |
| Ledger legibility (1–5) | **5** — large mono figures, clear labels on the portfolio at 1440×900 | **5** — serif figures and mono sums read at a glance on the light portfolio | **4** — dense; amounts and APR are readable but the small mono type is tight, and the table shows "$1,261.00+$800.00" where it should show an arrow |
| State clarity (1–5) | **5** — square marks with text; the flagship reads Awaiting authorization | **5** — square marks with text; flagship reads Awaiting authorization | **3** — flagship loan-demo-001 is marked **Blocked** in the table and the header badge reads BLOCKED / HELD, while the next-action card says Awaiting authorization. "Blocked" is also counted twice |
| Proof chain (1–5) | **4** — the film shows the chain as a labelled beam; the sum and separate line are visible; the receipt is in the audit tab | **4** — LE vs CD table with cure sum; receipt in audit view | **5** — LE → CD → cure → receipt route with the computed sum and the separate finance-charge line, plus a timeline and an audit journal |
| Build speed (1–5) | **4** — nine sources in order, mostly pattern-based, one builder run | **2** — many fetches and the most hand-built workspace; the most checks (333) and screenshots (78) of the three | **4** — fewer downloads because the paid and account-gated sources were skipped and re-implemented |
| Free / licence cleanliness (1–5) | **4** — no paid tier used; three sources (Morphos, Devault, VibePrompt) not fully verified and flagged | **3** — Qalib is NOT CLEARED FOR SHIPPING and shaped the layout; NightMarquee, Superdesign and VibePrompt not verified | **4** — no paid tier and no accounts; the Meridian licence file, NightMarquee licence and Superdesign web page are NOT VERIFIED |
| **Total** | **26** | **23** | **23** |

Workers' own proposals for comparison: A 27 · B 23 · C 28. Changes from those: A proof chain 5 → 4 (the film shows the chain only as labels); C film impact 4 → 3 (busy opening frame), ledger legibility 5 → 4 (tight small type and the "+" rendering), state clarity 5 → 3 (flagship shown Blocked), licence cleanliness 5 → 4 (unverified licences). Everything else matches the workers' scores. These are judgement calls from the screenshots and notes, not measured results.

## Best moment / worst moment / keep-drop

| | A — Closing Instrument | B — Editorial Ledger | C — Dark Terminal |
|---|---|---|---|
| Best moment | Settled film frame: $495 / $120 / $615 stacked with the sum | Portfolio front page: $495 / $120 / $615 / APR in the four-figure row | Next-action card and proof-chain route |
| Worst moment | Film opens on a near-empty dark stage for the first second | Build effort, and the Qalib licence risk | Flagship shown as Blocked, contradicting the held state |
| Keep | Film layout, state marks, the ledger look | Editorial typography, the LE vs CD table, the four-figure row | Proof-chain route, the audit journal, the Held/Blocked screen |
| Drop | Nothing material | The Qalib-derived layout until its licence is verified | The Blocked label on the flagship; the busy film opening |

## Recommendation

**Combo A — Closing Instrument.** It has the highest total, the cleanest state clarity and no contradictions on the flagship loan. It matches the spec's recommended pick. Its defects are minor and it needs no licence clearance beyond the three flagged sources.

Combo C is a close second on proof chain and would come first on density. Its flagship-state contradiction should be fixed before it is considered further. Combo B is the most legible on paper, but its build cost and the unverified Qalib licence weigh against it.

## Open items before shipping any combo

- Combo A: verify ScrollHaus Morphos, Devault Editorial Ledger and VibePrompt licences.
- Combo B: Qalib is NOT CLEARED; do not ship its layout until verified or replaced.
- Combo C: correct loan-demo-001 to Awaiting authorization in the table and header; fix the "$1,261.00+$800.00" rendering; verify the Meridian and NightMarquee licences if any pattern is kept.
- All: a live backend and the peer desks were not exercised by any combo; all state is client-side.
