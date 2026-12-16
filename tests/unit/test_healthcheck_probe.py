"""The container probe must send a trusted Host, or a healthy server reads as permanently unhealthy."""
from __future__ import annotations

import http.server
import os
import subprocess
import sys
import threading
from functools import partial
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PROBE = ROOT / "tools" / "healthcheck.py"


class _Handler(http.server.BaseHTTPRequestHandler):
    """Mimics the API's host gate: untrusted Host -> 421, trusted -> 200."""

    def do_GET(self) -> None:  # noqa: N802
        ok = self.headers.get("Host", "").split(":")[0] in ("127.0.0.1", "localhost")
        self.send_response(200 if ok else 421)
        self.end_headers()
        self.wfile.write(b'{"status":"alive"}')

    def log_message(self, *args) -> None:  # silence test output
        pass


@pytest.fixture
def host_gated_server():
    server = http.server.HTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}/healthz"
    server.shutdown()


def run(url: str, hosts: str | None) -> int:
    env = {k: v for k, v in os.environ.items() if k not in ("TRUSTED_HOSTS", "PUBLIC_ORIGIN")}
    env["HEALTHCHECK_URL"] = url
    if hosts is not None:
        env["TRUSTED_HOSTS"] = hosts
    return subprocess.run([sys.executable, str(PROBE)], env=env, capture_output=True).returncode


def test_probe_sends_the_trusted_host(host_gated_server):
    assert run(host_gated_server, "127.0.0.1") == 0, "a trusted Host must read as alive"


def test_probe_reports_a_host_gated_server_as_unhealthy_when_host_is_wrong(host_gated_server):
    """This is the production defect: 421 for every probe, so the container never turns healthy."""
    assert run(host_gated_server, "wrong.example") == 1


def test_probe_derives_the_host_from_public_origin(host_gated_server):
    env = {k: v for k, v in os.environ.items() if k not in ("TRUSTED_HOSTS", "PUBLIC_ORIGIN")}
    env.update({"HEALTHCHECK_URL": host_gated_server, "PUBLIC_ORIGIN": "https://127.0.0.1"})
    assert subprocess.run([sys.executable, str(PROBE)], env=env, capture_output=True).returncode == 0


def test_probe_fails_when_the_server_is_down():
    assert run("http://127.0.0.1:9/healthz", "127.0.0.1") == 1
