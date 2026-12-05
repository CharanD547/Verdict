"""Generate the Verdict frontend lab variants.

One table drives every page: layout x theme x instrument x copy. Each variant is a
thin HTML shell plus a config module; the shared renderer does the rest.

    python frontend/lab/build_variants.py

Stdlib only, no network, no build tool. Regenerating is idempotent.
"""

from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
VARIANTS = HERE / "variants"

# id, layout, theme, art, title, h1, h1em, kicker, lede, caption, art label, tune
# Round-two rows also carry an `aside`: three pinned facts under the hero figures.
TABLE = [
    dict(id="v1", layout="split", theme="obsidian", art="guilloche",
         title="The closing engine, held",
         h1="The closing", h1em="engine.",
         kicker="Deterministic control plane \u00b7 synthetic file",
         lede="Four parties, one closing package, and a single answer a closer can act on: what is blocking this loan, and what exact correction clears it.",
         caption="Guilloch\u00e9 plate \u00b7 64-petal seal \u00b7 drawn in the browser",
         art_label="An engraved guilloch\u00e9 seal: concentric interference bands around a 64-petal rosette and a crimson centre."),
    dict(id="v2", layout="poster", theme="obsidian", art="strata",
         title="Four parties, one held decision",
         h1="Four parties.", h1em="One held decision.",
         kicker="Specimen M-495 \u00b7 release_allowed = false",
         lede="Evidence converges, the arbiter computes, and the file stops short of release until a second person signs it.",
         caption="Suspended strata \u00b7 arrestor jaw \u00b7 0.52 m short of release",
         art_label="An exploded architectural stack of four plates threaded on datum rods, stopped by a crimson arrestor jaw above a dashed release line."),
    dict(id="v3", layout="console", theme="graphite", art="bench",
         title="Every number traced. Nothing released",
         h1="Every number", h1em="traced.",
         kicker="Closing control \u00b7 deterministic arbiter",
         lede="A disclosure discrepancy enters as untrusted evidence and leaves as an exact cure, a pinned proposal and a hash-chained receipt.",
         caption="Apochromatic bench \u00b7 beam stopped at the compliance gate",
         art_label="A technical lens bench drawing: stacked optical rings, twelve aperture blades, and a beam halting at a crimson shutter."),
    dict(id="v4", layout="document", theme="parchment", art="lattice",
         title="A closing package, examined",
         h1="A closing package,", h1em="examined.",
         kicker="Record of examination \u00b7 specimen M-495",
         lede="The disclosure arrived, the tolerance broke, and the file was held. This is the record, and the one correction that would clear it.",
         caption="Ruled ledger \u00b7 held stamp \u00b7 no funding rail connected",
         art_label="A ruled ledger sheet with column rules, six rows of values and a rotated crimson HELD stamp."),
    dict(id="v5", layout="split", theme="graphite", art="bench",
         title="Evidence in, decision out",
         h1="Evidence in,", h1em="decision out.",
         kicker="Untrusted input \u00b7 deterministic output",
         lede="Counterparty documents are quarantined, screened and hashed before they can move a number. Agents may read; only people may decide.",
         caption="Optical comparator \u00b7 one beam, one stop",
         art_label="Concentric comparator rings with an aperture, a beam passing left and a dashed beam stopped on the right."),
    dict(id="v6", layout="poster", theme="signal", art="strata",
         title="Held, not halted",
         h1="Held,", h1em="not halted.",
         kicker="Cure $615 \u00b7 awaiting a human approver",
         lede="A held file is not a stalled one. The correction is computed and pinned; what remains is a person, different from the proposer, saying yes.",
         caption="Strata under arrest \u00b7 cure computed, release withheld",
         art_label="Four stacked plates suspended on rods with a crimson jaw holding them short of the release line."),
    dict(id="v7", layout="console", theme="parchment", art="lattice",
         title="The record is the interface",
         h1="The record is", h1em="the interface.",
         kicker="Hash-chained \u00b7 independently verifiable",
         lede="Every action writes a linked receipt. An auditor can verify the whole chain offline, without trusting the interface that produced it.",
         caption="Ledger lattice \u00b7 five linked events",
         art_label="A fine-ruled ledger lattice with column rules, shaded value bars and a stamp."),
    dict(id="v8", layout="document", theme="signal", art="guilloche",
         title="Checked before it closes",
         h1="Checked before", h1em="it closes.",
         kicker="Tolerance review \u00b7 three findings, one cure",
         lede="Zero-tolerance breach, ten-percent excess, separate finance-charge understatement. Three findings, two buckets, and never a net offset.",
         caption="Seal plate \u00b7 zero tolerance ring at centre",
         art_label="An engraved seal of elliptical interference bands with a bright accent band and a crimson centre ring."),
    # Round-two refinements: tuned rhythm, scroll ink line, tightened scale.
    dict(id="v9", layout="split", theme="obsidian", art="guilloche", tune=True,
         title="The closing engine, held (refined)",
         h1="The closing", h1em="engine.",
         kicker="Deterministic control plane \u00b7 refined pass",
         lede="Four parties, one closing package, and a single answer a closer can act on: what is blocking this loan, and what exact correction clears it.",
         caption="Guilloch\u00e9 plate \u00b7 refined rhythm and scroll ink",
         art_label="An engraved guilloch\u00e9 seal around a 32-petal rosette and a crimson centre.",
         aside=[["Proposer", "closer-ana"], ["Approver", "different person"], ["Chain", "5 events valid"]]),
    dict(id="v10", layout="poster", theme="graphite", art="strata", tune=True,
         title="Every number traced (refined)",
         h1="Every number", h1em="traced.",
         kicker="Closing control \u00b7 refined pass",
         lede="A disclosure discrepancy enters as untrusted evidence and leaves as an exact cure, a pinned proposal and a hash-chained receipt.",
         caption="Suspended strata \u00b7 refined poster composition",
         art_label="Four exploded plates on datum rods, arrested above a dashed release line.",
         aside=[["release_allowed", "false"], ["Payment calls", "0"], ["Rule pack", "demo-fixed-v1"]]),
    dict(id="v11", layout="document", theme="parchment", art="lattice", tune=True,
         title="A closing package, examined (refined)",
         h1="A closing package,", h1em="examined.",
         kicker="Record of examination \u00b7 refined pass",
         lede="The disclosure arrived, the tolerance broke, and the file was held. This is the record, and the one correction that would clear it.",
         caption="Ruled ledger \u00b7 refined document rhythm",
         art_label="A ruled ledger sheet with column rules, value bars and a crimson HELD stamp.",
         aside=[["Disclosed APR", "7.1163%"], ["Computed APR", "7.1288%"], ["Verdict", "HELD"]]),
]

SHELL = """<!doctype html>
<html lang="en" data-theme="{theme}" data-layout="{layout}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="{scheme}">
<meta name="description" content="{title} \u2014 Verdict frontend lab variant {id}. Synthetic demonstration data only.">
<title>{title} \u00b7 Verdict</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="../../fonts.css">
<link rel="stylesheet" href="../variant.css">
</head>
<body>
<script src="config.js"></script>
<script src="../engine.js"></script>
</body>
</html>
"""

SCHEME = {"parchment": "light", "obsidian": "dark", "graphite": "dark", "signal": "dark"}

CONFIG = """window.VERDICT_VARIANT = {json};
"""


def main() -> None:
    written = []
    for row in TABLE:
        row.setdefault("aside", [])
        folder = VARIANTS / row["id"]
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "config.js").write_text(
            CONFIG.replace("{json}", json.dumps(row, indent=2, ensure_ascii=False)), encoding="utf-8"
        )
        (folder / "index.html").write_text(
            SHELL.format(scheme=SCHEME[row["theme"]], **row), encoding="utf-8"
        )
        written.append(row["id"])
    print(f"wrote {len(written)} variants: {' '.join(written)}")


if __name__ == "__main__":
    main()
