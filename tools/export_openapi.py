"""Export the OpenAPI document from the running application, for both application modes.

The file is generated from `create_app(...)`/`app.openapi()`, never hand-edited, so a client can diff what the
server actually publishes. Demo mode and workspace mode expose different route sets.

    uv run python tools/export_openapi.py            # writes docs/openapi.json and docs/openapi-workspace.json
    uv run python tools/export_openapi.py --check    # exit 1 if the committed files are stale
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mortgage.api.app import create_app  # noqa: E402
from mortgage.db import Database, Settings  # noqa: E402

TARGETS = {"docs/openapi.json": True, "docs/openapi-workspace.json": False}


def render(workspace: Path, demo_mode: bool) -> str:
    settings = Settings(f"sqlite:///{workspace / ('demo' if demo_mode else 'workspace')}.db",
                        workspace / "artifacts", demo_mode, b"openapi-export")
    db = Database(settings.database_url)
    try:
        app = create_app(settings, db)
        return json.dumps(app.openapi(), indent=2, sort_keys=True)
    finally:
        db.engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report stale exports instead of rewriting them")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    stale = []
    with TemporaryDirectory() as tmp:
        workspace = Path(tmp)
        for name, demo_mode in TARGETS.items():
            target = root / name
            document = render(workspace, demo_mode)
            if args.check:
                if not target.exists() or target.read_text(encoding="utf-8") != document:
                    stale.append(name)
                continue
            target.write_text(document, encoding="utf-8")
            print(f"wrote {name}")
    if args.check:
        print("stale: " + ", ".join(stale) if stale else "exports match the application")
        return 1 if stale else 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
