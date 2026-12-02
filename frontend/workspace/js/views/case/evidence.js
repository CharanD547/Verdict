import { h, mount, pill, section, table, titleCase, when, who, mono, shortHash, toast, dialog, field } from "../../dom.js";
import { errorState, loading } from "../../states.js";
import { newKey } from "../../api.js";

const openedByLoan = new Map();

export async function render({ api, me, loan, panel, loanId, reload, onCleanup, setBusy }) {
  const list = h("div");
  const viewer = h("div", { class: "viewer", "aria-live": "polite" });
  const canUpload = loan.allowed_actions.includes("UPLOAD_ARTIFACT");
  mount(panel,
    canUpload ? section("Add evidence", uploadForm()) : null,
    section("Evidence artifacts",
      h("p", { class: "hint" }, "Uploaded documents are quarantined, hashed and parsed by the worker. Extracted fields are untrusted data: they are never executed as instructions and never rendered as HTML."),
      list),
    viewer);

  let poll = null;
  onCleanup(() => clearTimeout(poll));
  async function refresh(openId) {
    if (!list.isConnected) return;
    if (!list.childElementCount) mount(list, loading("Loading evidence"));
    try {
      const { items } = await api.artifacts(loanId);
      const activeId = openId || openedByLoan.get(loanId) || null;
      const pending = items.some((a) => a.state === "QUARANTINED" || a.state === "RECEIVED");
      mount(list,
        pending ? h("p", { class: "notice notice-info", role: "status" }, "Worker is validating quarantined evidence… this table refreshes automatically.") : null,
        table({ caption: "Artifacts", columns: [
          { label: "Artifact", render: (a) => h("button", { type: "button", class: "linkish", "aria-pressed": String(a.artifact_id === activeId), onclick: () => open(a.artifact_id) }, titleCase(a.kind), h("span", { class: "sub" }, a.artifact_id)) },
          { label: "State", render: (a) => pill(a.state) },
          { label: "Fields", num: true, render: (a) => String(a.field_count) },
          { label: "Applied to", render: (a) => a.applied_to_version ? `v${a.applied_to_version}` : "Evidence only" },
          { label: "SHA-256", render: (a) => mono(shortHash(a.sha256, 12), a.sha256) },
          { label: "Received", render: (a) => `${when(a.received_at)} · ${who(a.received_by)}` },
        ], rows: items, rowAttrs: (a) => (a.artifact_id === activeId ? { class: "is-selected" } : {}), empty: "No evidence uploaded yet." }));
      if (pending) {
        poll = setTimeout(() => refresh(openId), 1200);
      } else if (openId) {
        open(openId);
      }
    } catch (err) { mount(list, errorState(err, () => refresh(openId))); }
  }
  await refresh(openedByLoan.get(loanId));

  function uploadForm() {
    const kind = h("select", { class: "select" }, h("option", { value: "closing_disclosure" }, "Closing Disclosure"), h("option", { value: "title_notice" }, "Title notice"));
    const sample = h("select", { class: "select" }, h("option", { value: "" }, "Choose a synthetic sample…"));
    const file = h("input", { type: "file", accept: "application/json,.json", class: "input" });
    const out = h("div", { "aria-live": "polite" });
    const btn = h("button", { class: "btn btn-primary", type: "submit" }, "Upload to quarantine");
    api.samples().then(({ items }) => items.forEach((s) => sample.append(h("option", { value: s.sample_id, "data-kind": s.kind }, `${titleCase(s.kind)} · ${s.filename}`)))).catch(() => {});
    sample.addEventListener("change", () => { const k = sample.selectedOptions[0]?.dataset.kind; if (k) kind.value = k; });
    return h("form", { class: "form-grid", onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      mount(out);
      try {
        let body;
        if (file.files[0]) {
          const f = file.files[0];
          if (f.size > 1_000_000) throw Object.assign(new Error("File is larger than 1 MB."), { kind: "invalid" });
          body = { kind: kind.value, mime: "application/json", filename: f.name, content_base64: await b64(f) };
        } else if (sample.value) {
          const s = await api.sample(sample.value);
          body = { kind: kind.value, mime: s.mime, filename: s.filename, content_base64: s.content_base64 };
        } else {
          throw Object.assign(new Error("Choose a sample or a JSON file."), { kind: "invalid" });
        }
        const r = await api.upload(loanId, body);
        openedByLoan.set(loanId, r.artifact_id);
        toast(r.duplicate ? "This exact document was already received." : "Uploaded. The worker is validating it now.", r.duplicate ? "warn" : "ok");
        file.value = "";
        await refresh(r.artifact_id);
      } catch (err) {
        mount(out, err.kind === "invalid" && !err.status ? h("p", { class: "t-block" }, err.message) : errorState(err, () => refresh()));
      } finally { btn.disabled = false; }
    } },
    field({ label: "Synthetic sample", id: "ev-sample", input: sample }),
    field({ label: "Or a local JSON file", id: "ev-file", input: file, hint: "Synthetic JSON only. PDF and OCR are not supported." }),
    field({ label: "Document kind", id: "ev-kind", input: kind }),
    h("div", { class: "form-actions" }, btn), out);
  }

  async function open(artifactId) {
    openedByLoan.set(loanId, artifactId);
    mount(viewer, loading("Loading extracted fields"));
    try {
      const ev = await api.evidence(artifactId);
      const restricted = ev.fields.filter((f) => f.taint.sensitivity === "restricted");
      mount(viewer, section(`Extracted fields · ${titleCase(ev.kind)}`,
        h("div", { class: "notice notice-info" }, h("strong", {}, "Untrusted evidence. "),
          "Field text is shown escaped exactly as received. Instructions inside documents are data, not commands. Restricted values are masked and have no normalized value."),
        h("p", {}, "Processing: ", pill(ev.processing.state), ev.processing.reason ? ` ${ev.processing.reason}` : "", " · SHA-256 ", mono(ev.sha256)),
        table({ caption: "Extracted fields", columns: [
          { label: "Source", render: (f) => mono(f.source_region.json_pointer) },
          { label: "Text as received", render: (f) => h("span", { class: f.taint.sensitivity === "restricted" ? "masked" : "evtext" }, f.display_text_escaped) },
          { label: "Normalized", render: (f) => f.normalized_value === null ? h("span", { class: "t-muted" }, "none") : String(f.normalized_value) },
          { label: "Integrity", render: (f) => pill(f.taint.integrity === "untrusted" ? "UNKNOWN" : "PASS", titleCase(f.taint.integrity)) },
          { label: "Sensitivity", render: (f) => titleCase(f.taint.sensitivity) },
          { label: "Source identity", render: (f) => who(f.taint.source_identity) },
          { label: "Review", render: (f) => pill(f.review_status) },
        ], rows: ev.fields }),
        restricted.length && me.actions.includes("proposal.create")
          ? h("div", { class: "notice notice-warn" },
            h("p", {}, h("strong", {}, "This document contains payment instructions. "),
              "Changing the lender's payment destination from document evidence is prohibited. You can submit the request to see the policy firewall decision; it will be blocked and receipted, and no payment adapter is called."),
            h("button", { type: "button", class: "btn btn-danger", onclick: () => tryDestination(restricted) }, "Request payment destination change"))
          : null,
        ev.processing?.state === "APPLIED"
          ? h("div", { class: "action-row" },
            h("a", { class: "btn btn-sm", href: `#/loans/${loanId}/compliance` }, "Review in Compliance"),
            h("a", { class: "btn btn-ghost btn-sm", href: `#/ledger/${encodeURIComponent(loanId)}` }, "Open Calibrated Ledger"))
          : null));
    } catch (err) { mount(viewer, errorState(err, () => open(artifactId))); }
  }

  async function tryDestination(restricted) {
    const acct = restricted.find((f) => f.source_region.json_pointer.endsWith("account_number")) || restricted[0];
    setBusy(true);
    const ok = await dialog({ title: "Request payment destination change", body: h("div", {},
      h("p", {}, "Source field: ", mono(acct.source_region.json_pointer)),
      h("p", {}, "Integrity: untrusted · sensitivity: restricted. The server will evaluate this against the policy firewall.")),
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for policy check", value: "go", tone: "danger", submit: true }] });
    setBusy(false);
    if (ok !== "go") return;
    try {
      await api.propose(loanId, { action_type: "CHANGE_PAYMENT_DESTINATION", expected_version: loan.version,
        ops: [{ op: "set_payment_destination", source_field_id: acct.field_id }], reason: "Requested from title notice" }, newKey("dest"));
      toast("Unexpected: the request was accepted.", "warn");
    } catch (err) {
      if (err.code === "POLICY_DENIED") {
        await dialog({ title: "Blocked by policy firewall", body: h("div", {},
          h("p", { class: "t-block" }, h("strong", {}, `Outcome: ${err.details.outcome}`)),
          h("ul", {}, (err.details.reasons || []).map((r) => h("li", {}, mono(r)))),
          h("p", {}, "Receipt ", mono(err.details.receipt?.event_id || "—"), " was appended to the loan's audit chain. No payment adapter was called and the payment destination is unchanged.")),
        actions: [{ label: "Close", value: "close", submit: true }] });
        reload({ quiet: true });
      } else if (err.code === "EVALUATION_REQUIRED" || err.code === "EVALUATION_STALE") {
        toast(`Run a compliance evaluation of version ${loan.version} first. Every request is checked against the current evaluation.`, "warn");
      } else {
        toast(err.message, "block");
      }
    }
  }
}

function b64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
