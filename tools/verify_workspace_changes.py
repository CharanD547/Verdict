"""Browser verification of the workspace access-denied and clipboard changes.

Runs against a disposable SQLite database with the application's own server fixture and a real
Chromium browser. Also records a captioned demo video under evidence/assessment/.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from mortgage.db import Database, Settings
from mortgage.organizations import initialize
from mortgage.services import accounts

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from acceptance.journey import Server  # noqa: E402

CHROME = os.environ.get("MORTGAGE_CHROME", "")
PASSPHRASE = "Synthetic-passphrase-2026"

CAPTION_JS = """(text) => {
  let el = document.getElementById("demo-caption");
  if (!el) {
    el = document.createElement("div");
    el.id = "demo-caption";
    el.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:14px 20px;background:rgba(6,7,8,.92);color:#fff;font:600 20px/1.35 sans-serif;border-top:2px solid #e0b872;text-align:center;";
    document.body.appendChild(el);
  }
  el.textContent = text;
}"""


def caption(page, text: str) -> None:
    page.evaluate(CAPTION_JS, text)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=ROOT / "evidence" / "assessment")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    from playwright.sync_api import sync_playwright

    report: dict = {"steps": {}}
    with TemporaryDirectory(prefix="verdict-workspace-verify-", ignore_cleanup_errors=True) as directory:
        root = Path(directory)
        probe = socket.socket()
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
        probe.close()
        settings = Settings(f"sqlite:///{root / 'workspace.db'}", root / "artifacts", False, b"verify-view-secret",
                            public_origin=f"http://127.0.0.1:{port}", frontend_home="/workspace/", embed_worker=True)
        server = Server(settings, port).start()
        try:
            db = Database(settings.database_url)
            db.migrate()
            org = initialize(db, "Synthetic closing office")["tenant_id"]
            admin = accounts.bootstrap_admin(db, org, "admin", "Synthetic Administrator")
            db.engine.dispose()
            with sync_playwright() as pw:
                launch = {"args": ["--disable-gpu"]}
                if CHROME:
                    launch["executable_path"] = CHROME
                browser = pw.chromium.launch(**launch)
                video_dir = root / "video"
                video_dir.mkdir()
                ctx = browser.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce",
                                          bypass_csp=True, record_video_dir=str(video_dir), record_video_size={"width": 1280, "height": 720})
                page = ctx.new_page()
                dashboard_calls = []
                page.on("request", lambda r: dashboard_calls.append(r.url) if "/v1/dashboard" in r.url else None)
                page.on("pageerror", lambda e: report.setdefault("pageerrors", []).append(str(e)))

                # 1 · accept the administrator invitation
                page.goto(f"{server.base}/workspace/")
                page.locator("summary", has_text="Use an invitation code").click()
                page.get_by_label("Invitation code").fill(admin["invitation_code"])
                page.get_by_label("Choose a passphrase").fill(PASSPHRASE)
                page.get_by_role("button", name="Accept invitation and create my account").click()
                page.wait_for_url("**/workspace/#/team*", timeout=30000)
                page.wait_for_selector("text=You are the administrator", timeout=30000)
                caption(page, "1 · Administrator signs in with a one-time invitation code and lands on the team screen.")
                page.wait_for_timeout(900)
                page.screenshot(path=str(args.out / "workspace-admin-team.png"))

                # 2 · an administrator has no loan.read permission: the dashboard shows curated guidance
                page.goto(f"{server.base}/workspace/#/dashboard")
                page.wait_for_selector("text=Loan access is restricted", timeout=30000)
                page.wait_for_selector(".state-denied", timeout=5000)
                text = page.locator("main").inner_text()
                assert "Loan access is restricted" in text
                assert "Contact an administrator" in text
                for leaked in ("FORBIDDEN", "loan.read", "principal:", "Correlation"):
                    assert leaked not in text, f"denied state leaked {leaked!r}"
                assert page.title() == "Closing Control", page.title()
                calls_before = len(dashboard_calls)
                page.wait_for_timeout(3200)
                calls_after = len(dashboard_calls)
                assert calls_after == calls_before, f"dashboard polling continued after denial: {calls_before} -> {calls_after}"
                report["steps"]["access_denied"] = {"calls_before": calls_before, "calls_after": calls_after,
                                                    "title": page.title(), "text": text.strip()[:240]}
                caption(page, "2 · An administrator has no loan access. The dashboard shows curated guidance and stops polling; no server details leak.")
                page.wait_for_timeout(1600)
                page.screenshot(path=str(args.out / "workspace-dashboard-denied.png"))

                # 3 · invitation copy must not claim success when the browser refuses the write
                page.goto(f"{server.base}/workspace/#/team")
                page.wait_for_selector("text=Invite someone", timeout=30000)
                page.get_by_label("User ID or email").fill("closer2@example.com")
                page.get_by_label("Display name").fill("Casey Closer")
                page.get_by_label("Role").select_option("closer")
                page.get_by_role("button", name="Create invitation").click()
                page.wait_for_selector("dialog[open] .invite-code", timeout=30000)
                page.evaluate("""() => {
                  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("denied"); } } });
                  document.execCommand = () => false;
                }""")
                page.get_by_role("button", name="Copy code").click()
                page.wait_for_selector("dialog[open] button:has-text('Copy failed')", timeout=5000)
                toast = page.locator(".toast").last.inner_text()
                assert "Copy failed" in toast, toast
                assert page.get_by_role("button", name="Copied").count() == 0
                report["steps"]["clipboard"] = {"button": "Copy failed", "toast": toast}
                caption(page, "3 · Copy fails in this browser. The dialog says so and selects the code; it no longer claims 'Copied'.")
                page.wait_for_timeout(1700)
                page.screenshot(path=str(args.out / "workspace-copy-failed.png"))
                caption(page, "Verdict workspace: clearer access-denied state and honest copy feedback.")
                page.wait_for_timeout(900)

                video_path = page.video.path()
                ctx.close()
                target = args.out / "workspace-improvements.webm"
                if video_path and Path(video_path).exists():
                    shutil.copyfile(video_path, target)
                    report["video"] = str(target.relative_to(ROOT))

                # 4 · mobile: the same denied state fits the viewport
                mctx = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce", bypass_csp=True)
                mp = mctx.new_page()
                mp.goto(f"{server.base}/workspace/")
                form = mp.locator("form.auth-form").first
                form.get_by_label("Organization").fill(org)
                form.get_by_label("User ID").fill("admin")
                form.get_by_label("Passphrase").fill(PASSPHRASE)
                form.get_by_role("button", name="Sign in", exact=True).click()
                mp.wait_for_url("**/workspace/#/dashboard*", timeout=30000)
                mp.wait_for_selector("text=Loan access is restricted", timeout=30000)
                overflow = mp.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
                assert overflow is False, "mobile denied state overflows horizontally"
                mp.screenshot(path=str(args.out / "workspace-dashboard-denied-mobile.png"), full_page=True)
                report["steps"]["mobile"] = {"width": 390, "overflow": overflow}
                mctx.close()
                browser.close()
        finally:
            server.stop()
    (args.out / "workspace-changes-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
