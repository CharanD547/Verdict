#!/usr/bin/env python3
"""Serve Cognizant's reference agentic websites, unmodified, beside the interop lab caller.

  Tidewhistle Guesthouse  http://127.0.0.1:8080/   (agentic-web examples/guesthouse_agentified)
  Marrow Point Harbor     http://localhost:8081/   (agentic-web examples/harbor_tours_agentified)
  Interop lab caller      http://127.0.0.1:8086/   (interop/reference_caller, a test harness)

The two reference sites are served straight from the pinned checkout on the origins their
own READMEs give. Little Oven Pizza's documented origin, http://[::1]:8083, is where our
simulated Keystone Title & Escrow runs (tools/serve_peers.py), so the reference sites'
links to it reach Keystone instead, which publishes a different network.

Usage: uv run python tools/serve_reference.py [--node PATH]
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys

from mortgage.db import ROOT

UPSTREAM = ROOT / "var" / "upstream" / "agentic-web"
PINNED = "1bf8022e00ad86284caf13094799be49f0708112"
SERVE_SITE = UPSTREAM / "skills" / "agentify-website" / "scripts" / "serve_site.mjs"
SITES = (
    (UPSTREAM / "examples" / "guesthouse_agentified", "127.0.0.1", "8080", "127.0.0.1"),
    (UPSTREAM / "examples" / "harbor_tours_agentified", "127.0.0.1", "8081", "localhost"),
    (ROOT / "interop" / "reference_caller", "127.0.0.1", "8086", "127.0.0.1"),
)


def checkout_state() -> tuple[str, str]:
    head = subprocess.run(["git", "-C", str(UPSTREAM), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    dirty = subprocess.run(["git", "-C", str(UPSTREAM), "status", "--porcelain", "--", "examples", "skills"],
                           capture_output=True, text=True, check=True).stdout.strip()
    return head, dirty


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--node", default=shutil.which("node"), help="the node executable")
    args = ap.parse_args()
    if not args.node:
        sys.exit("Node.js was not found on PATH. Pass --node.")
    head, dirty = checkout_state()
    if head != PINNED or dirty:
        sys.exit(f"The agentic-web checkout must be the unmodified pin {PINNED} (HEAD {head}, local changes: {bool(dirty)}).")
    print(f"agentic-web {head}, unmodified")
    procs = [subprocess.Popen([args.node, str(SERVE_SITE), str(folder), "--host", host, "--port", port,
                               "--open-as", open_as, "--log", str(ROOT / "var" / f"reference-{port}.jsonl")])
             for folder, host, port, open_as in SITES]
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
