"""Verify the synthetic browser-to-API flow with disposable SQLite and loopback only."""

from __future__ import annotations

import argparse
import base64
import json
import os
import socket
import sys
import threading
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

from mortgage.api.app import create_app
from mortgage.db import Database, Settings
from serve_demo import prepare

LOAN = "/v1/loans/loan-demo-001"
CLOSER = {"Authorization": "Bearer demo:closer-ana"}


def wait_for_server(server: uvicorn.Server) -> None:
    for _ in range(100):
        if server.started:
            return
        time.sleep(0.05)
    raise RuntimeError("local backend did not start")


def run_browser(browser, out: Path, name: str, width: int, height: int) -> dict:
    from playwright.sync_api import expect

    with TemporaryDirectory(prefix="mortgage-browser-") as directory:
        root = Path(directory)
        settings = Settings(f"sqlite:///{root / 'demo.db'}", root / "artifacts", True, b"local-browser-test",
                            serve_frontend=True, embed_worker=True)
        db = Database(settings.database_url)
        prepare(settings, db)
        app = create_app(settings, db)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            wait_for_server(server)
            page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce",
                                    is_mobile=name == "mobile", has_touch=name == "mobile")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)

            def view():
                url = base + "/v3-performance/?still#case"
                if page.url == url:
                    page.reload()
                else:
                    page.goto(url)
                expect(page.locator("html")).to_have_attribute("data-live", "true")

            view()
            expect(page.locator('[data-live="cure-total"]')).to_have_text("$615.00")
            expect(page.locator('[data-live="zero"]')).to_have_text("$495.00")
            expect(page.locator('[data-live="ten"]')).to_have_text("$120.00")
            expect(page.locator('[data-live="fc"]')).to_have_text("$495.00")
            expect(page.locator('[data-live="audit"]')).to_contain_text("VALID")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.locator(".case .live").screenshot(path=out / f"browser-{name}.png")

            page.get_by_role("button", name="Propose correction").click()
            page.get_by_role("button", name="Reject", exact=True).click()
            expect(page.locator('[data-live="status"]')).to_contain_text("REJECT")
            assert page.request.get(base + LOAN, headers=CLOSER).json()["version"] == 2
            page.get_by_role("button", name="Propose correction").click()
            page.get_by_role("button", name="Approve as approver-ben").click()
            expect(page.locator('[data-live="meta"]')).to_contain_text("version 3")
            view()
            expect(page.locator('[data-live="meta"]')).to_contain_text("version 3")
            expect(page.locator('[data-live="boundary"]')).to_contain_text("Release held")
            applied = page.request.get(base + LOAN, headers=CLOSER).json()
            assert applied["snapshot"]["cure_credit_minor"] == 61500 and not applied["release_allowed"]

            payload = {"artifact_kind": "closing_disclosure", "loan_external_ref": "SYN-A-0001",
                       "closing_disclosure": {"fees": [None], "disclosed": {}}}
            upload = page.request.post(base + LOAN + "/artifacts", headers=CLOSER, data={
                "kind": "closing_disclosure", "mime": "application/json",
                "content_base64": base64.b64encode(json.dumps(payload).encode()).decode(),
            })
            assert upload.status == 202
            view()
            expect(page.locator('[data-live="cure-total"]')).to_have_text("—")
            expect(page.locator('[data-live="findings"]')).to_contain_text("has not been accepted")
            expect(page.get_by_role("button", name="Propose correction")).to_have_count(0)
            page.close()
            assert not errors, errors
            return {"viewport": [width, height], "reduced_motion": True, "initial_cure_minor": 61500,
                    "rejected_version": 2, "approved_and_reloaded_version": 3, "release_allowed": False,
                    "unaccepted_disclosure_hides_old_amounts": True, "console_errors": errors}
        finally:
            server.should_exit = True
            thread.join(timeout=10)
            sock.close()
            db.engine.dispose()
            if thread.is_alive():
                raise RuntimeError("local backend did not shut down")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("evidence/backend-audit"))
    args = ap.parse_args()
    if os.environ.get("MORTGAGE_PLAYWRIGHT_SITE"):
        sys.path.append(os.environ["MORTGAGE_PLAYWRIGHT_SITE"])
    from playwright.sync_api import sync_playwright

    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=chrome)
        report = {"browser": browser.version, "profiles": {}}
        for name, width, height in (("desktop", 1440, 900), ("mobile", 390, 844)):
            report["profiles"][name] = run_browser(browser, args.out, name, width, height)
        browser.close()
    (args.out / "browser.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Browser flow passed on desktop and touch-emulated mobile.")


if __name__ == "__main__":
    main()
