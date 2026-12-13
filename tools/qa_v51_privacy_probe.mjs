/** V5.1 privacy probe: two independent sessions against one isolated preview.
 *
 * Lender = Casey Closer. Counterparty = the insurer peer created by the lender's own invitation,
 * so the peer is genuinely task-scoped and cannot be faked by picking a different login.
 *
 * For each session it records what the API actually returned (status + selected fields), then
 * captures both viewports. Screenshots are supporting evidence; the API responses are the proof.
 *
 *   node tools/qa_v51_privacy_probe.mjs --base http://127.0.0.1:8123 \
 *     --tenant org-... --out var/qa-cycle/privacy
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, index, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[index + 1]]);
  return acc;
}, []));
const BASE = (args.base || "http://127.0.0.1:8123").replace(/\/$/, "");
const PORT = Number(args.port || 9455);
const OUT = args.out || "var/qa-cycle/privacy";
const CHROME = args.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TENANT = args.tenant || "";
const LOAN = args.loan || "";
const TASK = args.task || "";
const CLOSER = { subject: "casey.closer@example.com", passphrase: "synthetic-closer-passphrase" };
const PEER = { subject: args.peer || "", passphrase: "synthetic-insurer-passphrase" };
const PROFILE = `${process.cwd().replaceAll("\\", "/")}/var/qa-cycle/chrome-privacy`;
mkdirSync(OUT, { recursive: true });

// Every field that must never appear in a counterparty payload.
const LENDER_ONLY = ["origin", "origin_run_id", "origin_report_hash", "origin_claim_group",
  "origin_claim_type", "origin_claim_index", "finding_id", "run-internal", "FINANCIAL",
  "investigation", "requested_fee_key"];

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });

async function endpoint(path) {
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}${path}`); if (r.ok) return r.json(); } catch {}
    await sleep(250);
  }
  throw new Error("devtools endpoint never became ready");
}
const version = await endpoint("/json/version");

let id = 1;
const sessions = {};
let consoleErrors = [];

// One browser context per role: two tabs in the same profile would share a cookie jar, so the second
// sign-in silently replaces the first and both "sessions" end up as the same principal. Targets inside
// an isolated context are not listed by /json/list, so attach to them over the browser socket instead.
async function openSession(label) {
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const pending = new Map();
  let send = null;
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const slot = pending.get(message.id);
    if (!slot) return;
    pending.delete(message.id);
    if (message.error) slot.reject(new Error(message.error.message)); else slot.resolve(message.result);
  };
  const browser = (method, params = {}) => new Promise((resolve, reject) => {
    const next = id++;
    pending.set(next, { resolve, reject });
    ws.send(JSON.stringify({ id: next, method, params }));
  });
  const { browserContextId } = await browser("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await browser("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser("Target.attachToTarget", { targetId, flatten: true });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = id++;
    pending.set(next, { resolve, reject });
    ws.send(JSON.stringify({ id: next, sessionId, method, params }));
  });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
      return;
    }
    if (message.method === "Runtime.exceptionThrown") {
      consoleErrors.push(`${label}: ` + (message.params.exceptionDetails.exception?.description?.split("\n")[0] || "exception"));
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      consoleErrors.push(`${label}: console ` + message.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 160));
    }
  };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  sessions[label] = { ws, send };
  return sessions[label];
}

async function evaluate(label, expression) {
  const result = await sessions[label].send("Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function goto(label, url, wait = 1600) {
  await sessions[label].send("Page.navigate", { url });
  await sleep(wait);
}

const steps = [];
function step(name, value) {
  const text = JSON.stringify(value);
  steps.push({ name, ...value });
  console.log(`\n## ${name}\n${text}`);
}

async function shot(label, name, width, height, hash) {
  await sessions[label].send("Emulation.setDeviceMetricsOverride",
    { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await sessions[label].send("Page.navigate", { url: `${BASE}/app.html${hash}` });
  await sleep(1900);
  // The demo workspace opens a persona switcher over the app; close it so the shot shows the view.
  await evaluate(label, `(() => {
    const dlg = document.querySelector('dialog[open], .modal[open], [role="dialog"]');
    const btn = [...document.querySelectorAll('button')].find((b) => /^close$/i.test(b.textContent.trim()));
    if (btn && dlg) { btn.click(); }
    return true;
  })()`);
  await sleep(700);
  const state = JSON.parse(await evaluate(label, `JSON.stringify({
    h1: (document.querySelector('#view h1') || {}).textContent || '',
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    text: (document.querySelector('#view') || document.body).innerText.replace(/\\s+/g, ' ').slice(0, 1200)
  })`));
  const png = await sessions[label].send("Page.captureScreenshot", { format: "png" });
  const file = `${OUT}/${name}-${width}x${height}.png`;
  writeFileSync(file, Buffer.from(png.data, "base64"));
  console.log(`shot ${name} ${width}x${height} h1="${state.h1.trim().slice(0, 46)}" overflow=${state.sw > state.iw + 1}`);
  return { file, ...state };
}

/** Sign in through the API from inside the page, so the cookie lands in that page's jar. */
async function signIn(label, who) {
  await goto(label, `${BASE}/signin.html?tab=signin`, 900);
  const out = await evaluate(label, `(async () => {
    const r = await fetch('/v1/session/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-verdict-request': '1' },
      body: JSON.stringify({ tenant_id: ${JSON.stringify(TENANT)}, subject: ${JSON.stringify(who.subject)},
                             passphrase: ${JSON.stringify(who.passphrase)} })
    });
    return JSON.stringify({ status: r.status, body: await r.text() });
  })()`);
  const parsed = JSON.parse(out);
  if (parsed.status !== 200) throw new Error(`${label} sign-in failed: ${out.slice(0, 300)}`);
  return parsed.status;
}

