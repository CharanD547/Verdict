"""Exercise real demo sessions in Chrome. Run against an isolated tools/serve.py --demo database."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check(browser, base, out, width, height):
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=width == 390)
    page = context.new_page()
    page.set_default_timeout(10000)
    changes, errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda r: changes.append(r.url) if r.method == "POST" else None)

    def shot(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        page.screenshot(path=out / f"{name}-{width}.png")

    def identity():
        return context.request.get(base + "/v1/me").json()

    def sign_in(key):
        page.goto(base + "/signin.html")
        page.locator(f'[data-persona="{key}"]').click()
        page.locator('html[data-ws-ready="1"]').wait_for()
        changes.clear()
        return identity()

    def sign_out():
        page.locator("[data-signout]:visible").first.click()
        page.get_by_role("dialog").get_by_role("button", name="Sign out", exact=True).click()
        page.locator("[data-persona]").first.wait_for()

    def peer_only():
        page.locator("[data-task-form]").wait_for()
        expect(page.locator("[data-demo-guide], [data-guide-switch], [data-nav=loans], [data-persona]")).to_have_count(0)
        assert all(text not in page.locator("body").inner_text() for text in ("Casey Closer", "SYN-DEMO-", "Robin Approver"))
        assert identity() == peer and not changes

    try:
        demo = context.request.get(base + "/v1/demo/workspace").json()
        assert demo["synthetic"] and demo["status"] == "ready" and not demo.get("hosted")
        other = context.new_page()
        other.goto(base + "/signin.html")
        other.locator("[data-persona]").first.wait_for()
        peer = sign_in("counterparty")
        assert peer["role"] == "insurance_peer" and peer["peer"]
        other.locator("[data-task-form]").wait_for()
        assert not other.locator("[data-persona]").count()
        other.close()
        peer_only()
        shot("provider")
        for method in ("Escape", "Cancel"):
            page.locator("[data-signout]:visible").first.click()
            dialog = page.get_by_role("dialog")
            dialog.wait_for()
            if method == "Escape":
                page.keyboard.press("Escape")
            else:
                dialog.get_by_role("button", name="Cancel").click()
            expect(dialog).to_have_count(0)
            peer_only()
        page.goto(base + "/signin.html")
        peer_only()
        loan = demo["cases"][0]["loan_id"]
        page.goto(base + f"/app.html#/loans/{loan}/examine")
        expect(page).to_have_url(base + "/app.html#/task")
        peer_only()
        for path in ("loans", "portfolio", "demo/workspace", "loans/" + loan):
            assert context.request.get(base + "/v1/" + path).status in (403, 404)
        sign_out()
        lender = sign_in("closer")
        assert lender["role"] == "closer"
        guide = page.locator("[data-demo-guide]")
        expect(guide).to_be_visible()
        expect(page.get_by_role("dialog")).to_have_count(0)
        for method in ("Close", "Escape", "Enter"):
            guide.click()
            dialog = page.get_by_role("dialog")
            close = dialog.get_by_role("button", name="Close", exact=True)
            expect(close).to_be_focused()
            expect(close).to_be_in_viewport(ratio=1)
            expect(dialog.locator("[data-guide-switch]")).to_have_count(0)
            if method == "Close":
                expect(dialog.locator(".gfacts")).to_have_count(4)
                shot("guide")
                dialog.locator(".sheet__body").evaluate("el => el.scrollTop = el.scrollHeight")
                expect(close).to_be_in_viewport(ratio=1)
                close.tap() if width == 390 else close.click()
            else:
                page.keyboard.press(method)
            expect(dialog).to_have_count(0)
            expect(guide).to_be_focused()
            assert identity() == lender and not changes
        sign_out()
        admin = sign_in("admin")
        assert admin["role"] == "org_admin"
        expect(page.locator("[data-nav=settings]")).to_be_visible()
        assert context.request.get(base + "/v1/organization/members").ok
        assert context.request.get(base + "/v1/loans").status == 403
        sign_out()
        assert not errors, errors
        print(f"{width}x{height} passed: scoped insurer, shared tabs, sign-out cancel, lender guide, admin")
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel="chrome")
        for size in ((390, 844), (1440, 900)):
            check(chrome, f"http://127.0.0.1:{args.port}", args.out, *size)
        chrome.close()
