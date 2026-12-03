"""Check where the cinematic introduction plays, in real Chrome with motion enabled.

  * The preserved V3 film is reachable at /v3-performance/.
  * Workspace routes, loan deep links and approval links open immediately: the film page is never
    requested, and refreshing an operational page does not replay it.
  * "Replay intro" in the workspace header plays the film and, when it is skipped or ends, returns to
    the exact page it was pressed on.
  * With reduced motion, replay shows the still page; its "Open the workspace" link returns there too.
  * No Content-Security-Policy violations and no page errors.

Needs the lender demo at http://127.0.0.1:8010 (tools/serve_demo.py --port 8010 --new-run).
Usage: uv run --with playwright python tools/verify_intro_navigation.py [--out evidence/intro] [--profile both]
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

from verify_agents_browser import LENDER, Flow

FILM_PAGE = "/v3-performance/"
DEEP_LINKS = ("#/loans/loan-demo-001", "#/loans/loan-demo-002/evidence", "#/approvals", "#/loans/loan-demo-001/agents")


class IntroFlow(Flow):
    def film_requests(self) -> list[str]:
        return [r["url"] for r in self.requests if urlsplit(r["url"]).path.startswith(FILM_PAGE)]

    def where(self) -> str:
        u = urlsplit(self.page.url)
        return u.path + (f"?{u.query}" if u.query else "") + (f"#{u.fragment}" if u.fragment else "")

    def deep_links(self) -> dict:
        opened = {}
        for link in DEEP_LINKS:
            before = len(self.film_requests())
            self.goto(link)
            self.page.locator("main h1").first.wait_for(timeout=15000)
            assert self.where() == f"/workspace/{link}", (link, self.where())
            self.page.reload()
            self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
            assert self.where() == f"/workspace/{link}", ("refresh", link, self.where())
            assert len(self.film_requests()) == before, f"the film page was requested for {link}: {self.film_requests()[before:]}"
            opened[link] = self.page.locator("main h1").first.inner_text().strip()
        self.no_overflow("workspace deep link")
        self.shot("01-deep-link-opens-immediately")
        return opened

    def legacy_film(self, motion: bool) -> dict:
        self.page.goto(f"{LENDER}{FILM_PAGE}")
        self.page.wait_for_url(f"**{FILM_PAGE}**", timeout=15000)
        state = self.page.wait_for_function(
            "() => ['playing', 'settled'].includes(document.documentElement.dataset.state) && document.documentElement.dataset.state",
            timeout=15000).json_value()
        film_fetched = any("/media/film-" in r["url"] for r in self.requests)
        if motion:
            assert film_fetched, "the V3 page did not start the film"
        self.shot("02-v3-film" if motion else "02-v3-still")
        return {"redirected_to": self.where(), "state": state, "film_requested": film_fetched}

    def replay(self, start: str, motion: bool) -> dict:
        self.goto(start)
        self.page.locator("#replay-intro").wait_for(timeout=15000)
        assert self.page.locator("#replay-intro").is_visible(), "the Replay intro control is not visible"
        self.no_overflow("workspace header with Replay intro")
        fetched_before = sum("/media/film-" in r["url"] for r in self.requests)
        self.page.locator("#replay-intro").click()
        self.page.wait_for_url(f"**{FILM_PAGE}?next=**", timeout=15000)
        if motion:
            self.page.wait_for_function("() => document.documentElement.dataset.state === 'playing' || "
                                        "!location.pathname.startsWith('/v3-performance/')", timeout=15000)
            if urlsplit(self.page.url).path == FILM_PAGE:
                self.shot("03-replay-playing")
                self.page.locator(".film-control").click()  # "Skip film"
        else:
            self.page.wait_for_function("() => document.documentElement.dataset.state === 'settled'", timeout=15000)
            link = self.page.locator('a[href^="/workspace/"]', has_text="Open the workspace").first
            assert link.get_attribute("href") == f"/workspace/?intro=1{start}", link.get_attribute("href")
            self.shot("03-replay-reduced-motion-still")
            link.click()
        self.page.wait_for_url("**/workspace/**", timeout=15000)
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
        assert self.where() == f"/workspace/{start}", (start, self.where())
        played = sum("/media/film-" in r["url"] for r in self.requests) > fetched_before
        if motion:
            assert played, "Replay intro did not play the film"
        before = len(self.film_requests())
        self.page.reload()
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
        assert self.where() == f"/workspace/{start}" and len(self.film_requests()) == before, "a refresh after replay replayed the film"
        self.shot("04-returned-after-replay")
        return {"from": start, "returned_to": self.where(), "film_played": played}


def run_profile(browser, out: Path, name: str, width: int, height: int, motion: bool) -> dict:
    label = f"{name}-{'motion' if motion else 'reduced'}"
    ctx = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="no-preference" if motion else "reduce",
                              is_mobile=name == "mobile", has_touch=name == "mobile")
    page = ctx.new_page()
    page.set_default_timeout(20000)
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    flow = IntroFlow(ctx, page, out, label)
    try:
        flow.page.goto(f"{LENDER}/workspace/")
        flow.page.wait_for_timeout(1000)
        assert urlsplit(flow.page.url).path == "/workspace/" and not flow.film_requests(), ("the workspace entry played the film", flow.page.url)
        flow.start()
        report = {"viewport": [width, height], "reduced_motion": not motion, "deep_links": flow.deep_links(),
                  "replay": flow.replay("#/loans/loan-demo-002/evidence", motion), "legacy_film": flow.legacy_film(motion)}
        flow.assert_no_csp_violations()
    except Exception:
        page.screenshot(path=out / f"{label}-intro-FAILED.png", full_page=True)
        print("page errors:", errors, "csp:", flow.csp_violations[:5])
        raise
    report["screenshots"], report["page_errors"], report["csp_violations"] = flow.shots, errors, 0
    ctx.close()
    assert not errors, errors
    return report


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("evidence/intro"))
    ap.add_argument("--profile", choices=["desktop", "mobile", "both"], default="both")
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    with urlopen(f"{LENDER}/healthz", timeout=5) as r:
        assert r.status == 200
    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome)
        report = {"browser": browser.version, "profiles": {}}
        for name, w, hgt in (("desktop", 1440, 900), ("mobile", 390, 844)):
            if args.profile in (name, "both"):
                for motion in (True, False):
                    report["profiles"][f"{name}-{'motion' if motion else 'reduced'}"] = run_profile(browser, args.out, name, w, hgt, motion)
        browser.close()
    (args.out / "intro-navigation.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Intro navigation passed: {', '.join(report['profiles'])}")


if __name__ == "__main__":
    main()
