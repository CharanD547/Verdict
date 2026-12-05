"""Check that the Verdict dossier is the only introduction path, in real Chrome.

  * The workspace opens immediately at every route and deep link: the dossier is never requested.
  * "Replay intro" opens /dossier/?next=<page>; the 9-second film plays (its video is
    requested), skipping it reveals the exits, and "Open the workspace" returns to the
    exact page it was replayed from.
  * With reduced motion the dossier shows its settled still and the same link returns.
  * The legacy Closing Engine film stays reachable at /v3-performance/.
  * No Content-Security-Policy violations and no page errors.

Canonical local demo: uv run python tools/serve_demo.py --port 8030
Usage: uv run --with playwright python tools/verify_intro_navigation.py [--out evidence/intro] [--url http://127.0.0.1:8030]
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

from verify_agents_browser import Flow as AgentFlow

INTRO = "/dossier/"
LEGACY = "/v3-performance/"
DEEP_LINKS = ("#/loans/loan-demo-001", "#/loans/loan-demo-002/evidence", "#/approvals", "#/loans/loan-demo-001/agents")
DEFAULT_URL = "http://127.0.0.1:8030"


class Flow(AgentFlow):
    """The shared browser flow (request/CSP recording, shots, overflow) at an explicit base."""

    def __init__(self, ctx, page, out: Path, profile: str) -> None:
        super().__init__(ctx, page, out, profile)
        self.base = DEFAULT_URL

    # ---- helpers -------------------------------------------------------------------
    def where(self) -> str:
        u = urlsplit(self.page.url)
        return u.path + (f"?{u.query}" if u.query else "") + (f"#{u.fragment}" if u.fragment else "")

    def intro_requests(self) -> list[str]:
        # The video, not the settled still, decides whether the film is playing.
        return [r["url"] for r in self.requests if INTRO + "assets/film/" in r["url"] and r["url"].endswith(".mp4")]

    def goto(self, suffix: str) -> None:
        self.page.goto(f"{self.base}/workspace/{suffix}")
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)

    # ---- flows ---------------------------------------------------------------------
    def start(self) -> None:
        self.page.goto(f"{self.base}/workspace/")
        self.page.get_by_role("button", name="Start an isolated session").click()
        self.page.wait_for_function("() => location.hash.startsWith('#/dashboard')", timeout=30000)
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)

    def deep_links(self) -> dict:
        opened = {}
        for link in DEEP_LINKS:
            before = len(self.intro_requests())
            self.goto(link)
            self.page.locator("main h1").first.wait_for(timeout=15000)
            assert self.where() == f"/workspace/{link}", (link, self.where())
            self.page.reload()
            self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
            assert len(self.intro_requests()) == before, f"the intro was requested for {link}"
            opened[link] = self.page.locator("main h1").first.inner_text().strip()
        self.no_overflow("workspace deep link")
        self.shot("01-deep-link-opens-immediately")
        return opened

    def replay(self, start: str, motion: bool) -> dict:
        self.goto(start)
        self.page.locator("#replay-intro").wait_for(timeout=15000)
        assert self.page.locator("#replay-intro").is_visible(), "the Replay intro control is not visible"
        self.no_overflow("workspace header with Replay intro")
        before = len(self.intro_requests())
        self.page.locator("#replay-intro").click()
        self.page.wait_for_url(f"**{INTRO}?next=**", timeout=15000)
        self.page.locator("#btn-open-workspace").wait_for(timeout=20000)
        expected = f"/workspace/{start}"  # root-relative, exactly what ?next= carried
        link = self.page.locator("#btn-open-workspace")
        assert link.get_attribute("href") == expected, link.get_attribute("href")
        if motion:
            deadline = time.time() + 15
            while not self.intro_requests() and time.time() < deadline:
                time.sleep(0.2)
            assert len(self.intro_requests()) > before, "the dossier film did not start"
            try:
                self.page.locator("#btn-skip-film").click(timeout=2000)  # "Skip film"
            except Exception:
                pass  # the film may have settled on its own
            self.page.locator("#film-exits[data-visible='true']").wait_for(timeout=20000)
            self.shot("02-replay-still-playing")
        else:
            assert len(self.intro_requests()) == before, "reduced motion must not play the film"
            self.shot("02-replay-reduced-motion-still")
        link.click()
        self.page.wait_for_url("**/workspace/**", timeout=15000)
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
        assert self.where() == f"/workspace/{start}", (start, self.where())
        self.shot("03-returned-after-replay")
        before = len(self.intro_requests())
        self.page.reload()
        self.page.locator("main .state-loading").first.wait_for(state="detached", timeout=15000)
        assert self.where() == f"/workspace/{start}" and len(self.intro_requests()) == before, "a refresh replayed the intro"
        return {"from": start, "returned_to": self.where(), "film_played": motion}

    def legacy_film(self) -> dict:
        self.page.goto(f"{self.base}{LEGACY}")
        self.page.wait_for_url(f"**{LEGACY}**", timeout=15000)
        self.page.locator('h1[aria-label="The Closing Engine"]').first.wait_for(timeout=15000)
        self.shot("04-legacy-film-still-reachable")
        return {"legacy": LEGACY, "reachable": self.where() == LEGACY}


def run_profile(browser, base: str, out: Path, name: str, width: int, height: int, motion: bool) -> dict:
    label = f"{name}-{'motion' if motion else 'reduced'}"
    ctx = browser.new_context(viewport={"width": width, "height": height},
                              reduced_motion="no-preference" if motion else "reduce",
                              is_mobile=name == "mobile", has_touch=name == "mobile")
    page = ctx.new_page()
    page.set_default_timeout(20000)
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    flow = Flow(ctx, page, out, label)
    flow.base = base
    try:
        page.goto(f"{base}/workspace/")
        page.wait_for_timeout(1000)
        assert urlsplit(page.url).path == "/workspace/" and not flow.intro_requests(), ("the workspace entry played the intro", page.url)
        flow.goto("#/start")
        flow.shot("00-workspace-start")
        flow.start()
        report = {"viewport": [width, height], "reduced_motion": not motion, "deep_links": flow.deep_links(),
                  "replay": flow.replay("?source=replay#/loans/loan-demo-002/evidence", motion), "legacy": flow.legacy_film()}
        assert not flow.csp_violations, flow.csp_violations[:5]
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
    ap.add_argument("--url", default=DEFAULT_URL, help="running demo, e.g. http://127.0.0.1:8030")
    ap.add_argument("--profile", choices=["desktop", "mobile", "both"], default="both")
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    with urlopen(f"{args.url}/healthz", timeout=5) as r:
        assert r.status == 200
    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome)
        report = {"browser": browser.version, "base": args.url, "profiles": {}}
        for name, w, hgt in (("desktop", 1440, 900), ("mobile", 390, 844)):
            if args.profile in (name, "both"):
                for motion in (True, False):
                    report["profiles"][f"{name}-{'motion' if motion else 'reduced'}"] = run_profile(
                        browser, args.url, args.out, name, w, hgt, motion)
        browser.close()
    (args.out / "intro-navigation.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Intro navigation passed: {', '.join(report['profiles'])}")


if __name__ == "__main__":
    main()
