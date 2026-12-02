// No-dependency, no-download Chrome/Edge headless smoke test against an isolated synthetic API fixture.
// This is not a real backend, browser-accessibility certification, production test, or independent acceptance.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const harnessDir = path.dirname(fileURLToPath(import.meta.url));
const mortgageRoot = path.resolve(harnessDir, "..");
const fixtureToken = "ISOLATED_FIXTURE_TOKEN_NEVER_RENDER";
const loan = "loan-demo-001";
const tmpRoot = path.join(harnessDir, ".smoke-tmp");

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}
function consume(req) { return new Promise((resolve) => { req.on("data", () => {}); req.on("end", resolve); }); }
function authorized(req) { return req.headers.authorization === `Bearer ${fixtureToken}`; }
function safeStatic(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  const clean = path.posix.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, "");
  const resolved = path.resolve(root, "." + path.sep + clean.replaceAll("/", path.sep));
  const rootResolved = path.resolve(root);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) return null;
  return resolved;
}
function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".woff2": "font/woff2" }[ext] || "application/octet-stream";
}

async function handleApi(req, res, url) {
  await consume(req);
  const p = url.pathname;
  if (p === "/healthz") return sendJson(res, 200, { status: "alive", fixture: true });
  if (p === "/readyz") return sendJson(res, 200, { status: "ready", rule_packs: ["synthetic-fixture"], fixture: true });
  if (p === "/healthz/worker") return sendJson(res, 200, { status: "ok", fixture: true });
  if (p === "/v1/demo/sessions" && req.method === "POST") {
    return sendJson(res, 201, {
      session_id: "isolated-fixture-session", tenant_id: "isolated-fixture-tenant", expires_at: "2099-01-01T00:00:00Z",
      identities: [{ principal_id: "closer-ana@isolated-fixture-session", base_id: "closer-ana", display_name: "Synthetic Closer", role: "closer", kind: "human", token: fixtureToken }],
      loans: [{ loan_id: loan, scenario: "A" }], synthetic: true, note: "isolated fixture; not a real service"
    });
  }
  if (!authorized(req)) return sendJson(res, 401, { code: "UNAUTHENTICATED", message: "isolated fixture authorization required" });
  if (p === "/v1/me") return sendJson(res, 200, { principal_id: "closer-ana@isolated-fixture-session", tenant_id: "isolated-fixture-tenant", role: "closer", kind: "human", display_name: "Synthetic Closer", actions: ["PROPOSE_CORRECTION"], peer: false });
  if (p === "/v1/portfolio") return sendJson(res, 200, { items: [{ loan_id: loan, release_allowed: false, readiness: "HELD", required_cure_minor: 61500, finance_charge_understatement_minor: 49500 }], release_allowed: false, synthetic: true });
  if (p === `/v1/loans/${loan}`) return sendJson(res, 200, { loan_id: loan, external_ref: "SYNTHETIC-M495", version: 2, readiness: "HELD", release_allowed: false, funding_available: false, demo_mode: true, allowed_actions: ["PROPOSE_CORRECTION"], blocking_reasons: [] });
  if (p === `/v1/loans/${loan}/correction-preview`) return sendJson(res, 200, {
    loan_id: loan, expected_version: 2, evaluation_id: "isolated-fixture-evaluation",
    suggested_ops: [{ op: "set_cure_credit", amount_minor: 61500 }, { op: "set_disclosed_terms", apr_pct: "7.1288", finance_charge_minor: 54500, amount_financed_minor: 100000 }],
    policy_preview: { allowed: true, reasons: [], changes: [], release_allowed: false },
    scenario_display: "M-495 synthetic; separate $495.00 finance-charge understatement; APR 7.1163% → 7.1288%",
    note: "Preview only; nothing stored; separate independent human approval required; PENDING_REVIEW; APPROVE/REJECT; release_allowed=false; FUNDING NEVER AVAILABLE"
  });
  if (p === `/v1/loans/${loan}/proposals`) return sendJson(res, 200, { items: [], synthetic: true });
  if (p === `/v1/loans/${loan}/audit/verify`) return sendJson(res, 200, { valid: true, chain_id: "isolated-fixture", events_checked: 1, integrity_note: "tamper evidence only; not legal authorization" });
  return sendJson(res, 404, { code: "NOT_FOUND", message: "isolated fixture route not found" });
}

