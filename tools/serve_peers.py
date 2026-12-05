#!/usr/bin/env python3
"""Serve the two SIMULATED peer sites with the agentify-website skill's static server.

  Harborline Insurance     http://localhost:8082/   (peers/hazard_insurance)
  Keystone Title & Escrow  http://[::1]:8083/       (peers/title_escrow)

Each runs on its own origin and host name, apart from the lender workspace on
http://127.0.0.1:8010, which must run with tools/serve_demo.py --port 8010.

Usage: uv run python tools/serve_peers.py [--node PATH]
Needs Node.js 20 or newer and the skill checkout in var/upstream/agentic-web.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys

from mortgage.db import ROOT

SERVE_SITE = ROOT / "var" / "upstream" / "agentic-web" / "skills" / "agentify-website" / "scripts" / "serve_site.mjs"
PEERS = (
    ("peers/hazard_insurance", "127.0.0.1", "8082", "localhost"),
    ("peers/title_escrow", "::1", "8083", "[::1]"),
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--node", default=shutil.which("node"), help="the node executable")
    args = ap.parse_args()
    if not args.node:
        sys.exit("Node.js was not found on PATH. Pass --node.")
    if not SERVE_SITE.exists():
        sys.exit(f"Missing {SERVE_SITE}. Check out the agentic-web repository there.")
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