// Writes are idempotency-keyed, so every call needs a distinct key or the second POST to the same
// path replays the first response instead of performing the write.
let writeSeq = 0;

/** Call an endpoint from the page and report the status plus the body. */
async function call(label, method, path, body) {
  const key = method === "GET" ? null : `qa-privacy-${Date.now()}-${writeSeq++}`;
  const out = await evaluate(label, `(async () => {
    const r = await fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)},
      credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-verdict-request': '1'
        ${key ? `, 'idempotency-key': ${JSON.stringify(key)}` : ""} },
      ${body ? `body: JSON.stringify(${JSON.stringify(body)})` : ""} });
    return JSON.stringify({ status: r.status, body: await r.text() });
  })()`);
  const parsed = JSON.parse(out);
  let json = null;
  try { json = JSON.parse(parsed.body); } catch {}
  return { status: parsed.status, json, raw: parsed.body.slice(0, 900) };
}

function leaks(payload) {
  const text = JSON.stringify(payload ?? "");
  return LENDER_ONLY.filter((needle) => text.includes(needle));
}

try {
  await openSession("lender");
  await openSession("peer");

  step("lender sign-in", { status: await signIn("lender", CLOSER) });
  step("peer sign-in", { status: await signIn("peer", PEER) });

  const task = TASK || (args.taskFrom || "");
  if (!task) throw new Error("pass --task <task_id>");

  // 1. Lender sees its own note and its own provenance, on detail and, if listed, on list.
  const lenderDetail = await call("lender", "GET", `/v1/tasks/${task}`);
  step("lender detail", {
    status: lenderDetail.status,
    instructions: lenderDetail.json?.instructions,
    has_origin: Boolean(lenderDetail.json?.origin),
    requested_fee_key: lenderDetail.json?.requested_fee_key,
    state: lenderDetail.json?.state,
  });
  const lenderQueue = LOAN ? await call("lender", "GET", `/v1/loans/${LOAN}/tasks`).catch(() => null) : null;
  const lenderEntry = (lenderQueue?.json?.items || []).find((i) => i.task_id === task);
  step("lender queue", { status: lenderQueue?.status, count: lenderQueue?.json?.items?.length ?? null,
    entry_has_expected_version: Object.hasOwn(lenderEntry ?? {}, "expected_version") });

  // 2. The counterparty reads the same task through list and detail.
  const peerList = await call("peer", "GET", "/v1/assigned-tasks");
  const entry = (peerList.json?.items || []).find((i) => i.task_id === task) || peerList.json?.items?.[0];
  const peerDetail = await call("peer", "GET", `/v1/tasks/${task}`);
  step("peer assigned list", {
    status: peerList.status,
    count: peerList.json?.items?.length ?? null,
    entry_instructions: entry?.instructions,
    entry_permitted: entry?.permitted_fields,
    leaks: leaks(peerList.json),
  });
  step("peer detail", {
    status: peerDetail.status,
    instructions: peerDetail.json?.instructions,
    permitted_fields: peerDetail.json?.permitted_fields,
    state: peerDetail.json?.state,
    requested_fee_key: peerDetail.json?.requested_fee_key,
    leaks: leaks(peerDetail.json),
  });
  step("list and detail agree", {
    same_instructions: entry?.instructions === peerDetail.json?.instructions,
    same_state: entry?.state === peerDetail.json?.state,
    same_scope: JSON.stringify(entry?.permitted_fields) === JSON.stringify(peerDetail.json?.permitted_fields),
  });

  // 3. Direct access attempts the counterparty must not be able to make.
  for (const path of ["/v1/tenants", "/v1/members", "/v1/loans", `/v1/loans/${LOAN}`, "/v1/approvals?limit=5"]) {
    const attempt = await call("peer", "GET", path);
    step(`peer blocked ${path}`, { status: attempt.status, leaks: attempt.status === 200 ? leaks(attempt.json) : [] });
  }
  const peerQueue = peerList.json?.items?.length ?? 0;
  step("peer cannot enumerate other tasks", {
    assigned_count: peerQueue,
    only_own_task: (peerList.json?.items || []).every((i) => i.task_id === task),
  });

  // 4. Both sessions, both viewports.
  const shopper = { lender: [], peer: [] };
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    shopper.lender.push(await shot("lender", "lender-requests", w, h, LOAN ? `#/loans/${LOAN}/requests` : "#/tasks"));
    shopper.lender.push(await shot("lender", "lender-task", w, h, `#/tasks`));
    shopper.peer.push(await shot("peer", "peer-queue", w, h, `#/tasks`));
    shopper.peer.push(await shot("peer", "peer-overview", w, h, `#/overview`));
  }

  // 5. Revocation must be proven on a peer that is disposable, so re-running this probe leaves the
  // seeded insurer (the one used for the screenshots) usable. The lender invites a second insurer,
  // that insurer accepts, then the lender withdraws *that* request.
  let revocation = { withdrawn: false };
  if (LOAN) {
    const invited = await call("lender", "POST", `/v1/loans/${LOAN}/counterparty-invitations`, {
      display_name: "Harborline Mutual (browser probe)", kind: "INSURANCE_BINDER",
      instructions: "Browser-probe withdrawal target.", expires_in_seconds: 1800,
    });
    if (invited.status === 201 && invited.json?.invitation_code) {
      await openSession("disposable");
      await goto("disposable", `${BASE}/`);  // a fresh context starts on about:blank; relative fetch needs an origin
      const accepted = await call("disposable", "POST", "/v1/invitations/accept",
        { invitation_code: invited.json.invitation_code, passphrase: PEER.passphrase });
      const target = invited.json.task_id;
      const revoked = await call("lender", "POST", `/v1/tasks/${target}/access/revoke`, { reason: "privacy probe" });
      const afterRevoke = await call("disposable", "GET", `/v1/tasks/${target}`);
      const afterRevokeList = await call("disposable", "GET", "/v1/assigned-tasks");
      const lenderAfter = await call("lender", "GET", `/v1/tasks/${target}`);
      revocation = {
        withdrawn: true,
        accept_status: accepted.status,
        revoke_status: revoked.status,
        peer_detail_after: afterRevoke.status,
        peer_assign_after: afterRevokeList.status,
        lender_detail_after: lenderAfter.status,
        lender_access_revoked: lenderAfter.json?.access_revoked,
        peer_still_listed: (afterRevokeList.json?.items || []).some((i) => i.task_id === target),
      };
    }
  }
  const seededStill = await call("peer", "GET", `/v1/tasks/${task}`);
  step("revocation", { ...revocation, seeded_peer_still_reads: seededStill.status });

  const verdict = {
    release_allowed: false,
    peer_statuses: { assign: peerList.status, detail: peerDetail.status },
    leak_fields_found: [...leaks(peerList.json), ...leaks(peerDetail.json)],
    lender_note_visible_to_peer: LENDER_ONLY.concat(["Private finding"]).some((n) =>
      JSON.stringify(entry?.instructions ?? "").includes(n)),
    console_errors: consoleErrors.slice(0, 12),
    screenshots: shopper,
  };
  step("verdict", verdict);
  writeFileSync(`${OUT}/probe.json`, JSON.stringify({ steps, verdict }, null, 2));
  console.log(`\nwrote ${OUT}/probe.json`);
  if (verdict.leak_fields_found.length) throw new Error(`LEAK: ${verdict.leak_fields_found.join(",")}`);
  if (peerDetail.status !== 200 || peerList.status !== 200) throw new Error("peer could not read an assigned task");
} finally {
  for (const s of Object.values(sessions)) s.ws.close();
  chrome.kill();
}
