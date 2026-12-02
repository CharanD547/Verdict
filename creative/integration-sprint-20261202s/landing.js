(() => {
  "use strict";

  const TIMEOUT_MS = 6000;
  const SYNTHETIC_LOAN = "loan-demo-001";
  const $ = (id) => document.getElementById(id);
  const query = new URLSearchParams(location.search);
  const injected = window.__MORTGAGE_INTEGRATION__ || {};
  const metaApi = document.querySelector('meta[name="mortgage-api"]')?.content || "";

  // This local-only harness refuses credentials, remote origins, and non-HTTP(S) URLs.
  function localUrl(raw, fallback = "") {
    if (raw === null || raw === undefined || raw === "") return fallback;
    let url;
    try { url = new URL(String(raw), location.href); }
    catch { throw new Error("Invalid configured URL."); }
    if (url.username || url.password) throw new Error("URLs containing credentials are refused.");
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
    const sameOrigin = url.origin === location.origin;
    if (!loopback && !sameOrigin) throw new Error("Only loopback or same-origin local URLs are supported.");
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only HTTP(S) local URLs are supported.");
    return url.href;
  }

  let apiRaw;
  let apiUrl;
  let workspaceUrl;
  let cinematicUrl;
  try {
    apiRaw = query.get("api") ?? injected.apiUrl ?? (metaApi || location.origin);
    apiUrl = localUrl(apiRaw, location.origin);
    const apiParsed = new URL(apiUrl);
    if (apiParsed.search || apiParsed.hash) throw new Error("API base must not contain query or fragment; tokens in URLs are refused.");
    apiUrl = (apiParsed.origin + apiParsed.pathname).replace(/\/+$/, "");
    const workspaceRaw = query.get("workspace") ?? injected.workspaceUrl ?? `${apiUrl}/workspace/`;
    workspaceUrl = localUrl(workspaceRaw, `${apiUrl}/workspace/`);
    const cinematicRaw = query.get("cinematic") ?? injected.cinematicUrl ?? `${location.origin}/index.html`;
    cinematicUrl = localUrl(cinematicRaw, `${location.origin}/index.html`);
  } catch (error) {
    // Fail closed during initialization; no workspace link is enabled.
    document.addEventListener("DOMContentLoaded", () => {
      const message = error.message || "Invalid local URL configuration.";
      setWorkspace("error", `Not connected: ${message}`);
      setFailure(message);
    }, { once: true });
    return;
  }

  function workspaceHref() {
    const url = new URL(workspaceUrl);
    const existingHash = url.hash || `#/ledger/${encodeURIComponent(SYNTHETIC_LOAN)}`;
    url.hash = "";
    url.searchParams.set("api", apiUrl); // loopback API only; never a token
    url.hash = existingHash.startsWith("#") ? existingHash.slice(1) : existingHash;
    return url.href;
  }

  $("cinematicLink").href = cinematicUrl;
  $("cinematicShortcut").href = cinematicUrl;

  function setCheck(name, state, message) {
    const item = document.querySelector(`[data-check="${name}"]`);
    if (!item) return;
    item.dataset.state = state;
    const output = item.querySelector("span");
    if (output) output.textContent = message;
  }

  function setFailure(message) {
    const el = $("failure");
    el.hidden = !message;
    el.textContent = message || "No current error.";
  }

  function setWorkspace(state, message) {
    const status = $("workspaceReady");
    status.dataset.state = state;
    status.textContent = message;
    const ready = state === "ready";
    for (const id of ["workspaceLink", "openWorkspace"]) {
      const el = $(id);
      if (!el) continue;
      el.href = ready ? workspaceHref() : (id === "openWorkspace" ? "#" : "#workspace");
      el.setAttribute("aria-disabled", ready ? "false" : "true");
      if (ready) el.removeAttribute("aria-disabled");
      else el.setAttribute("aria-disabled", "true");
    }
  }

  function blockWorkspace(reason) {
    setWorkspace("error", `Not connected: ${reason}`);
    setFailure(reason);
  }

  async function fetchJson(url, { method = "GET", body, token } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const headers = { Accept: "application/json" };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (token) headers.Authorization = `Bearer ${token}`; // memory only; never URL/localStorage/output
      const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
      const text = await response.text();
      let data = null;
      if (text) {
        try { data = JSON.parse(text); }
        catch { throw new Error("Invalid JSON response."); }
      }
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText || ""}`.trim());
      return data;
    } catch (error) {
      throw new Error(error.name === "AbortError" ? "Local API timeout." : error.message || "Local API request failed.");
    } finally {
      clearTimeout(timer);
    }
  }

  async function runChecks() {
    setFailure("");
    setWorkspace("checking", "Checking local API; no server state claimed yet.");
    setCheck("api", "pass", apiUrl);
    for (const name of ["health", "ready", "worker", "session", "me", "portfolio", "loan", "cure", "proposals", "audit"]) {
      setCheck(name, "", "Not checked");
    }

    try {
      const health = await fetchJson(`${apiUrl}/healthz`);
      setCheck("health", "pass", JSON.stringify(health));

      const ready = await fetchJson(`${apiUrl}/readyz`);
      setCheck("ready", "pass", JSON.stringify(ready));

      try {
        const worker = await fetchJson(`${apiUrl}/healthz/worker`);
        setCheck("worker", "pass", JSON.stringify(worker));
      } catch (error) {
        setCheck("worker", "warn", `Worker not ready: ${error.message}`);
        // Worker is an independent blocker; read-only workspace checks continue without claiming a worker is healthy.
      }

      const created = await fetchJson(`${apiUrl}/v1/demo/sessions`, { method: "POST", body: {} });
      if (!created || !created.session_id || !Array.isArray(created.identities)) throw new Error("No isolated synthetic session returned.");
      if (created.synthetic === false) throw new Error("Backend did not identify session as synthetic.");
      setCheck("session", "pass", `isolated synthetic session created; no token displayed; expires_at=${created.expires_at || "unknown"}`);

      const human = created.identities.find((item) => item.token && item.base_id === "closer-ana") || created.identities.find((item) => item.token);
      if (!human || !human.token) throw new Error("No synthetic human identity in isolated session.");
      const token = human.token; // in-memory only for this read-only check

      const me = await fetchJson(`${apiUrl}/v1/me`, { token });
      if (me.kind !== "human") throw new Error("Synthetic workspace identity is not human.");
      setCheck("me", "pass", `real /v1/me response; synthetic role=${me.role || "unknown"}; no identifiers displayed`);

      const portfolio = await fetchJson(`${apiUrl}/v1/portfolio`, { token });
      if (!portfolio || !Array.isArray(portfolio.items)) throw new Error("Portfolio response has no items array.");
      if (portfolio.release_allowed === true) throw new Error("Portfolio permits release/funding.");
      setCheck("portfolio", "pass", `real /v1/portfolio; items=${portfolio.items.length}; release_allowed=${portfolio.release_allowed === false ? "false" : "not asserted"}; no funding`);

      const loanPath = `/v1/loans/${encodeURIComponent(SYNTHETIC_LOAN)}`;
      const loan = await fetchJson(`${apiUrl}${loanPath}`, { token });
      if (loan.loan_id !== SYNTHETIC_LOAN) throw new Error("Wrong loan returned.");
      if (loan.release_allowed !== false) throw new Error("Loan does not explicitly forbid release/funding.");
      if (loan.funding_available === true) throw new Error("Loan permits funding.");
      if (loan.demo_mode === false) throw new Error("Loan is not synthetic demo mode.");
      setCheck("loan", "pass", `real synthetic loan-demo-001; version=${loan.version ?? "unknown"}; readiness=${loan.readiness || "unknown"}; release_allowed=false`);

      try {
        const cure = await fetchJson(`${apiUrl}${loanPath}/correction-preview`, { token });
        const cureJson = JSON.stringify(cure);
        if (/"(?:release_allowed|funding_available)"\s*:\s*true/.test(cureJson)) throw new Error("Correction preview permits release/funding.");
        setCheck("cure", "pass", `real read-only correction preview; no stored changes; human approval required; release_allowed=false; bytes=${cureJson.length}`);
      } catch (error) {
        if (!/^HTTP 422\b/.test(error.message)) throw error;
        // Backend returns EVALUATION_REQUIRED until the actual workspace runs its separate evaluation; no synthetic fallback.
        setCheck("cure", "warn", `endpoint reachable; current evaluation required (${error.message}); no M-495/server-cure claim; actual workspace must evaluate`);
      }

      const proposals = await fetchJson(`${apiUrl}${loanPath}/proposals`, { token });
      if (!proposals || !Array.isArray(proposals.items)) throw new Error("Proposals response has no items array.");
      if (proposals.items.some((p) => p.release_allowed === true || p.funding_available === true)) throw new Error("Proposal permits release/funding.");
      const pending = proposals.items.filter((p) => p.status === "PENDING_REVIEW").length;
      setCheck("proposals", "pass", `real proposals; PENDING_REVIEW=${pending}; no local APPROVE/REJECT; release_allowed=false`);

      const audit = await fetchJson(`${apiUrl}${loanPath}/audit/verify`, { token });
      if (audit.valid === false) throw new Error("Server audit chain is invalid.");
      setCheck("audit", "pass", `real audit verification; valid=${audit.valid === true ? "true" : "see server"}; tamper evidence is not legal authorization`);

      setWorkspace("ready", `Connected to actual server-backed synthetic workspace at ${workspaceUrl}. Separate synthetic session; no token in URL; no production/funding.`);
      setFailure(document.querySelector(`[data-check][data-state="warn"]`) ? "Connected; independent worker/cure warnings remain; no production/funding." : "");
    } catch (error) {
      blockWorkspace(error.message || "Local API check failed.");
    }
  }

  function preventDisabledNavigation(event) {
    const target = event.currentTarget;
    if (target.getAttribute("aria-disabled") === "true") event.preventDefault();
  }

  function init() {
    $("recheck").addEventListener("click", runChecks);
    $("workspaceLink").addEventListener("click", preventDisabledNavigation);
    $("openWorkspace").addEventListener("click", preventDisabledNavigation);
    runChecks();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
