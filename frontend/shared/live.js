"use strict";

// Shared binding between the frontend studies and the control-plane API (same origin, /v1).
// The server is authoritative: figures, states and every action button come from API responses.
// Pages served without the API (plain static hosting) keep their authored figures untouched.
//
// Mounts automatically on:
//   • Closing Engine pages (v3, v3-hd, v3-performance): `.case .live` panel + hero/case figures
//   • Study pages (intaglio.html, raking-light.html): hero numbers, landing card, workspace, review panel
//   • Index page: connection status for the API

(() => {
  const LOAN = new URLSearchParams(location.search).get("loan") || "loan-demo-001";
  const ID = { closer: "closer-ana", approver: "approver-ben", auditor: "auditor-dee" }; // local demo identities only
  const money = minor => "$" + (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const words = s => s.replaceAll("_", " ").toLowerCase();

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => (k in node ? (node[k] = v) : node.setAttribute(k, v)));
    children.flat().forEach(c => c !== "" && c != null && node.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return node;
  }

  async function api(path, who, options = {}) {
    const response = await fetch("/v1" + path, {
      ...options,
      headers: { "Authorization": "Bearer demo:" + ID[who], "Content-Type": "application/json", ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(body.message || response.statusText);
      Object.assign(err, { code: body.code, correlation: body.correlation_id, status: response.status });
      throw err;
    }
    return body;
  }

  // ------------------------------------------------------------------ shared state + actions

  async function loadState() {
    const loan = await api(`/loans/${LOAN}`, "closer");
    const evaluation = loan.latest_evaluation_id ? await api(`/evaluations/${loan.latest_evaluation_id}`, "closer") : null;
    const audit = await api(`/loans/${LOAN}/audit/verify`, "auditor");
    const proposals = (await api(`/loans/${LOAN}/proposals`, "approver")).items;
    const approverView = await api(`/loans/${LOAN}`, "approver");
    const findings = evaluation ? Object.fromEntries(evaluation.findings.map(f => [f.rule_id, f])) : {};
    return {
      loan, evaluation, audit, findings,
      pending: proposals.filter(p => p.status === "PENDING_REVIEW"),
      canDecide: approverView.allowed_actions.includes("DECIDE_PROPOSAL"),
      figures: {
        zero: findings.TRID_ZERO?.amount_minor ?? 0,
        ten: findings.TRID_TEN?.amount_minor ?? 0,
        cure: evaluation?.amounts.trid_cure_minor ?? 0,
        fc: evaluation?.amounts.finance_charge_understatement_minor ?? 0,
        credited: loan.snapshot.cure_credit_minor || 0,
      },
    };
  }

  async function runEvaluation(state) {
    await api(`/loans/${LOAN}/evaluations`, "closer", { method: "POST", body: JSON.stringify({ expected_version: state.loan.version }) });
    return `Evaluation completed on version ${state.loan.version}.`;
  }

  async function proposeCorrection(state) {
    const c = state.evaluation.computed;
    const p = await api(`/loans/${LOAN}/proposals`, "closer", { method: "POST", body: JSON.stringify({
      action_type: "CORRECTION", expected_version: state.loan.version, evaluation_id: state.evaluation.evaluation_id,
      reason: "Cure tolerance excess and correct disclosed terms",
      ops: [
        { op: "set_cure_credit", amount_minor: c.required_cure_minor },
        { op: "set_disclosed_terms", apr_pct: c.apr_pct, finance_charge_minor: c.finance_charge_minor, amount_financed_minor: c.amount_financed_minor },
      ] }) });
    return `Proposal ${p.proposal_id} pending review · intent ${p.intent_hash.slice(0, 12)}… · committed values unchanged.`;
  }

  async function proposeReady(state) {
    await api(`/loans/${LOAN}/proposals`, "closer", { method: "POST", body: JSON.stringify({
      action_type: "READY_FOR_EXTERNAL_REVIEW", expected_version: state.loan.version, ops: [] }) });
    return "Readiness proposal pending a second person's approval.";
  }

  async function waitForEvaluation(version) {
    for (let i = 0; i < 40; i++) {
      const loan = await api(`/loans/${LOAN}`, "closer");
      if (loan.version === version && loan.readiness !== "COLLECTING") return;
      await new Promise(r => setTimeout(r, 250));
    }
  }

  async function decide(p, decision) {
    const res = await api(`/proposals/${p.proposal_id}/decisions`, "approver", {
      method: "POST", headers: { "Idempotency-Key": `ui-${p.proposal_id}-${decision}` },
      body: JSON.stringify({ decision, expected_version: p.expected_version, intent_hash: p.intent_hash,
        reason_code: decision === "APPROVE" ? (p.action_type === "CORRECTION" ? "VERIFIED_CORRECTION" : "READY_CONFIRMED") : "EVIDENCE_INSUFFICIENT" }) });
    if (res.commit && res.commit.to_version !== res.commit.from_version) await waitForEvaluation(res.loan_version);
    return `${res.disposition} recorded · audit seq ${res.audit_receipt.seq} · ${res.audit_receipt.event_hash.slice(0, 12)}…` +
      (res.commit ? ` · local commit v${res.commit.from_version}→v${res.commit.to_version}, re-evaluated` : "");
  }

  function errorText(err) {
    return `${err.code || "ERROR"}: ${err.message}${err.correlation ? " (correlation " + err.correlation + ")" : ""}`;
  }

  function liveChip(state) {
    return `Live API · ${state.loan.loan_id} · v${state.loan.version} · ${words(state.loan.readiness)}`;
  }

  // Available actions, shared by both page types. Each returns {label, kind, run}.
  function actionsFor(state) {
    const { loan, evaluation, pending } = state;
    const out = [];
    if (!evaluation && loan.allowed_actions.includes("RUN_EVALUATION")) out.push({ label: "Run evaluation", run: () => runEvaluation(state) });
    if (evaluation && loan.allowed_actions.includes("PROPOSE_CORRECTION") && !pending.length)
      out.push({ label: `Propose correction · cure ${money(evaluation.computed.required_cure_minor)}`, run: () => proposeCorrection(state) });
    if (loan.allowed_actions.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW") && !pending.length)
      out.push({ label: "Propose: ready for external review", run: () => proposeReady(state) });
    return out;
  }

  function makeRunner(render, statusNode, root) {
    let busy = false;
    return async action => {
      if (busy) return;
      busy = true;
      root.querySelectorAll("button[data-live-action]").forEach(b => (b.disabled = true));
      try {
        statusNode.textContent = await action();
        statusNode.classList.remove("error");
      } catch (err) {
        statusNode.textContent = errorText(err);
        statusNode.classList.add("error");
      } finally {
        busy = false;
        await render();
      }
    };
  }

  // ------------------------------------------------------------------ Closing Engine pages (v3 family)

  function mountEngine() {
    const panel = document.querySelector(".case .live");
    const $ = key => document.querySelector(`[data-live="${key}"]`);
    const run = makeRunner(render, $("status"), panel);
    const btn = (label, fn, kind = "") => el("button", { type: "button", className: "live-button " + kind, onclick: () => run(fn) , "data-live-action": "" }, label);

    async function render() {
      const s = await loadState();
      const { loan, evaluation, audit, figures } = s;
      if (evaluation) {
        const [dollars, cents] = money(figures.cure).split(".");
        $("cure").replaceChildren(document.createTextNode(dollars), el("span", {}, "." + cents));
        $("zero").textContent = money(figures.zero);
        $("ten").textContent = money(figures.ten);
        $("cure-total").textContent = money(figures.cure);
        $("fc").textContent = money(figures.fc);
        $("findings").replaceChildren(...evaluation.findings.map(f =>
          el("li", { className: `finding ${f.status.toLowerCase()}${f.blocking ? " blocking" : ""}` },
            el("span", { className: "rule" }, f.rule_id.replaceAll("_", " ")),
            el("span", { className: "badge" }, f.status + (f.blocking ? " · blocking" : f.status === "FAIL" ? " · non-blocking" : "")),
            el("span", { className: "amount" }, f.amount_minor ? money(f.amount_minor) : ""),
            el("small", {}, f.summary))));
      } else {
        for (const key of ["cure", "zero", "ten", "cure-total", "fc"]) $(key).textContent = "—";
        const reasons = loan.blocking_reasons.map(reason => reason.message);
        $("findings").replaceChildren(...(reasons.length ? reasons : ["Current evidence has not been evaluated."])
          .map(reason => el("li", { className: "finding blocking" }, reason)));
      }
      $("boundary").textContent = `Release held · ${words(loan.readiness)}` +
        (figures.credited ? ` · cure credit ${money(figures.credited)} committed` : " · human authorization required");
      $("meta").textContent = [loan.loan_id, `version ${loan.version}`, loan.readiness, evaluation ? `rule pack ${evaluation.rule_pack_id}` : "not evaluated",
        evaluation?.apr ? `APR ${evaluation.apr.original_pct}% disclosed / ${evaluation.apr.computed_pct}% computed` : ""].filter(Boolean).join(" · ");
      $("versions").replaceChildren(...loan.versions.map(v => el("li", {}, `v${v.version} · ${v.cause} · ${v.snapshot_hash.slice(0, 10)}…`)));
      $("audit").textContent = audit.valid ? `VALID · ${audit.checked} events · head ${audit.head_hash.slice(0, 16)}…` : `INVALID · ${audit.reason} at seq ${audit.first_bad_seq}`;
      $("audit").classList.toggle("error", !audit.valid);

      const nodes = actionsFor(s).map(a => btn(a.label, a.run));
      for (const p of s.pending) {
        const changes = (p.preview.changes || []).map(ch => el("li", {}, `${ch.path}: ${ch.before} → ${ch.after}`));
        nodes.push(el("div", { className: "proposal" },
          el("p", {}, el("strong", {}, p.action_type.replaceAll("_", " ")), ` · pending review · binds v${p.expected_version} · intent ${p.intent_hash.slice(0, 12)}…`),
          changes.length ? el("ul", {}, changes) : "",
          s.canDecide ? el("div", { className: "row" }, btn("Approve as approver-ben", () => decide(p, "APPROVE"), "approve"), btn("Reject", () => decide(p, "REJECT"), "reject")) : ""));
      }
      if (!nodes.length) nodes.push(el("p", { className: "muted" }, loan.readiness === "READY_FOR_EXTERNAL_REVIEW"
        ? "Ready for external review. Release remains outside this system." : "No server-permitted actions right now."));
      $("actions").replaceChildren(...nodes);

      // Visible on the landing view: connection chip under the hero hold figure.
      let chip = document.querySelector(".hold .live-chip");
      if (!chip) {
        chip = el("a", { className: "live-chip", href: "#live-heading" });
        document.querySelector(".hold")?.append(chip);
      }
      chip.textContent = liveChip(s);
    }

    return render().then(() => { panel.hidden = false; });
  }

  // ------------------------------------------------------------------ Study pages (Intaglio, Raking Light)

  async function mountStudy() {
    await loadState(); // probe first: on static hosting the authored study stays untouched
    const row = label => [...document.querySelectorAll(".data-row")].find(r => r.querySelector("span")?.textContent.startsWith(label))?.querySelector("strong");
    const review = document.querySelector(".panel.review");
    const status = review.querySelector(".review-state");
    const actions = el("div", { className: "live-study-actions" });
    review.querySelector("#review").replaceWith(actions);
    review.querySelector("small").textContent = "Live: actions run against the local control-plane API as closer-ana / approver-ben. No release occurs.";
    const run = makeRunner(render, status, review);
    const btn = (label, fn) => el("button", { type: "button", onclick: () => run(fn), "data-live-action": "" }, label);

    async function render() {
      const s = await loadState();
      const { loan, audit, figures } = s;
      const currentAmount = value => s.evaluation ? money(value) : "—";
      const nums = document.querySelectorAll(".hero-numbers strong");
      if (nums.length === 2) { nums[0].textContent = currentAmount(figures.zero).replace(".00", ""); nums[1].textContent = currentAmount(figures.cure).replace(".00", ""); }
      document.querySelector(".card-amount").textContent = currentAmount(figures.cure);
      const card = document.querySelector(".landing-card span");
      if (card) card.textContent = `FILE M-495 / ${loan.readiness.replaceAll("_", " ")}`;
      const lines = document.querySelector(".landing-card .mini-rule + p");
      if (lines && s.evaluation) lines.replaceChildren(`BOX A / +${money(figures.zero)}`, el("br"), `10% BUCKET / +${money(figures.ten)}`, el("br"), `FINANCE CHARGE / −${money(figures.fc)}`);
      if (lines && !s.evaluation) lines.textContent = loan.blocking_reasons[0]?.message || "Current evidence has not been evaluated.";
      const set = (label, text) => { const n = row(label); if (n) n.textContent = text; };
      set("Zero-tolerance breach", s.evaluation ? "+" + money(figures.zero) : "—");
      set("10% bucket excess", s.evaluation ? "+" + money(figures.ten) : "—");
      set("Total lender cure", currentAmount(figures.cure));
      set("Finance charge understatement", currentAmount(figures.fc));
      set("Evidence state", audit.valid ? `Audit chain valid · ${audit.checked} events` : `Audit chain INVALID (${audit.reason})`);
      set("Release state", `HELD · ${words(loan.readiness)}` + (figures.credited ? ` · ${money(figures.credited)} cure credited` : ""));
      const badge = document.querySelector(".hold-badge");
      if (badge) badge.textContent = "● " + liveChip(s).toUpperCase();

      const nodes = actionsFor(s).map(a => btn(a.label, a.run));
      for (const p of s.pending) {
        nodes.push(el("p", { className: "live-study-pending" }, `${p.action_type.replaceAll("_", " ")} pending · binds v${p.expected_version} · intent ${p.intent_hash.slice(0, 12)}…`));
        if (s.canDecide) nodes.push(btn("Approve as approver-ben", () => decide(p, "APPROVE")), btn("Reject", () => decide(p, "REJECT")));
      }
      if (!nodes.length) nodes.push(el("p", {}, loan.readiness === "READY_FOR_EXTERNAL_REVIEW" ? "Ready for external review." : "No server-permitted actions right now."));
      actions.replaceChildren(...nodes);
      if (!status.dataset.touched) status.textContent = `Connected · ${loan.loan_id} v${loan.version} · ${words(loan.readiness)}`;
      status.dataset.touched = "1";
    }
    return render();
  }

  // ------------------------------------------------------------------ Index page

  async function mountIndex() {
    const s = await loadState();
    const note = el("p", { className: "live-index-status" },
      el("span", { className: "dot" }), `Control-plane API connected · ${s.loan.loan_id} v${s.loan.version} · ${words(s.loan.readiness)} · audit chain ${s.audit.valid ? "valid" : "INVALID"}`);
    document.querySelector(".study-links")?.before(note);
  }

  const mount = document.querySelector(".case .live") ? mountEngine
    : document.body.dataset.study ? mountStudy
    : document.querySelector(".selector") ? mountIndex : null;
  if (!mount) return;
  mount().then(() => { document.documentElement.dataset.live = "true"; })
    .catch(err => {
      // Static hosting or API down: keep the authored figures, but say so visibly instead of failing silently.
      document.documentElement.dataset.live = "false";
      const reason = err && err.code ? `${err.code} (${err.status})` : "not reachable";
      const text = `Backend ${reason} · showing authored figures`;
      console.warn("[control-plane]", text, err);
      const host = document.querySelector(".hold") || document.querySelector(".workspace-head") || document.querySelector(".study-links");
      if (!host) return;
      const chip = el("span", { className: "live-chip offline" }, text);
      if (host.classList.contains("study-links")) host.before(chip); else host.append(chip);
    });
})();
