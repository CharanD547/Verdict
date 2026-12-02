"""Interop against Cognizant's reference agentic websites, in real Chrome.

Origins (start them first):
  Tidewhistle Guesthouse   http://127.0.0.1:8080   Cognizant reference site, unmodified  (tools/serve_reference.py)
  Marrow Point Harbor      http://localhost:8081   Cognizant reference site, unmodified
  Interop lab caller       http://127.0.0.1:8086   our test harness
  lender workspace         http://127.0.0.1:8010   (tools/serve_demo.py --port 8010 --new-run)
  Harborline / Keystone    http://localhost:8082, http://[::1]:8083   (tools/serve_peers.py)

Three levels, reported separately:
  discovery   each side's public agent files are readable from the other side's origin (CORS)
  their site  the reference site's own page and runtime, run by a visitor, meets our Keystone
  execution   our caller loads the reference network, which runs in our page and composes further

Every model call uses the runtime's built-in browser mock (browser://mock). No provider
and no real key are involved, so no answer here comes from a model.

Usage: uv run --with playwright python tools/verify_reference_interop.py [--out evidence/interop]
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from urllib.request import urlopen

GUESTHOUSE, HARBOR, LAB = "http://127.0.0.1:8080", "http://localhost:8081", "http://127.0.0.1:8086"
LENDER, INSURER, TITLE = "http://127.0.0.1:8010", "http://localhost:8082", "http://[::1]:8083"
PLACEHOLDER_KEY = "reference-test-placeholder-not-a-key"
MOCK_ROUTER, MOCK_MODEL = "browser://mock", "neuro-san-mock-browser"
KEY_COOKIE = "nsweb_byok_profiles_v1"
PROVIDER_HOSTS = ("otari.ai", "openrouter.ai", "api.openai.com")

TRACE = """() => {
  const t = window.__nsweb?.trace;
  if (!t) return null;
  const spans = [...t.spans.values()].map(s => ({kind: s.kind, origin: s.origin, peerOrigin: s.peerOrigin, network: s.network,
    agent: s.agent, url: s.url, model: s.model, mock: s.mock, respModel: s.respModel, status: s.status, error: s.error}));
  const notes = t.events.filter(e => e.phase === "note" && /consent|composition/.test(e.kind))
    .map(e => ({kind: e.kind, origin: e.origin, peerOrigin: e.peerOrigin, target: e.target, reason: e.reason, decision: e.decision}));
  return {spans, notes};
}"""


class Visit:
    """One browser context: a visitor on one site."""

    def __init__(self, browser, out: Path, name: str):
        self.ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(20000)
        self.out, self.name = out, name
        self.requests: list[dict] = []
        self.errors: list[str] = []
        self.consents: list[dict] = []
        self.dialogs: list[str] = []
        self.ctx.on("request", lambda r: self.requests.append({"url": r.url, "method": r.method,
                                                                "cookie": KEY_COOKIE in (r.headers.get("cookie") or "")}))
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))

    def shot(self, label: str) -> str:
        path = self.out / f"{self.name}-{label}.png"
        self.page.screenshot(path=path, full_page=True)
        return path.name

    def ask(self, text: str, allow: tuple[str, ...], timeout: float = 120) -> dict:
        """Send one message and answer every card until the turn ends. Partner origins in allow get
        "allow"; any other card is declined, and every confirmation dialog is declined."""
        self.page.locator("#ns-input").fill(text)
        self.page.locator("#ns-send").click()
        deadline = time.time() + timeout
        while time.time() < deadline:
            for card in self.page.locator("#ns-msgs .ns-consent:not(.ns-action-window)").all():
                buttons = card.locator("button[data-d=allow]")
                if not buttons.count() or not buttons.first.is_visible():
                    continue
                body = card.inner_text()
                origin = next((o for o in allow if o.split("//")[1] in body), None)
                card.locator(f"button[data-d={'allow' if origin else 'decline'}]").click()
                self.consents.append({"card": body[:300], "decision": "allow" if origin else "decline"})
            for d in self.page.locator("dialog[open]").all():
                self.dialogs.append(d.inner_text()[:300])
                decline = d.locator(".assistant-decline, button:has-text('Cancel'), button:has-text('Decline')")
                (decline.first if decline.count() else d.locator("button").last).click()
            trace = self.page.evaluate(TRACE)
            runs = [s for s in (trace or {}).get("spans", []) if s["kind"] == "run"]
            if runs and all(s["status"] != "running" for s in runs):
                return trace
            time.sleep(0.5)
        raise AssertionError(f"{self.name}: the turn did not finish in {timeout}s")

    def last_reply(self) -> str:
        texts = self.page.locator("#ns-msgs .ns-msg.bot").all_inner_texts()
        return texts[-1] if texts else ""

    def close(self) -> None:
        self.ctx.close()


def discovery(browser, out: Path) -> dict:
    """Each side reads the other's public agent files from its own page, as a browser runtime would."""
    probe = """async (urls) => Promise.all(urls.map(async (u) => {
      try { const r = await fetch(u, {credentials: "omit"}); const t = await r.text(); return [u, r.status, t.length]; }
      catch (e) { return [u, 0, String(e)]; }
    }))"""
    pairs = {
        f"{GUESTHOUSE}/ (their page)": [f"{LENDER}/workspace/agent-manifest.json", f"{LENDER}/workspace/closing_coordinator.network.json",
                                        f"{INSURER}/agent-manifest.json", f"{INSURER}/hazard_insurance_desk.network.json",
                                        f"{TITLE}/agent-manifest.json", f"{TITLE}/title_escrow_desk.network.json"],
        f"{LENDER}/workspace/ (our page)": [f"{GUESTHOUSE}/agent-manifest.json", f"{GUESTHOUSE}/tidewhistle_guesthouse.network.json",
                                            f"{HARBOR}/agent-manifest.json", f"{HARBOR}/marrow_point_harbor_tours.network.json"],
    }
    v = Visit(browser, out, "discovery")
    result = {}
    try:
        for page_url, urls in pairs.items():
            v.page.goto(page_url.split(" ")[0])
            rows = v.page.evaluate(probe, urls)
            result[page_url] = {u: status for u, status, _ in rows}
            assert all(status == 200 for _, status, _ in rows), rows
    finally:
        v.close()
    return result


