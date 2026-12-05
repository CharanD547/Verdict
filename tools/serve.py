#!/usr/bin/env python3
"""Verdict release launcher: one process for the API, the product frontend and its worker.

This is the single documented entry point for the release tree. It reads the same environment
variables the deployment image uses (see .env.example and PORTABILITY.md), applies the database
migrations, mounts the product frontend on the API's own origin, and starts the background worker
as a separate process against the same database.

    uv run python tools/serve.py                     # http://127.0.0.1:8100/
    uv run python tools/serve.py --port 8100 --data var/data --no-worker

Why one origin: the workspace session cookie is HttpOnly + SameSite=Strict and the API refuses a
browser write whose Origin is not its own base URL, so the product and the API must share an
origin unless the frontend is configured with an explicit `apiOrigin` (frontend/config.js).

Nothing here is specific to a machine, a shell or a drive letter. Paths come from DATABASE_URL,
ARTIFACT_DIR and the current working directory.
"""
from __future__ import annotations

import argparse
import os
import signal
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

import uvicorn
from fastapi.staticfiles import StaticFiles

from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings


def load_dotenv(path: Path) -> None:
    """Read KEY=VALUE lines from an optional .env into the environment (existing values win).

    No expansion, no quoting rules beyond stripping one pair of surrounding quotes: the file is
    deployment configuration, and the same file works for `docker compose --env-file` and here.
    """
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if key and key not in os.environ:
            os.environ[key] = value.strip().strip('"').strip("'")


def build_app(settings: Settings, db: Database | None = None):
    """The API with the product frontend on the same origin, mounted last so /v1 keeps precedence."""
    app = create_app(settings, db or Database(settings.database_url))
    static = StaticFiles(directory=ROOT / "frontend", html=True)
    if settings.frontend_overlay_dir is not None and settings.frontend_overlay_dir.is_dir():
        # A rendered deployment overlays per-environment files in front of the shipped ones.
        static.all_directories = [settings.frontend_overlay_dir, ROOT / "frontend"]
    app.mount("/", static, name="frontend")
    return app


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="serve", description="Run the Verdict release (API + frontend + worker).")
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"),
                    help="bind address; keep the loopback default unless a proxy fronts this process")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8100")))
    ap.add_argument("--data", type=Path, default=None,
                    help="directory for the default SQLite database and artifact store")
    ap.add_argument("--no-worker", action="store_true", help="do not start the worker (run it yourself)")
    ap.add_argument("--reload", action="store_true", help="development only: reload on source changes")
    args = ap.parse_args(argv)

    load_dotenv(Path(os.environ.get("ENV_FILE", ROOT / ".env")))
    # The shipped product is the invite-only workspace: cookie sessions, no demo tokens, no seed data.
    os.environ.setdefault("DEMO_MODE", "false")
    if args.data is not None:
        data = args.data
        os.environ.setdefault("DATABASE_URL", f"sqlite:///{data / 'verdict.db'}")
        os.environ.setdefault("ARTIFACT_DIR", str(data / "artifacts"))
    settings = Settings.from_env()

    # A browser write is accepted only from this origin, so the origin must be known up front.
    origin = settings.public_origin or f"http://{args.host}:{args.port}"
    settings = replace(settings, public_origin=origin)

    settings.artifact_dir.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env.update(DATABASE_URL=settings.database_url, ARTIFACT_DIR=str(settings.artifact_dir),
               DEMO_MODE="true" if settings.demo_mode else "false", PUBLIC_ORIGIN=origin,
               VIEW_URL_SECRET=settings.view_url_secret.decode() if settings.view_url_secret else "",
               APP_ENV=settings.app_env, PYTHONPATH=str(ROOT / "src"))
    os.environ.update({k: env[k] for k in ("DATABASE_URL", "ARTIFACT_DIR", "DEMO_MODE", "PUBLIC_ORIGIN", "APP_ENV")})

    try:
        app = build_app(settings)
    except Exception as error:  # configuration errors are the operator's to read, not a traceback wall
        print(f"Verdict did not start: {error}", file=sys.stderr)
        raise SystemExit(2) from None

    worker = None
    if not args.no_worker:
        worker = subprocess.Popen([sys.executable, "-m", "mortgage.worker.main"], cwd=str(ROOT), env=env)
        print(f"worker: pid {worker.pid} (separate process, same database)")

    def stop(signum, frame):  # graceful shutdown: the server drains, then the worker is asked to stop
        raise KeyboardInterrupt

    for name in ("SIGTERM", "SIGINT", "SIGBREAK"):
        if hasattr(signal, name):
            try:
                signal.signal(getattr(signal, name), stop)
            except (ValueError, OSError):  # not the main thread
                pass

    print(f"verdict: {origin}  (frontend /, api /v1, health /healthz, readiness /readyz)")
    print(f"database: {settings.database_url}\nartifacts: {settings.artifact_dir}")
    try:
        uvicorn.run(app, host=args.host, port=args.port, log_level="warning")
    finally:
        if worker is not None:
            worker.terminate()
            try:
                worker.wait(timeout=15)
            except subprocess.TimeoutExpired:  # the worker is lease-based; a hard stop is safe, state is durable
                worker.kill()


if __name__ == "__main__":
    main()