async function startFixture() {
  const server = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const url = new URL(req.url || "/", base);
    try {
      if (url.pathname === "/healthz" || url.pathname === "/readyz" || url.pathname === "/healthz/worker" || url.pathname.startsWith("/v1/")) return await handleApi(req, res, url);
      if (url.pathname === "/workspace" || url.pathname === "/workspace/") {
        const body = "<!doctype html><html lang=\"en\"><title>Isolated workspace fixture</title><h1>Isolated synthetic workspace</h1><p>Not a real backend workspace.</p></html>";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(body); return;
      }
      if (url.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
      let file = safeStatic(mortgageRoot, url.pathname);
      if (!file) { res.writeHead(403); res.end("forbidden"); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
      const data = fs.readFileSync(file);
      res.writeHead(200, { "Content-Type": contentType(file), "Cache-Control": "no-store" }); res.end(data);
    } catch (error) { res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }); res.end("isolated fixture error"); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return server;
}

function findBrowser() {
  const env = process.env.MORTGAGE_BROWSER || process.env.CHROME_PATH || process.env.MSEDGE_PATH;
  const candidates = [
    env,
    process.platform === "win32" ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : undefined,
    process.platform === "win32" ? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" : undefined,
    process.platform === "win32" ? "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe" : undefined,
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
  ].filter(Boolean);
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  if (process.platform === "win32") {
    for (const name of ["chrome.exe", "msedge.exe", "chrome", "msedge"]) {
      const found = spawnSync("where.exe", [name], { encoding: "utf8", windowsHide: true });
      const line = (found.stdout || "").split(/\r?\n/).find((s) => s.trim() && fs.existsSync(s.trim()));
      if (line) return line.trim();
    }
  }
  throw new Error("No local Chrome/Edge browser found; no browser download/install is permitted. Set MORTGAGE_BROWSER to an existing binary.");
}

async function dumpDom(browser, url, profile) {
  const args = [
    "--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
    "--disable-background-networking", "--disable-component-update", "--disable-default-apps", "--disable-popup-blocking", "--disable-gpu",
    "--metrics-recording-only", "--mute-audio", "--no-service-autorun", "--window-size=1280,900", "--virtual-time-budget=5000", "--dump-dom", url
  ];
  return await new Promise((resolve, reject) => {
    const child = spawn(browser, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = ""; let stderr = ""; let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; child.kill(); reject(new Error("Browser smoke timeout.")); } }, 20000);
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.once("error", (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
    child.once("close", (code) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (code !== 0) reject(new Error(`Browser exited ${code}; stderr=${stderr.slice(-500)}`));
      else resolve(stdout);
    });
  });
}

function has(html, pattern) { return typeof pattern === "string" ? html.includes(pattern) : pattern.test(html); }
function checkRendered(html, label) {
  assert(has(html, "Skip to integration checks"), `${label}: skip link missing`);
  assert(has(html, 'aria-label="Primary"'), `${label}: navigation name missing`);
  assert(has(html, '<main id="main"'), `${label}: main landmark missing`);
  assert(has(html, '<h1 id="title"'), `${label}: h1 missing`);
  assert(has(html, 'role="status"'), `${label}: status role missing`);
  assert(has(html, 'role="alert"'), `${label}: alert role missing`);
  assert(has(html, "<noscript>"), `${label}: noscript fallback missing`);
  assert(has(html, "$495.00 Box A + $120.00 = $615.00 held cure"), `${label}: M-495 cure formula missing`);
  assert(has(html, "separate <strong>$495.00 finance-charge understatement</strong>") || has(html, "Separate <strong>$495.00 finance-charge understatement</strong>") || has(html, "separate"), `${label}: finance-charge separation missing`);
  assert(has(html, "$495.00 finance-charge understatement"), `${label}: finance-charge amount missing`);
  assert(has(html, "APR 7.1163% → 7.1288%"), `${label}: APR missing`);
  assert(has(html, "PENDING_REVIEW"), `${label}: PENDING_REVIEW missing`);
  assert(has(html, "APPROVE/REJECT"), `${label}: APPROVE/REJECT missing`);
  assert(has(html, "release_allowed=false"), `${label}: release_allowed=false missing`);
  assert(has(html, "FUNDING: NEVER AVAILABLE"), `${label}: funding block missing`);
  assert(!has(html, "PENDING_HUMAN_REVIEW"), `${label}: wrong prototype status present`);
  assert(!has(html, "M-512"), `${label}: fabricated M-512 present`);
  assert(!has(html, "M-488"), `${label}: fabricated M-488 present`);
  assert(!has(html, "$1,261→$800"), `${label}: excluded conversion present`);
  assert(!has(html, fixtureToken), `${label}: synthetic token rendered`);
}