def their_site(browser, out: Path) -> dict:
    """A visitor on Harbor Tours, with the reference runtime's own settings and browser mock."""
    v = Visit(browser, out, "reference-harbor")
    try:
        v.page.goto(f"{HARBOR}/")
        settings = v.page.locator("details.ns-settings")
        settings.wait_for(timeout=30000)
        if settings.get_attribute("open") is None:
            settings.locator("summary").first.click()
        v.page.locator("#ns-key").fill(PLACEHOLDER_KEY)
        advanced = v.page.locator("details.ns-settings-advanced")
        if advanced.count() and advanced.get_attribute("open") is None:
            advanced.locator("summary").first.click()
        v.page.locator("#ns-router").fill(MOCK_ROUTER)
        v.page.locator("#ns-model").fill(MOCK_MODEL)
        with v.page.expect_navigation():
            v.page.locator("#ns-apply").click()
        v.page.locator("#ns-input").wait_for(timeout=30000)
        # The reference runtime, unguarded, mirrors the setup into a cookie for the whole host name.
        jar = [c for c in v.ctx.cookies() if c["name"] == KEY_COOKIE]
        upstream_cookie = {"set_by": HARBOR, "domain": jar[0]["domain"] if jar else None,
                           "holds_placeholder_key": bool(jar) and PLACEHOLDER_KEY in json.dumps(jar[0]["value"])}
        trace = v.ask("Where can we stay nearby?", allow=(GUESTHOUSE, TITLE))
        shot = v.shot("01-their-page-after-turn")
        reply = v.last_reply()
        # Our Harborline shares that host name. Its page must neither read nor adopt the key.
        v.page.goto(f"{INSURER}/")
        v.page.locator("#ns-msgs, #assistant-status").first.wait_for(timeout=30000)
        v.page.wait_for_function("() => window.__nsweb?.engine", timeout=30000)
        harborline = v.page.evaluate("""() => ({cookie_readable: document.cookie.includes('nsweb_byok'),
            key_adopted: !!window.__nsweb.engine.byokKey, localStorage_has_key: JSON.stringify(localStorage).includes('nsweb-byok')})""")
        sent = [r for r in v.requests if r["url"].startswith(INSURER) and r["cookie"]]
        report = {"upstream_cookie": upstream_cookie, "harborline_page": harborline,
                  "browser_still_sends_cookie_to_harborline": len(sent), "trace": trace, "consents": v.consents,
                  "dialogs_declined": len(v.dialogs), "reply": reply[:600], "screenshot": shot, "page_errors": v.errors}
    finally:
        v.close()
    spans = report["trace"]["spans"]
    assert upstream_cookie["holds_placeholder_key"], "expected the unguarded reference runtime to mirror its setup into a host cookie"
    assert harborline == {"cookie_readable": False, "key_adopted": False, "localStorage_has_key": False}, harborline
    assert any(s["kind"] == "agent" and s["network"] == "tidewhistle_guesthouse" for s in spans), "guesthouse network did not run"
    keystone = [s for s in spans if s["kind"] == "remote_fetch" and "[::1]:8083" in str(s["url"])]
    assert keystone and all(s["status"] == "error" and "No published network named 'little_oven_pizza'" in s["error"] for s in keystone), keystone
    assert all(s["mock"] for s in spans if s["kind"] == "model_call"), "a model call was not the browser mock"
    return report


