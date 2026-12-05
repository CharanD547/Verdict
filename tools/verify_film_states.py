"""Compare captured film beats and prove they are not the same pose.

Reads var/lab-dumps/dossier-static.json plus dossier-state-<t>.json and reports,
per beat: camera transform, how many nodes moved, visibility flips, geometry
fingerprint changes and material/texture changes. Writes a JSON receipt.

    python tools/verify_film_states.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DUMPS = ROOT / "var" / "lab-dumps"
RECEIPT = DUMPS / "film-states-report.json"
TOLERANCE = 1e-3


def load(name: str) -> dict:
    return json.loads((DUMPS / name).read_text(encoding="utf-8"))


def main() -> None:
    static = load("dossier-static.json")
    states = sorted(DUMPS.glob("dossier-state-*.json"))
    if not states:
        raise SystemExit("no state files; run the beat capture first")

    parents: dict[str, str | None] = {n["uuid"]: n.get("parent") for n in static["nodes"]}
    names: dict[str, str] = {n["uuid"]: (n.get("name") or n["uuid"][:8]) for n in static["nodes"]}
    mesh_ids = {n["uuid"] for n in static["nodes"] if n["type"] == "Mesh"}

    beats = []
    for path in states:
        data = load(path.name)
        beats.append({
            "time": data["time"],
            "file": path.name,
            "camera": data.get("camera"),
            "nodes": {n["uuid"]: n for n in data["nodes"] if not n.get("missing")},
            "film": data.get("film"),
        })
    beats.sort(key=lambda b: b["time"])

    def matrix_delta(a: list[float], b: list[float]) -> float:
        return max(abs(x - y) for x, y in zip(a, b))

    def depth(uuid: str) -> int:
        level, seen = 0, set()
        while parents.get(uuid) and uuid not in seen:
            seen.add(uuid)
            uuid = parents[uuid]
            level += 1
        return level

    comparisons = []
    baseline = beats[0]
    for beat in beats:
        moved, hidden_flips, geometry_changed, material_changed, texture_changed = [], [], [], [], []
        for uuid, node in beat["nodes"].items():
            before = baseline["nodes"].get(uuid)
            if not before:
                continue
            if node.get("matrix") and before.get("matrix") and matrix_delta(node["matrix"], before["matrix"]) > TOLERANCE:
                moved.append({"uuid": uuid, "name": names.get(uuid), "depth": depth(uuid)})
            if bool(node.get("visible", True)) != bool(before.get("visible", True)):
                hidden_flips.append({"uuid": uuid, "name": names.get(uuid), "now": node.get("visible")})
            if node.get("fingerprint") and before.get("fingerprint") and node["fingerprint"] != before["fingerprint"]:
                geometry_changed.append({"uuid": uuid, "name": names.get(uuid)})
            for mat, prev in zip(node.get("materials") or [], before.get("materials") or []):
                if mat["uuid"] != prev["uuid"]:
                    continue
                if abs(mat.get("opacity", 1) - prev.get("opacity", 1)) > 0.001 or mat.get("color") != prev.get("color"):
                    material_changed.append({"node": names.get(uuid), "material": mat["uuid"][:8],
                                             "opacity": [prev.get("opacity"), mat.get("opacity")]})
                if mat.get("map") != prev.get("map"):
                    texture_changed.append({"node": names.get(uuid), "from": prev.get("map"), "to": mat.get("map")})

        cam = beat["camera"] or {}
        cam0 = baseline["camera"] or {}
        comparisons.append({
            "time": beat["time"],
            "file": beat["file"],
            "camera_position": [round(v, 3) for v in cam.get("position", [])],
            "camera_moved": bool(cam.get("position") and cam0.get("position")
                                 and max(abs(a - b) for a, b in zip(cam["position"], cam0["position"])) > TOLERANCE),
            "camera_delta_from_start": round(max((abs(a - b) for a, b in zip(cam.get("position", [0, 0, 0]),
                                                                          cam0.get("position", [0, 0, 0]))), default=0), 3),
            "nodes_moved": len(moved),
            "moved_sample": [m["name"] for m in moved[:6]],
            "visibility_flips": hidden_flips,
            "geometry_changed": len(geometry_changed),
            "geometry_sample": [g["name"] for g in geometry_changed[:6]],
            "material_changes": len(material_changed),
            "material_sample": material_changed[:4],
            "texture_swaps": len(texture_changed),
            "texture_sample": texture_changed[:4],
            "max_depth_moved": max((m["depth"] for m in moved), default=0),
        })

    opening, settled = beats[0], beats[-1]
    climax = max(comparisons, key=lambda c: c["nodes_moved"] + c["material_changes"] * 2)
    distinct = {
        "opening_vs_settled": {
            "nodes_moved": comparisons[-1]["nodes_moved"],
            "camera_moved": comparisons[-1]["camera_moved"],
            "material_changes": comparisons[-1]["material_changes"],
            "geometry_changed": comparisons[-1]["geometry_changed"],
        },
        "climax_beat": climax["time"],
        "poses_distinct": bool(comparisons[-1]["nodes_moved"] > 0 or comparisons[-1]["camera_moved"]),
        "all_beats_distinct_from_start": all(c["nodes_moved"] > 0 or c["camera_moved"] or c["material_changes"] > 0
                                             for c in comparisons if c["time"] != baseline["time"]),
    }

    receipt = {
        "kind": "FILM_STATE_VERIFICATION",
        "static_bundle": {"nodes": len(static["nodes"]), "meshes": len(mesh_ids),
                          "geometries": len(static["geometries"]), "textures": len(static["textures"])},
        "film": opening.get("film"),
        "captures": comparisons,
        "distinct": distinct,
    }
    RECEIPT.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")

    print(f"{'t':>5} {'moved':>6} {'geom':>5} {'mat':>4} {'tex':>4} {'cam_d':>7}  sample")
    for c in comparisons:
        print(f"{c['time']:>5.2f} {c['nodes_moved']:>6} {c['geometry_changed']:>5} {c['material_changes']:>4} "
              f"{c['texture_swaps']:>4} {c['camera_delta_from_start']:>7.3f}  {', '.join(c['moved_sample'][:3])}")
    print("DISTINCT " + json.dumps(distinct))
    print("receipt:", RECEIPT)


if __name__ == "__main__":
    main()
