"""Loopback static server for the Verdict lab, plus one write endpoint.

Serves frontend/ exactly like `python -m http.server`, and accepts
POST /__dump?name=<file> whose body is written under var/lab-dumps/.
The write endpoint exists so a page can hand a generated scene to the Blender
lab without a second socket or a download outside the project.
"""

from __future__ import annotations

import argparse
import http.client
import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
DUMP_DIR = ROOT / "var" / "lab-dumps"
SAFE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")
MAX_BYTES = 128 * 1024 * 1024
# Same-origin reverse proxy to the local Verdict API. The browser talks only to
# this origin, so the API's Origin check and its HTTP-only cookie both behave as
# they do in production. Loopback only; never exposed beyond 127.0.0.1.
API_HOST = "127.0.0.1"
API_PORT = int(os.environ.get("VERDICT_API_PORT", "8090"))
DEMO_ACCOUNTS = ROOT / "var" / "r17" / "accounts.json"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        # Serve the frontend tree regardless of the process working directory.
        kwargs.setdefault("directory", str(FRONTEND))
        super().__init__(*args, **kwargs)

    def _proxy(self) -> bool:
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/v1/"):
            return False
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            length = 0
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() != "connection"}
        try:
            conn = http.client.HTTPConnection(API_HOST, API_PORT, timeout=45)
            conn.request(self.command, self.path, body=body, headers=headers)
            response = conn.getresponse()
            # The event stream never ends on its own schedule, so it is relayed
            # incrementally; buffering it would stall the browser until timeout.
            if (response.getheader("Content-Type") or "").startswith("text/event-stream"):
                self.send_response(response.status)
                for key, value in response.getheaders():
                    if key.lower() in ("transfer-encoding", "connection", "content-length"):
                        continue
                    self.send_header(key, value)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")
                self.end_headers()
                try:
                    while True:
                        chunk = response.read1(2048)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass
                finally:
                    conn.close()
                    self.close_connection = True
                return True
            data = response.read()
        except OSError as error:
            payload = json.dumps({"code": "WORKSPACE_UNAVAILABLE", "message": str(error)}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return True
        self.send_response(response.status)
        for key, value in response.getheaders():
            if key.lower() in ("transfer-encoding", "connection", "content-length"):
                continue
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        conn.close()
        return True

    def _demo_login(self) -> bool:
        """Local-only demo entry for the r14 lab.

        The browser gets the normal server session cookie; credentials stay in
        the ignored local accounts file and never enter the page. This path is
        only exposed by the loopback lab server, not by the API or a deployment.
        """
        if urlparse(self.path).path != "/__demo-login":
            return False
        try:
            accounts = json.loads(DEMO_ACCOUNTS.read_text(encoding="utf-8"))
            account = accounts["closer"]
            payload = json.dumps({
                "tenant_id": accounts["tenant_id"],
                "subject": account["subject"],
                "passphrase": account["passphrase"],
            }).encode()
        except (OSError, KeyError, ValueError) as error:
            body = json.dumps({"message": f"Demo account is unavailable: {error}"}).encode()
            self.send_response(503)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return True
        headers = {
            "Content-Type": "application/json",
            "X-Verdict-Request": "1",
            "Origin": f"http://{self.headers.get('Host', '127.0.0.1:8768')}",
            "Host": self.headers.get("Host", "127.0.0.1:8768"),
        }
        try:
            conn = http.client.HTTPConnection(API_HOST, API_PORT, timeout=20)
            conn.request("POST", "/v1/session/login", body=payload, headers=headers)
            response = conn.getresponse()
            data = response.read()
            cookies = response.msg.get_all("Set-Cookie") or []
        except OSError as error:
            body = json.dumps({"message": f"Workspace unavailable: {error}"}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return True
        self.send_response(response.status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for cookie in cookies:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(data)
        conn.close()
        return True

    def do_GET(self) -> None:  # noqa: N802
        if self._proxy():
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if self._proxy():
            return
        if self._demo_login():
            return
        parsed = urlparse(self.path)
        if parsed.path != "/__dump":
            self.send_error(404, "no such endpoint")
            return
        name = parse_qs(parsed.query).get("name", [""])[0]
        if not SAFE.match(name):
            self.send_error(400, "name must be a plain file name")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_error(411, "length required")
            return
        if length <= 0 or length > MAX_BYTES:
            self.send_error(413, "body size out of range")
            return
        body = self.rfile.read(length)
        DUMP_DIR.mkdir(parents=True, exist_ok=True)
        target = DUMP_DIR / name
        target.write_bytes(body)
        payload = json.dumps({"ok": True, "file": str(target), "bytes": len(body)}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def end_headers(self) -> None:
        # The lab edits files constantly; never let a stale copy win.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--directory", default=str(FRONTEND))
    args = parser.parse_args()
    directory = Path(args.directory).resolve()
    server = ThreadingHTTPServer((args.bind, args.port), partial(Handler, directory=str(directory)))
    print(f"lab server on http://{args.bind}:{args.port} serving {directory}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
