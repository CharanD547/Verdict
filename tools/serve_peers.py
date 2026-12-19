#!/usr/bin/env python3
"""Serve the two SIMULATED peer sites with the agentify-website skill's static server.

  Harborline Insurance     http://localhost:8082/   (peers/hazard_insurance)
  Keystone Title & Escrow  http://[::1]:8083/       (peers/title_escrow)

Each runs on its own origin and host name, apart from the lender workspace on
http://127.0.0.1:8010, which must run with tools/serve_demo.py --port 8010.

Usage: uv run python tools/serve_peers.py [--node PATH] [--standalone]
Needs Node.js 20 or newer and the skill checkout in var/upstream/agentic-web.
With --standalone, or when that checkout is absent, Python's own static server
serves the same files with the CORS headers the browser runtime needs.
"""

from __future__ import annotations

import argparse
import shutil
import socket
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from mortgage.db import ROOT

SERVE_SITE = ROOT / "var" / "upstream" / "agentic-web" / "skills" / "agentify-website" / "scripts" / "serve_site.mjs"
PEERS = (
    ("peers/hazard_insurance", "127.0.0.1", "8082", "localhost"),
    ("peers/title_escrow", "::1", "8083", "[::1]"),
)


def serve_standalone(folder: str, host: str, port: str, _open_as: str) -> None:
    """Serve one peer directory from its own origin, with no upstream checkout."""
    directory = ROOT / folder

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def end_headers(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def log_message(self, *_args):
            pass

    class Server(ThreadingHTTPServer):
        address_family = socket.AF_INET6 if ":" in host else socket.AF_INET
        allow_reuse_address = True

    Server((host, int(port)), Handler).serve_forever()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--node", default=shutil.which("node"), help="the node executable")
    ap.add_argument("--standalone", action="store_true", help="serve with Python only, without the upstream checkout")
    ap.add_argument("--one", nargs=4, metavar=("FOLDER", "HOST", "PORT", "OPEN_AS"), help=argparse.SUPPRESS)
    args = ap.parse_args()

    if args.one:
        serve_standalone(*args.one)
        return

    self_path = str(Path(__file__).resolve())
    if args.standalone or not SERVE_SITE.exists():
        procs = [subprocess.Popen([sys.executable, self_path, "--one", folder, host, port, open_as])
                 for folder, host, port, open_as in PEERS]
    else:
        if not args.node:
            sys.exit("Node.js was not found on PATH. Pass --node or use --standalone.")
        procs = [subprocess.Popen([args.node, str(SERVE_SITE), str(ROOT / folder), "--host", host, "--port", port,
                                  "--open-as", open_as, "--log", str(ROOT / "var" / f"peer-{port}.jsonl")])
                 for folder, host, port, open_as in PEERS]
    try:
        for proc in procs:
            proc.wait()
    except KeyboardInterrupt:
        pass
    finally:
        for proc in procs:
            proc.terminate()


if __name__ == "__main__":
    main()