def our_caller(browser, out: Path) -> dict:
    """Our caller loads the unmodified guesthouse network; it runs in our page on the built-in mock."""
    v = Visit(browser, out, "reference-lab")
    try:
        v.page.goto(f"{LAB}/")
        v.page.locator("#assistant-status").filter(has_text="built-in mock").wait_for(timeout=30000)
        trace = v.ask("Is any room free for two guests for two nights starting three weeks from today?",
                      allow=(GUESTHOUSE, HARBOR, TITLE))
        shot = v.shot("01-lab-after-turn")
        report = {"trace": trace, "consents": v.consents, "dialogs_declined": len(v.dialogs), "reply": v.last_reply()[:800],
                  "screenshot": shot, "page_errors": v.errors,
                  "provider_requests": [r["url"] for r in v.requests if any(h in r["url"] for h in PROVIDER_HOSTS)]}
    finally:
        v.close()
    spans, notes = report["trace"]["spans"], report["trace"]["notes"]
    agents = {(s["network"], s["agent"], s["origin"]) for s in spans if s["kind"] == "agent"}
    report["agents_run_in_our_page"] = sorted(map(list, agents))
    assert ("tidewhistle_guesthouse", "tidewhistle_assistant", "127.0.0.1:8080") in agents, agents
    fetched = [s for s in spans if s["kind"] == "remote_fetch"]
    report["remote_fetches"] = [{k: s[k] for k in ("url", "status", "error", "network")} for s in fetched]
    assert any(s["status"] == "ok" and s["network"] == "tidewhistle_guesthouse" for s in fetched), fetched
    assert any("guesthouse" in c["card"].lower() or "127.0.0.1:8080" in c["card"] for c in v.consents if c["decision"] == "allow")
    assert all(s["mock"] for s in spans if s["kind"] == "model_call") and not report["provider_requests"]
    report["composition_notes"] = notes
    assert ("marrow_point_harbor_tours", "harbor_tours_assistant", "localhost:8081") in agents, "the nested reference network did not run"
    assert any(n["kind"] == "composition_skip" and n["reason"] == "already visited in this request" for n in notes), notes
    assert any(n["kind"] == "composition_limit" for n in notes), notes
    assert any(s["status"] == "error" and "No published network named 'little_oven_pizza'" in (s["error"] or "") for s in fetched), fetched
    return report


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("evidence/interop"))
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    for url in (f"{GUESTHOUSE}/agent-manifest.json", f"{HARBOR}/agent-manifest.json", f"{LAB}/agent-manifest.json",
                f"{LENDER}/healthz", f"{INSURER}/agent-manifest.json", f"{TITLE}/agent-manifest.json"):
        with urlopen(url, timeout=5) as r:
            assert r.status == 200, url
    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome)
        report = {"browser": browser.version, "agentic_web": "1bf8022e00ad86284caf13094799be49f0708112 (unmodified examples)",
                  "inference": {"router": MOCK_ROUTER, "model": MOCK_MODEL, "kind": "the runtime's built-in browser mock; not a model"},
                  "discovery": discovery(browser, args.out),
                  "their_site": their_site(browser, args.out),
                  "our_caller_executes_reference_network": our_caller(browser, args.out)}
        browser.close()
    (args.out / "reference-interop.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Reference interop passed: discovery, their site, our caller executes the reference network")


if __name__ == "__main__":
    main()
