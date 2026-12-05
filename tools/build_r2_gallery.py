"""Build the round-2 concept gallery from what actually exists on disk.

Reads frontend/lab/r2/family-N/candidates.json (schema varies between families,
so fields are picked defensively) and emits frontend/lab/r2/index.html with the
desktop thumbnail, mobile link, rationale and both evidence paths.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
R2 = ROOT / "frontend" / "lab" / "r2"

FAMILIES = {
    1: "Photoreal documents",
    2: "Architectural space",
    3: "Examination optics",
    4: "Editorial print",
    5: "Sculptural evidence",
    6: "Experimental",
}

NAME_KEYS = ("name", "title", "label")
RATIONAL_KEYS = ("rationale", "why", "intent", "concept", "description", "summary")


def entries(payload) -> list[dict]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("candidates", "items", "concepts", "families", "entries"):
            value = payload.get(key)
            if isinstance(value, list):
                return value
    return []


def pick(record: dict, keys) -> str:
    for key in keys:
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return " ".join(value.split())
    return ""


def main() -> None:
    cards = []
    for number, label in FAMILIES.items():
        folder = R2 / f"family-{number}"
        data_file = folder / "candidates.json"
        records = entries(json.loads(data_file.read_text(encoding="utf-8"))) if data_file.exists() else []
        by_id = {}
        for record in records:
            key = str(record.get("id") or record.get("slug") or record.get("candidate") or "").strip().lower()
            if key:
                by_id[key] = record
        for index in range(1, 6):
            candidate = folder / f"c{index}"
            page = candidate / "index.html"
            if not page.exists():
                continue
            record = by_id.get(f"c{index}") or by_id.get(str(index)) or {}
            name = pick(record, NAME_KEYS) or f"c{index}"
            rationale = pick(record, RATIONAL_KEYS)
            medium = pick(record, ("medium", "material", "form"))
            has_desktop = (candidate / "desktop.png").exists()
            has_mobile = (candidate / "mobile.png").exists()
            cards.append({
                "family": number,
                "family_label": label,
                "id": f"c{index}",
                "name": name,
                "rationale": rationale,
                "medium": medium,
                "page": f"family-{number}/c{index}/",
                "desktop": f"family-{number}/c{index}/desktop.png" if has_desktop else None,
                "mobile": f"family-{number}/c{index}/mobile.png" if has_mobile else None,
            })

    blocks = []
    for number, label in FAMILIES.items():
        group = [c for c in cards if c["family"] == number]
        if not group:
            continue
        items = "".join(
            f"""      <li class="card">
        <a class="shot" href="{c['page']}"><img src="{c['desktop']}" alt="Desktop composition of {c['name']}" loading="lazy"></a>
        <div class="meta">
          <span class="tag">{c['id'].upper()} · {label}</span>
          <h3>{c['name']}</h3>
          <p>{c['rationale'] or 'No rationale recorded.'}</p>
          {f'<p class="medium">{c["medium"]}</p>' if c['medium'] else ''}
          <span class="links"><a href="{c['page']}">Open</a>{f' · <a href="{c['mobile']}">390 px still</a>' if c['mobile'] else ''}</span>
        </div>
      </li>
"""
            for c in group
        )
        blocks.append(f"""  <section>
    <h2><span>Family {number}</span> {label}</h2>
    <ul class="grid">
{items}    </ul>
  </section>
""")

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Round 2 · 30 concepts · Verdict lab</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="../fonts.css">
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin: 0; background: #08090c; color: #efece3; font: 15px/1.55 Inter, system-ui, sans-serif; }}
  header {{ padding: 40px 32px 8px; max-width: 1500px; margin: 0 auto; }}
  h1 {{ font: 500 clamp(28px, 5vw, 54px)/1.05 "Cormorant Garamond", serif; margin: 0 0 10px; }}
  .lede {{ color: #b9bfcc; max-width: 74ch; margin: 0; }}
  .stat {{ font: 12px/1.6 "IBM Plex Mono", monospace; color: #8b93a3; letter-spacing: .04em; padding: 18px 32px 0; max-width: 1500px; margin: 0 auto; }}
  section {{ max-width: 1500px; margin: 0 auto; padding: 34px 32px 0; }}
  h2 {{ font: 500 15px/1.3 "IBM Plex Mono", monospace; text-transform: uppercase; letter-spacing: .12em; color: #cfd4de; margin: 0 0 16px; border-top: 1px solid #222835; padding-top: 14px; }}
  h2 span {{ color: #8b93a3; margin-right: 10px; }}
  .grid {{ list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 26px; }}
  .card {{ background: #0b0d12; border: 1px solid #222835; display: flex; flex-direction: column; }}
  .shot {{ display: block; aspect-ratio: 16 / 10; overflow: hidden; background: #06070a; }}
  .shot img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .meta {{ padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; }}
  .tag {{ font: 11px/1.4 "IBM Plex Mono", monospace; color: #9aa3b4; letter-spacing: .08em; text-transform: uppercase; }}
  h3 {{ font: 500 19px/1.25 "Cormorant Garamond", serif; margin: 0; }}
  p {{ margin: 0; color: #aeb6c4; font-size: 13.5px; }}
  .medium {{ color: #7f8798; font-size: 12px; }}
  .links {{ font: 12px/1.5 "IBM Plex Mono", monospace; }}
  a {{ color: #cfd4de; }}
  footer {{ max-width: 1500px; margin: 44px auto 0; padding: 20px 32px 60px; border-top: 1px solid #222835; color: #7f8798; font: 12px/1.6 "IBM Plex Mono", monospace; }}
</style>
</head>
<body>
<header>
  <h1>Thirty concepts, six families</h1>
  <p class="lede">Round 2 of the creative lab. Every candidate below is a real page with its own composition, medium and interaction; the thumbnails are the captured 1440×900 stills, not reconstructions. The synthetic Specimen M-495 fixture runs through all of them and none of them can approve, fund or release anything.</p>
</header>
<p class="stat">{len(cards)} candidates · {sum(1 for c in cards if c['desktop'])} desktop stills · {sum(1 for c in cards if c['mobile'])} mobile stills · lab only, not linked from the product</p>
{''.join(blocks)}
<footer>Verdict creative lab · round 2 · synthetic demonstration data · no commits, no deployment, no production media replaced</footer>
</body>
</html>
"""
    out = R2 / "index.html"
    out.write_text(html, encoding="utf-8")
    missing_desktop = [c["id"] for c in cards if not c["desktop"]]
    print(f"gallery: {out}")
    print(f"cards: {len(cards)} · with desktop: {len(cards) - len(missing_desktop)} · missing desktop: {missing_desktop}")
    by_family = {f: sum(1 for c in cards if c['family'] == f) for f in FAMILIES}
    print("per family:", by_family)


if __name__ == "__main__":
    main()
