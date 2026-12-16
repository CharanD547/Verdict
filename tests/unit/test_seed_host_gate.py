"""The hosted seeder talks to a host-gated API, so it must send the trusted Host on every request.

Both probes here reproduce a real production failure: with no Host header the API answers 421, so the
readiness wait burned its full deadline and every hosted visit expired as `preparing`.
"""
from __future__ import annotations

import http.server
import json
import threading

import pytest

from mortgage import demo_workspace


class _HostGated(http.server.BaseHTTPRequestHandler):
    """Mimics TrustedHostMiddleware: only the configured host is served, everything else gets 421."""

    trusted = "demo.example.com"

    def do_GET(self) -> None:  # noqa: N802
        host = (self.headers.get("Host") or "").split(":")[0]
        if host != self.trusted:
            self.send_response(421)
            self.end_headers()
            self.wfile.write(b'{"code":"UNTRUSTED_HOST"}')
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"status":"ready"}')

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(length)
        host = (self.headers.get("Host") or "").split(":")[0]
        self.send_response(200 if host == self.trusted else 421)
        self.end_headers()
        self.wfile.write(b'{"status":"ready","seen_host":"' + host.encode() + b'"}')

    def log_message(self, *args) -> None:
        pass


@pytest.fixture
def gated():
    server = http.server.HTTPServer(("127.0.0.1", 0), _HostGated)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


def test_readiness_wait_sends_the_origin_host(gated):
    """The regression: a host-gated API is ready, but a headerless probe never learns that."""
    with pytest.raises(demo_workspace.SeedError):
        demo_workspace.wait_until_healthy(gated, timeout=0.6)

    demo_workspace.wait_until_healthy(gated, timeout=5, host=_HostGated.trusted)


def test_browser_calls_carry_the_origin_host(gated):
    browser = demo_workspace.Browser(gated, f"https://{_HostGated.trusted}", "verdict_session")
    result = browser.call("POST", "/v1/invitations/accept", {"invitation_code": "x", "passphrase": "y"})
    assert result["seen_host"] == _HostGated.trusted


def test_browser_reports_an_untrusted_host_clearly(gated):
    browser = demo_workspace.Browser(gated, "https://other.example.com", "verdict_session")
    with pytest.raises(demo_workspace.SeedError):
        browser.call("POST", "/v1/invitations/accept", {"invitation_code": "x", "passphrase": "y"})


def test_host_is_derived_from_the_origin_without_a_port():
    assert demo_workspace._host_of("https://demo.example.com") == "demo.example.com"
    assert demo_workspace._host_of("http://127.0.0.1:8000") == "127.0.0.1:8000"
