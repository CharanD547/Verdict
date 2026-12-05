#!/usr/bin/env python3
"""Serve the integrated operational workspace: one origin, real sessions, a dedicated worker.

Workspace mode (DEMO_MODE=false) has no demo tokens and no demo seed: an operator provisions the
organization once (mortgage.organizations), and people join by redeeming an invitation here.

The frontend is mounted on the API's own origin because the workspace cookie is HttpOnly + SameSite=Strict
and the API refuses browser writes whose Origin is not its own base URL; a second origin cannot work.

Usage: python tools/serve_workspace.py [--port 8110] [--data var/workspace] [--no-worker]
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

import uvicorn
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings

VIEW_SECRET = "integrated-workspace-view-url-secret"


def build_app(settings: Settings, db: Database | None = None):
    """The API plus the frontend on the same origin (a workspace cookie cannot cross origins)."""
    app = create_app(settings, db or Database(settings.database_url))

    @app.get("/", include_in_schema=False)
    def home() -> RedirectResponse:
        return RedirectResponse("/workspace/", status_code=307)

    # Mounted last, so every /v1 route above keeps precedence over static paths.
    app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
    return app


def main() -> None:
    ap = argparse.ArgumentParser(prog="serve_workspace")
    ap.add_argument("--port", type=int, default=8110)
    ap.add_argument("--data", type=Path, default=ROOT / "var" / "workspace",
                    help="isolated synthetic database and artifact store")
    ap.add_argument("--no-worker", action="store_true", help="run the worker yourself")
    args = ap.parse_args()

    origin = f"http://127.0.0.1:{args.port}"
    (args.data / "artifacts").mkdir(parents=True, exist_ok=True)
    settings = Settings(
        database_url=f"sqlite:///{args.data / 'workspace.db'}", artifact_dir=args.data / "artifacts",
        demo_mode=False, view_url_secret=VIEW_SECRET.encode(), serve_frontend=True, embed_worker=False,
        public_origin=origin, frontend_home="/workspace/",
    )
    # The worker is a separate process reading the same settings from the environment.
    os.environ.update(DATABASE_URL=settings.database_url, ARTIFACT_DIR=str(settings.artifact_dir),
                      DEMO_MODE="false", VIEW_URL_SECRET=VIEW_SECRET, PUBLIC_ORIGIN=origin,
                      PYTHONPATH=str(ROOT / "src"))
    app = build_app(settings)

    worker = None
    if not args.no_worker:
        worker = subprocess.Popen([sys.executable, "-m", "mortgage.worker.main"], cwd=str(ROOT),
                                  env=os.environ.copy())
        print(f"Worker: pid {worker.pid} (separate process, same database)")
    print(f"Workspace: {origin}/workspace/   (workspace mode, cookie sessions, synthetic data only)")
    print(f"Database: {settings.database_url}\nArtifacts: {settings.artifact_dir}")
    try:
        uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")
    finally:
        if worker is not None:
            worker.terminate()
            worker.wait(timeout=10)


if __name__ == "__main__":
    main()