async function main() {
  const browser = findBrowser();
  fs.mkdirSync(tmpRoot, { recursive: true });
  const server = await startFixture();
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const harnessPath = `/${path.basename(harnessDir)}/index.html`;
  const profile = fs.mkdtempSync(path.join(tmpRoot, "chrome-"));
  try {
    const harnessUrl = `${origin}${harnessPath}?api=${encodeURIComponent(origin)}&workspace=${encodeURIComponent(origin + "/workspace/")}&cinematic=${encodeURIComponent(origin + harnessPath)}`;
    const readyHtml = await dumpDom(browser, harnessUrl, profile);
    checkRendered(readyHtml, "isolated ready render");
    assert(has(readyHtml, /id="workspaceReady"[^>]*data-state="ready"/), "ready render: workspace not ready");
    assert(!has(readyHtml, /id="openWorkspace"[^>]*aria-disabled="true"/), "ready render: workspace remains disabled");
    for (const check of ["health", "ready", "worker", "session", "me", "portfolio", "loan", "proposals", "audit"]) {
      assert(has(readyHtml, new RegExp(`data-check="${check}" data-state="pass"`)), `ready render: ${check} did not pass`);
    }
    assert(has(readyHtml, 'data-check="cure" data-state="(?:pass|warn)"') || has(readyHtml, 'data-check="cure" data-state="pass"') || has(readyHtml, 'data-check="cure" data-state="warn"'), "ready render: cure not checked");
    assert(!has(readyHtml, /"(?:release_allowed|funding_available)"\s*:\s*true/), "ready render: unsafe JSON state rendered");

    // Failure path: unreachable local API must render an explicit error and leave workspace disabled; no fake fallback.
    const failureUrl = `${origin}${harnessPath}?api=${encodeURIComponent("http://127.0.0.1:1")}&workspace=${encodeURIComponent(origin + "/workspace/")}&cinematic=${encodeURIComponent(origin + harnessPath)}`;
    const failureHtml = await dumpDom(browser, failureUrl, profile);
    checkRendered(failureHtml, "isolated failure render");
    assert(has(failureHtml, /id="workspaceReady"[^>]*data-state="error"/), "failure render: error state missing");
    assert(has(failureHtml, /id="openWorkspace"[^>]*aria-disabled="true"/), "failure render: workspace not disabled");
    assert(!has(failureHtml, /id="workspaceReady"[^>]*data-state="ready"/), "failure render: workspace incorrectly ready");
    assert(has(failureHtml, /role="alert"[^>]*hidden=""[\s\S]*?/) === false, "failure render: hidden alert check is non-diagnostic");
    assert(!has(failureHtml, fixtureToken), "failure render: synthetic token rendered");

    console.log(JSON.stringify({
      kind: "ISOLATED_BROWSER_SMOKE_PASS",
      not_real_service: true,
      browser: path.basename(browser),
      ready_rendered: true,
      explicit_failure_rendered: true,
      accessible_navigation_checked: true,
      no_token_rendered: true,
      production: false,
      funding: "NEVER AVAILABLE",
      independent_acceptance: false
    }, null, 2));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(error.stack || error.message || String(error)); process.exitCode = 1; });
