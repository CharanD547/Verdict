/* V06 · screens.js — the record screens (05–13), built on the shell in app.js.
   Every screen renders loading → data → states from the fixture adapter. */

export function createRecordScreens(deps) {
  const {
    adapter, state, view, can, h, money, badge, dateTime, dateOnly,
    sheet, toast, announce, confirmDialog, pageHead, stat,
    readinessBadge, releaseBadge, emptyState, restriction, refresh,
  } = deps;

  const escrowMonthly = (loan) => loan.terms?.escrow_monthly || 0;

  const moneyRow = (label, value, extra = {}) =>
    h("div", { class: "row", ...extra }, h("span", {}, label), h("b", {}, money(value)));

  const rateRow = (label, rate) =>
    h("div", { class: "row" }, h("span", {}, label), h("b", {}, `${Number(rate).toFixed(3)}%`));

  async function copyText(text, label = "Copied") {
    try {
      await navigator.clipboard.writeText(text);
      toast(label, text, "ok");
    } catch {
      toast("Copy is unavailable here", "Select the text and copy it manually.", "bad");
    }
  }

  /* ————————————————————————————— Loan Estimate editor ————————————— */

  function openLeEditor(loan, onDone) {
    const escrow = h("input", { type: "number", step: "0.01", min: "0", value: String(escrowMonthly(loan) || 0) });
    const tax = h("input", { type: "number", step: "0.01", min: "0", value: "3625" });
    const note = h("input", { type: "text", value: "Loan Estimate entered by the closer", maxlength: "120" });
    const body = h("div", { class: "grid" },
      h("p", {}, "The Loan Estimate is stored as this loan's baseline. A Closing Disclosure cannot be uploaded until it exists."),
      h("div", { class: "field" }, h("label", {}, "Monthly escrow (USD)"), escrow),
      h("div", { class: "field" }, h("label", {}, "Annual county tax (USD)"), tax),
      h("div", { class: "field" }, h("label", {}, "Internal note"), note),
      h("div", { class: "note", "data-tone": "info" }, h("i", {}, "i"),
        h("div", {}, h("strong", {}, "PATCH /v1/loans/{id}"), "Sends ", h("span", { class: "mono" }, `expected_version: ${loan.version}`), ". If another edit lands first the contract returns 409 and this form keeps your values.")));

    const dialog = sheet({
      title: "Enter Loan Estimate",
      body,
      actions: [
        { label: "Cancel" },
        {
          label: "Store estimate",
          primary: true,
          onClick: async (node) => {
            try {
              const documents = {
                ...loan.documents,
                le: { received_at: new Date().toISOString(), label: "LE v1", status: "parsed", artefact: `art_le_${loan.id.slice(-4)}_1` },
              };
              await adapter.patchLoan(loan.id, {
                documents,
                terms: { ...loan.terms, escrow_monthly: Number(escrow.value) },
              }, loan.version);
              toast("Loan Estimate stored", "The baseline is available for reconciliation.", "ok");
              node.close();
              if (onDone) onDone();
              else await refresh();
              return false;
            } catch (error) {
              toast("The estimate was not stored", `${error.message} ${error.detail || ""}`, "bad", 8000);
              return false;
            }
          },
        },
      ],
    });
    dialog.dataset.returnFocus = "le-trigger";
  }

  /* ————————————————————————————— 05 record ————————————— */

  async function screenRecord(loan) {
    const findings = loan.evaluation?.findings || [];
    const cure = loan.evaluation?.cure_held || 0;
    const latestProposal = loan.proposals[0];
    const openTask = loan.tasks.find((task) => task.state !== "SUBMITTED");

    view.append(pageHead(
      loan.external_ref,
      loan.borrower,
      `${loan.property} · ${loan.terms.product} · ${money(loan.amount, { cents: false })}`,
      [
        h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/upload" id="le-trigger"` }, "Documents"),
        h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/proposal` }, "Correction"),
        h("a", { class: "btn btn--sm btn--primary", href: `#/loans/${loan.id}/approval` }, "Authorization"),
      ],
    ));

    view.append(h("div", { class: "actions", style: "margin:-8px 0 16px;gap:8px" },
      readinessBadge(loan), releaseBadge(),
      badge(`version ${loan.version}`, "neutral"),
      badge(loan.status.replaceAll("_", " "), "info"),
      h("span", { class: "mono", style: "font-size:11px;color:var(--text-faint);margin-left:auto" }, `updated ${dateTime(loan.updated_at)}`)));

    view.append(h("div", { class: "grid grid-4" },
      stat("Loan amount", money(loan.amount, { cents: false }), null, loan.terms.product),
      stat("Findings", String(findings.length), findings.length ? "bad" : "ok", findings.length ? "deterministic evaluation" : "no discrepancies"),
      stat("Cure held", money(cure), cure ? "bad" : "ok", "held, never released"),
      stat("Readiness", readinessBadge(loan)?.textContent || loan.readiness, null, "internal only")));

    /* versions */
    const versions = h("div", { class: "versions", role: "list", "aria-label": "Version history" });
    for (const version of loan.versions) {
      versions.append(h("div", { class: "version", role: "listitem", "data-current": version.state === "current" ? "true" : null },
        h("b", {}, `v${version.version}`),
        h("span", {}, version.label),
        h("div", { class: "mono", style: "font-size:10px;color:var(--text-faint)" }, dateTime(version.at)),
        h("div", { style: "margin-top:6px" }, badge(version.state, version.state === "current" ? "warn" : version.state === "HELD" ? "bad" : "neutral"))));
    }

    const documents = loan.documents;
    const docGrid = h("div", { class: "grid grid-2" });
    if (documents.le) {
      docGrid.append(h("article", { class: "docpane" },
        h("header", {}, h("span", {}, "Loan Estimate"), h("span", {}, documents.le.label)),
        h("h4", {}, "Escrow and terms"),
        rateRow("Note rate", loan.terms.rate),
        h("div", { class: "row" }, h("span", {}, "Term"), h("b", {}, `${loan.terms.term_months} months`)),
        h("div", { class: "row" }, h("span", {}, "Monthly escrow"), h("b", {}, money(escrowMonthly(loan)))),
        h("div", { class: "row" }, h("span", {}, "Received"), h("b", {}, dateOnly(documents.le.received_at))),
        h("p", { class: "docpane__watermark" }, "Baseline for the good-faith comparison")));
    } else {
      docGrid.append(h("div", { class: "card" },
        h("h2", {}, "No Loan Estimate"),
        h("p", { style: "font-size:13px;color:var(--text-dim)" }, "This draft has no baseline. Reconciliation cannot start, and a Closing Disclosure will be rejected."),
        h("button", { class: "btn btn--sm btn--primary", type: "button", onclick: () => openLeEditor(loan) }, "Enter Loan Estimate")));
    }
    if (documents.cd) {
      const rows = findings.slice(0, 2);
      docGrid.append(h("article", { class: "docpane" },
        h("header", {}, h("span", {}, "Closing Disclosure"), h("span", {}, documents.cd.label)),
        h("h4", {}, "Disclosed figures"),
        h("div", { class: "row" }, h("span", {}, "Status"), h("b", {}, documents.cd.status)),
        h("div", { class: "row" }, h("span", {}, "Received"), h("b", {}, dateOnly(documents.cd.received_at))),
        ...(rows.length
          ? rows.map((finding) => h("div", { class: "row", "data-hit": "true" },
              h("span", {}, finding.code),
              h("b", {}, money(finding.cd_amount))))
          : [h("div", { class: "row" }, h("span", {}, "Discrepancies"), h("b", {}, "none"))]),
        h("p", { class: "docpane__watermark" }, "Parsed artifact · evidence viewer" )));
    } else {
      docGrid.append(h("div", { class: "card" },
        h("h2", {}, "No Closing Disclosure"),
        h("p", { style: "font-size:13px;color:var(--text-dim)" }, documents.le ? "The baseline exists; the disclosure can be uploaded now." : "Both documents are missing. Start with the Loan Estimate."),
        h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/upload` }, "Open document intake")));
    }

    const findingList = h("div", { class: "grid" });
    if (findings.length) {
      for (const finding of findings) {
        findingList.append(h("article", { class: "finding" },
          h("div", { class: "actions", style: "justify-content:space-between" },
            h("p", { class: "eyebrow" }, finding.code),
            badge(finding.severity, finding.severity === "high" ? "bad" : "warn")),
          h("h3", { style: "margin-top:6px" }, finding.title),
          h("p", { class: "finding__amount" }, money(finding.delta)),
          h("p", {}, finding.rule)));
      }
    } else if (loan.evaluation) {
      findingList.append(h("div", { class: "note", "data-tone": "ok" }, h("i", {}, "✓"),
        h("div", {}, h("strong", {}, "No discrepancies"), "The disclosed figures reconcile inside tolerance. Readiness is an internal state; release stays false.")));
    } else {
      findingList.append(h("div", { class: "note", "data-tone": "info" }, h("i", {}, "i"),
        h("div", {}, h("strong", {}, "Nothing has been evaluated"), "A Closing Disclosure must be parsed before findings exist.")));
    }

    const timeline = h("ol", { class: "timeline" });
    for (const event of loan.audit.slice(-4).reverse()) {
      timeline.append(h("li", {},
        h("span"), h("span", { class: "pip" }, "·"),
        h("span", {}, h("b", {}, event.action.replaceAll(".", " · ")), h("small", {}, event.actor)),
        h("time", {}, dateTime(event.at))));
    }

    view.append(h("div", { class: "split", style: "margin-top:16px" },
      h("div", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "Documents"), h("div", { style: "margin-top:14px" }, docGrid)),
        h("section", { class: "card" },
          h("div", { class: "actions", style: "justify-content:space-between;margin-bottom:10px" },
            h("h2", {}, "Findings"),
            h("a", { class: "mono", style: "font-size:11px", href: `#/loans/${loan.id}/findings` }, "Open reconciliation →")),
          findingList),
        h("section", { class: "card" },
          h("h2", {}, "Version history"),
          h("p", { style: "font-size:12.5px;color:var(--text-dim);margin:6px 0 14px" }, "A proposal binds to one version. When the loan moves, the proposal is stale, not merged."),
          versions)),
      h("aside", { class: "grid" },
        h("section", { class: "card" },
          h("h2", {}, "Authorization"),
          latestProposal
            ? h("div", { style: "margin-top:12px;display:grid;gap:8px" },
                h("div", { class: "actions", style: "justify-content:space-between" },
                  h("span", { class: "mono", style: "font-size:12px" }, latestProposal.id),
                  badge(latestProposal.state.replaceAll("_", " "), latestProposal.state === "APPROVED" ? "ok" : "warn")),
                h("p", { style: "font-size:12.5px;color:var(--text-dim)" }, latestProposal.state === "AWAITING_APPROVAL"
                  ? `Awaiting a decision from a principal other than ${latestProposal.created_by}.`
                  : `Decided by ${latestProposal.decided_by || "—"}.`),
                h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/approval` }, "Open authorization"))
            : h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:10px" }, "No proposal exists. Draft a correction to move readiness."),
          h("div", { class: "note", "data-tone": "bad", style: "margin-top:14px" }, h("i", {}, "!"),
            h("div", {}, h("strong", {}, "release_allowed: false"), "Readiness is never a release."))),
        h("section", { class: "card" },
          h("div", { class: "actions", style: "justify-content:space-between;margin-bottom:8px" },
            h("h2", {}, "Counterparty"),
            h("a", { class: "mono", style: "font-size:11px", href: `#/loans/${loan.id}/tasks` }, "All requests →")),
          openTask || loan.tasks[0]
            ? h("div", {},
                h("p", { style: "font-size:13px;margin-bottom:6px" }, (openTask || loan.tasks[0]).title),
                h("div", { class: "actions" },
                  badge((openTask || loan.tasks[0]).state, (openTask || loan.tasks[0]).state === "SUBMITTED" ? "ok" : "warn"),
                  h("span", { class: "mono", style: "font-size:11px;color:var(--text-faint)" }, (openTask || loan.tasks[0]).assignee)))
            : h("p", { style: "font-size:13px;color:var(--text-dim)" }, "No counterparty requests on this record.")),
        h("section", { class: "card" },
          h("div", { class: "actions", style: "justify-content:space-between;margin-bottom:8px" },
            h("h2", {}, "Audit"),
            h("a", { class: "mono", style: "font-size:11px", href: `#/loans/${loan.id}/audit` }, "Verify →")),
          timeline))));
  }

  /* ————————————————————————————— 06 evidence ————————————— */

  async function screenEvidence(loan) {
    const docs = Object.entries(loan.documents || {});
    const findings = loan.evaluation?.findings || [];

    view.append(pageHead("Evidence", "Documents and extracted evidence",
      `${loan.external_ref} · every artefact is stored with a receipt and linked to the fields it changed.`));

    if (!docs.length) {
      view.append(emptyState("Missing evidence", "No document has been received",
        "Reconciliation needs a Loan Estimate before anything else. The contract rejects a Closing Disclosure until the estimate exists.",
        [h("button", { class: "btn btn--primary", type: "button", onclick: () => openLeEditor(loan) }, "Enter Loan Estimate"),
         h("a", { class: "btn", href: `#/loans/${loan.id}/upload` }, "Open intake")]));
      return;
    }

    const artefacts = h("div", { class: "grid" });
    for (const [kind, doc] of docs) {
      const processing = doc.status === "processing";
      artefacts.append(h("article", { class: "card" },
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("div", {},
            h("p", { class: "eyebrow" }, kind === "le" ? "Loan Estimate" : "Closing Disclosure"),
            h("h3", { style: "margin-top:4px" }, doc.label)),
          badge(doc.status, processing ? "warn" : "ok")),
        h("dl", { class: "kv", style: "margin-top:14px" },
          h("dt", {}, "Artefact"), h("dd", {}, h("span", { class: "mono" }, doc.artefact)),
          h("dt", {}, "Received"), h("dd", {}, dateTime(doc.received_at)),
          h("dt", {}, "Parsed fields"), h("dd", {}, processing ? "in progress" : kind === "cd" ? `${findings.length + 4} fields` : "12 fields")),
        processing
          ? h("div", { class: "note", "data-tone": "info", style: "margin-top:12px" }, h("i", {}, "i"),
              h("div", { style: "display:flex;gap:10px;align-items:center" },
                h("span", { class: "spinner", "aria-hidden": "true" }),
                h("div", {}, h("strong", {}, "Processing"), "The worker is parsing this artefact. Findings appear when the evaluation completes; this screen does not poll a live backend in the prototype.")))
          : h("div", { class: "actions", style: "margin-top:12px" },
              h("button", {
                class: "btn btn--sm", type: "button",
                onclick: (event) => {
                  const pane = document.getElementById("evidence-viewer");
                  pane.innerHTML = "";
                  pane.append(h("article", { class: "docpane" },
                    h("header", {}, h("span", {}, doc.label), h("span", {}, doc.artefact)),
                    h("h4", {}, kind === "le" ? "Baseline figures" : "Disclosed figures"),
                    ...(kind === "le"
                      ? [moneyRow("Monthly escrow", escrowMonthly(loan)), moneyRow("Loan amount", loan.amount), rateRow("Note rate", loan.terms.rate)]
                      : findings.length
                        ? findings.map((finding) => h("div", { class: "row", "data-hit": "true" }, h("span", {}, finding.code), h("b", {}, money(finding.cd_amount))))
                        : [h("div", { class: "row" }, h("span", {}, "Discrepancies"), h("b", {}, "none"))]),
                    h("p", { class: "docpane__watermark" }, "Synthetic evidence · field extraction shown for review"),
                  ));
                  announce(`Viewing ${doc.label}`);
                  event.currentTarget.closest(".card").querySelectorAll(".btn").forEach((btn) => btn.setAttribute("aria-pressed", "false"));
                  event.currentTarget.setAttribute("aria-pressed", "true");
                },
              }, "Inspect"),
              kind === "cd" && doc.status !== "processing"
                ? h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/findings` }, "Linked findings")
                : null)));
    }

    view.append(h("div", { class: "split" },
      h("div", { class: "grid" }, artefacts),
      h("aside", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "Viewer"), h("div", { id: "evidence-viewer", style: "margin-top:12px" },
          h("p", { style: "font-size:13px;color:var(--text-dim)" }, "Select Inspect on an artefact to read the extracted fields beside the findings they produced."))),
        h("section", { class: "card" }, h("h2", {}, "Processing failures"),
          h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:8px" }, "A rejection is explicit: unsupported formats return 415, and nothing is stored. Try the intake screen with a .txt file to see the failure state."),
          h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/upload` }, "Open intake")))));
  }

  /* ————————————————————————————— 07 findings ————————————— */

  async function screenFindings(loan) {
    const evaluation = loan.evaluation;
    view.append(pageHead("Reconciliation", "Findings against the disclosed figures",
      `${loan.external_ref} · deterministic evaluation · every amount is recomputed, not compared by a model.`));

    if (!evaluation) {
      view.append(emptyState("Missing evidence", "There is nothing to reconcile",
        "No parsed Closing Disclosure exists for this record. Findings are produced by the evaluator after intake.",
        [h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/upload` }, "Upload a disclosure"),
         h("button", { class: "btn", type: "button", onclick: () => openLeEditor(loan) }, "Enter Loan Estimate")]));
      return;
    }

    view.append(h("div", { class: "grid grid-3" },
      stat("Findings", String(evaluation.findings.length), evaluation.findings.length ? "bad" : "ok", evaluation.id),
      stat("Cure held", money(evaluation.cure_held), evaluation.cure_held ? "bad" : "ok", "held, not released"),
      stat("Tolerance", evaluation.tolerance, null, "applied to the aggregate")));

    if (!evaluation.findings.length) {
      view.append(h("div", { class: "note", "data-tone": "ok", style: "margin-top:16px" }, h("i", {}, "✓"),
        h("div", {}, h("strong", {}, "This record reconciles cleanly"),
          `Evaluated ${dateTime(evaluation.run_at)}. No good-faith excess and no bucket excess. Readiness may be confirmed by an approver; release_allowed remains false.`)));
      view.append(h("div", { class: "actions", style: "margin-top:16px" },
        h("a", { class: "btn", href: `#/loans/${loan.id}/audit` }, "Read the audit chain"),
        h("a", { class: "btn", href: `#/loans/${loan.id}/approval` }, "Open authorization")));
      return;
    }

    const list = h("div", { class: "grid" });
    for (const finding of evaluation.findings) {
      const detail = h("div", { hidden: true, id: `detail-${finding.code}` },
        h("dl", { class: "kv", style: "margin-top:12px" },
          h("dt", {}, "Loan Estimate"), h("dd", {}, money(finding.le_amount)),
          h("dt", {}, "Closing Disclosure"), h("dd", {}, money(finding.cd_amount)),
          h("dt", {}, "Basis"), h("dd", {}, finding.basis),
          h("dt", {}, "Rule"), h("dd", {}, h("span", { class: "mono" }, finding.rule))),
        h("p", { style: "font-size:12.5px;color:var(--text-dim);margin-top:10px" }, finding.detail));

      const toggle = h("button", {
        class: "btn btn--sm", type: "button", "aria-expanded": "false", "aria-controls": `detail-${finding.code}`,
        onclick: (event) => {
          const open = detail.hidden;
          detail.hidden = !open;
          event.currentTarget.setAttribute("aria-expanded", String(open));
          event.currentTarget.textContent = open ? "Hide basis" : "Show basis";
        },
      }, "Show basis");

      list.append(h("article", { class: "finding" },
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("p", { class: "eyebrow" }, finding.code),
          h("div", { class: "actions" }, badge(finding.severity, finding.severity === "high" ? "bad" : "warn"), badge(finding.rule.split("·")[1]?.trim() || "rule", "neutral"))),
        h("h3", { style: "margin:6px 0 4px" }, finding.title),
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("p", { class: "finding__amount" }, money(finding.delta)),
          toggle),
        detail));
    }

    const total = evaluation.findings.reduce((sum, finding) => sum + finding.delta, 0);
    view.append(h("div", { class: "split", style: "margin-top:16px" },
      h("div", { class: "grid" }, list),
      h("aside", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "Cure arithmetic"),
          h("p", { style: "font-size:12.5px;color:var(--text-dim);margin:6px 0 12px" }, "The held amount equals the sum of the findings, to the cent."),
          ...evaluation.findings.map((finding) => moneyRow(finding.code, finding.delta)),
          h("div", { style: "border-top:2px solid var(--rule-strong);margin-top:10px;padding-top:10px;display:flex;justify-content:space-between" },
            h("strong", {}, "Cure held"),
            h("b", { class: "mono", style: "color:var(--discrepancy)" }, money(total))),
          total === evaluation.cure_held
            ? h("p", { class: "mono", style: "font-size:11px;color:var(--verified);margin-top:10px" }, "✓ arithmetic reconciles to the held amount")
            : h("p", { class: "mono", style: "font-size:11px;color:var(--discrepancy);margin-top:10px" }, "! mismatch between findings and cure")),
        h("section", { class: "card" }, h("h2", {}, "Next step"),
          h("p", { style: "font-size:13px;color:var(--text-dim);margin:8px 0 12px" }, "A correction binds to this version. Draft it, then a different principal decides."),
          h("div", { class: "actions" },
            h("a", { class: "btn btn--sm btn--primary", href: `#/loans/${loan.id}/proposal` }, "Draft correction"),
            h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/evidence` }, "Read evidence"))))));
  }

  /* ————————————————————————————— 08 upload ————————————— */

  async function screenUpload(loan) {
    view.append(pageHead("Document intake", "Closing Disclosure",
      `${loan.external_ref} · restricted synthetic JSON and PDF formats only. Nothing is stored on rejection.`));

    if (!can("artifacts:write")) {
      view.append(restriction("Your principal cannot upload evidence",
        `You are acting as ${state.me.role.replace("_", " ")}. Artifact intake is a closer capability; an approver or auditor may read the parsed evidence but cannot add it.`,
        "Switch principal to Synthetic Closer in the header to upload."));
      return;
    }

    if (!loan.documents.le) {
      view.append(emptyState("HTTP 412 · LE_REQUIRED", "A Loan Estimate must exist first",
        "The contract rejects a Closing Disclosure without a baseline. Enter the estimate, then return here — no upload was attempted.",
        [h("button", { class: "btn btn--primary", type: "button", onclick: () => openLeEditor(loan) }, "Enter Loan Estimate"),
         h("a", { class: "btn", href: `#/loans/${loan.id}` }, "Back to record")]));
      return;
    }

    if (loan.documents.cd && loan.documents.cd.status === "parsed") {
      view.append(h("div", { class: "note", "data-tone": "ok", style: "margin-bottom:16px" }, h("i", {}, "✓"),
        h("div", {}, h("strong", {}, `Current disclosure: ${loan.documents.cd.label}`),
          `Parsed ${dateTime(loan.documents.cd.received_at)}. Uploading another disclosure creates a new version and a new evaluation.`)));
    }

    const input = h("input", { type: "file", id: "cd-file", accept: ".pdf,.json", class: "visually-hidden" });
    const drop = h("div", { class: "drop", id: "drop" },
      h("strong", {}, "Drop the Closing Disclosure here"),
      h("p", { style: "font-size:13px;color:var(--text-dim);margin:6px 0 14px" }, "Synthetic PDF or restricted JSON · up to 8 MB in the fixture adapter"),
      h("label", { class: "btn btn--primary", for: "cd-file" }, "Choose a file"),
      input,
      h("p", { class: "mono", style: "font-size:11px;color:var(--text-faint);margin-top:14px" }, "Try a .txt file to see the 415 processing-failure state."));

    const progress = h("div", { class: "progress", hidden: true, role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" }, h("span"));
    const status = h("div", { id: "upload-status", "aria-live": "polite" });

    const handle = async (file) => {
      if (!file) return;
      progress.hidden = false;
      progress.firstElementChild.style.width = "8%";
      progress.setAttribute("aria-valuenow", "8");
      status.innerHTML = "";
      status.append(h("p", { class: "mono", style: "font-size:12px;color:var(--text-dim)" }, `Reading ${file.name} …`));
      let pct = 8;
      const timer = window.setInterval(() => {
        pct = Math.min(88, pct + 11);
        progress.firstElementChild.style.width = `${pct}%`;
        progress.setAttribute("aria-valuenow", String(pct));
      }, 160);
      try {
        state.upload.busy = true;
        const result = await adapter.uploadClosingDisclosure(loan.id, file);
        window.clearInterval(timer);
        progress.firstElementChild.style.width = "100%";
        progress.setAttribute("aria-valuenow", "100");
        status.innerHTML = "";
        status.append(h("div", { class: "note", "data-tone": "ok", style: "margin-top:16px" }, h("i", {}, "✓"),
          h("div", {}, h("strong", {}, "Disclosure parsed and applied"),
            `Artefact ${result.artifact_id} · version ${result.version}. The evaluator ran; open the findings to read the reconciliation.`)));
        toast("Closing Disclosure accepted", `${file.name} · ${result.artifact_id}`, "ok");
        announce("Disclosure parsed and applied");
        view.append(h("div", { class: "actions", style: "margin-top:12px" },
          h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/findings` }, "Read the findings"),
          h("a", { class: "btn", href: `#/loans/${loan.id}/evidence` }, "Open evidence")));
      } catch (error) {
        window.clearInterval(timer);
        progress.hidden = true;
        status.innerHTML = "";
        status.append(h("div", { class: "note", "data-tone": "bad" }, h("i", {}, "!"),
          h("div", {}, h("strong", {}, `HTTP ${error.status || 500} · ${error.code || "UPLOAD_FAILED"}`),
            `${error.message} ${error.detail || ""}`),
          h("div", { class: "actions", style: "margin-top:10px" },
            h("button", { class: "btn btn--sm", type: "button", onclick: () => handle(file) }, "Retry the same file"),
            h("label", { class: "btn btn--sm", for: "cd-file" }, "Choose another file"))));
        toast("The disclosure was not stored", error.message, "bad", 8000);
        announce(`Upload failed: ${error.message}`);
      } finally {
        state.upload.busy = false;
      }
    };

    input.addEventListener("change", (event) => handle(event.target.files?.[0]));
    drop.addEventListener("dragover", (event) => { event.preventDefault(); drop.dataset.over = "true"; });
    drop.addEventListener("dragleave", () => { drop.dataset.over = "false"; });
    drop.addEventListener("drop", (event) => {
      event.preventDefault();
      drop.dataset.over = "false";
      handle(event.dataTransfer?.files?.[0]);
    });

    view.append(h("div", { class: "split" },
      h("div", { class: "grid" }, drop, progress, status),
      h("aside", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "Intake rules"),
          h("ul", { style: "padding-left:18px;font-size:13px;color:var(--text-dim);display:grid;gap:8px;margin-top:10px" },
            h("li", {}, "A Loan Estimate must already exist (412 otherwise)."),
            h("li", {}, "Only the restricted synthetic PDF and JSON formats parse."),
            h("li", {}, "A rejection stores nothing; the artefact list is unchanged."),
            h("li", {}, "A successful intake increments the loan version and appends a receipt."))),
        h("section", { class: "card" }, h("h2", {}, "Processing status"),
          loan.documents.cd
            ? h("div", { style: "margin-top:10px;display:grid;gap:6px" },
                h("div", { class: "actions" }, badge(loan.documents.cd.status, loan.documents.cd.status === "parsed" ? "ok" : "warn"), h("span", { class: "mono", style: "font-size:11px" }, loan.documents.cd.label)),
                h("p", { style: "font-size:12.5px;color:var(--text-dim)" }, `Received ${dateTime(loan.documents.cd.received_at)}`))
            : h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:8px" }, "No disclosure has been received.")))));
  }

  /* ————————————————————————————— 09 tasks ————————————— */

  async function screenTasks(loan) {
    view.append(pageHead("Counterparty requests", "Evidence requested from another organisation",
      `${loan.external_ref} · a task is scoped to an eligible assignee and answered with their own credential.`));

    const isPeer = state.me.role === "insurance_peer";
    const isCloser = state.me.role === "closer";

    const requestButton = isCloser
      ? h("button", {
          class: "btn btn--primary", type: "button",
          onclick: () => {
            const title = h("input", { type: "text", value: "Hazard insurance binder", maxlength: "90" });
            const detail = h("textarea", { rows: "3" }, "Provide the declarations page for the current policy term.");
            const assignee = h("select", {},
              ...["insurance-person", "approver-person", "auditor-person"].map((id) => h("option", { value: id }, id)));
            sheet({
              title: "Request counterparty evidence",
              body: h("div", { class: "grid" },
                h("p", {}, "The request is written to the loan and appears in the assignee's task list. It carries the requesting principal and a receipt."),
                h("div", { class: "field" }, h("label", {}, "What is needed"), title),
                h("div", { class: "field" }, h("label", {}, "Instruction"), detail),
                h("div", { class: "field" }, h("label", {}, "Eligible assignee"), assignee)),
              actions: [
                { label: "Cancel" },
                {
                  label: "Send request", primary: true,
                  onClick: async (node) => {
                    try {
                      const task = await adapter.requestTask(loan.id, { title: title.value, detail: detail.value, assignee: assignee.value });
                      toast("Request sent", `${task.id} · ${task.assignee}`, "ok");
                      node.close();
                      await refresh();
                      return false;
                    } catch (error) {
                      toast("The request was not sent", error.message, "bad");
                      return false;
                    }
                  },
                },
              ],
            });
          },
        }, "Request evidence")
      : null;

    view.append(h("div", { class: "actions", style: "margin-bottom:16px" }, requestButton));

    if (!loan.tasks.length) {
      view.append(emptyState("No requests", "This record has no counterparty requests",
        "Evidence outside this organisation is requested as a scoped task. Nothing is inferred from silence: the loan stays incomplete until the assignee submits.",
        isCloser ? [h("button", { class: "btn btn--primary", type: "button", onclick: () => requestButton.click() }, "Request evidence")] : null));
      return;
    }

    const list = h("div", { class: "grid" });
    for (const task of loan.tasks) {
      const submitForm = isPeer && task.state === "REQUESTED"
        ? h("form", { class: "grid", style: "margin-top:14px" },
            h("h4", {}, "Submit the requested fields"),
            h("div", { class: "grid grid-2" },
              ...[["carrier", "Carrier"], ["policy", "Policy number"], ["coverage", "Coverage"]].map(([name, label]) =>
                h("div", { class: "field" }, h("label", { for: `${task.id}-${name}` }, label),
                  h("input", { id: `${task.id}-${name}`, name, required: true })))),
            h("div", { class: "actions" }, h("button", { class: "btn btn--primary btn--sm", type: "submit" }, "Submit evidence")))
        : null;

      if (submitForm) {
        submitForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const data = new FormData(submitForm);
          try {
            await adapter.submitTask(task.id, { fields: Object.fromEntries(data.entries()) });
            toast("Evidence submitted", `${task.id} is now visible to the closer.`, "ok");
            await refresh();
          } catch (error) {
            toast("Submission failed", error.message, "bad");
          }
        });
      }

      list.append(h("article", { class: "card" },
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("div", {}, h("p", { class: "eyebrow" }, task.id), h("h3", { style: "margin-top:4px" }, task.title)),
          badge(task.state, task.state === "SUBMITTED" ? "ok" : "warn")),
        h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:6px" }, task.detail),
        h("dl", { class: "kv", style: "margin-top:12px" },
          h("dt", {}, "Assignee"), h("dd", {}, h("span", { class: "mono" }, task.assignee)),
          h("dt", {}, "Requested"), h("dd", {}, dateTime(task.requested_at)),
          h("dt", {}, "Submitted"), h("dd", {}, task.submitted_at ? dateTime(task.submitted_at) : "—"),
          ...(Object.keys(task.fields || {}).length
            ? Object.entries(task.fields).flatMap(([key, value]) => [h("dt", {}, key), h("dd", {}, String(value))])
            : [])),
        submitForm));
    }
    view.append(list);
  }

  /* ————————————————————————————— 10 proposal ————————————— */

  async function screenProposal(loan) {
    view.append(pageHead("Correction proposal", "Correct the record against one version",
      `${loan.external_ref} · a proposal binds to expected_version and an intent hash. It never edits the disclosure in place.`));

    const latest = loan.proposals[0];
    const stale = latest && latest.expected_version !== loan.version;

    if (stale) {
      view.append(h("div", { class: "note", "data-tone": "bad", style: "margin-bottom:16px" }, h("i", {}, "!"),
        h("div", {}, h("strong", {}, "This proposal is stale"),
          `${latest.id} was written against version ${latest.expected_version}; the loan is at version ${loan.version}. The contract will reject a decision on it. Re-draft from the current version.`)));
    }

    if (latest && latest.state === "AWAITING_APPROVAL" && !stale) {
      view.append(h("section", { class: "card", style: "margin-bottom:16px" },
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("div", {}, h("p", { class: "eyebrow" }, latest.id), h("h2", { style: "margin-top:4px" }, "Awaiting independent approval")),
          badge(latest.state.replaceAll("_", " "), "warn")),
        h("dl", { class: "kv", style: "margin-top:14px" },
          h("dt", {}, "Proposed by"), h("dd", {}, h("span", { class: "mono" }, latest.created_by)),
          h("dt", {}, "Intent hash"), h("dd", {}, h("button", { class: "mono btn btn--sm", type: "button", style: "border:0;padding:0;background:none;color:var(--lamp)", onclick: () => copyText(latest.intent_hash, "Intent hash copied") }, latest.intent_hash)),
          h("dt", {}, "Cure after"), h("dd", {}, money(latest.preview.cure_after)),
          h("dt", {}, "Readiness after"), h("dd", {}, latest.preview.readiness_after)),
        h("div", { class: "actions", style: "margin-top:14px" },
          h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/approval` }, "Open authorization"),
          h("span", { class: "mono", style: "font-size:11px;color:var(--text-faint)" }, "The proposer cannot decide this proposal."))));
    }

    if (!can("proposals:write")) {
      view.append(restriction("Your principal cannot draft corrections",
        `You are acting as ${state.me.role.replace("_", " ")}. Drafting is a closer capability; approval is a separate one, deliberately held by another person.`,
        latest ? "You can read the stored proposal above; a closer must draft a new version." : "Switch principal to Synthetic Closer to draft."));
      return;
    }

    const escrow = h("input", { type: "number", step: "0.01", min: "0", value: String(escrowMonthly(loan) || 341.67) });
    const cure = h("input", { type: "number", step: "0.01", min: "0", value: String(loan.evaluation?.cure_held || 0) });
    const note = h("textarea", { rows: "3" }, "Hold the cure and correct the escrow to the disclosed annual tax.");
    const previewNode = h("div", { class: "card", style: "margin-top:16px" }, h("p", { style: "font-size:12.5px;color:var(--text-faint)" }, "Loading the correction preview…"));

    const bump = h("button", {
      class: "btn btn--sm", type: "button",
      onclick: () => {
        adapter.bumpVersion(loan.id);
        // Deliberately no re-render: the form keeps the version it was drafted
        // against, so saving demonstrates the real 409 instead of silently rebinding.
        toast("Concurrent edit recorded", `The loan advanced to version ${loan.version + 1}. Save now to see the contract's 409.`, "warn", 7000);
        bump.disabled = true;
        bump.textContent = "Version advanced · save to see 409";
      },
    }, "Simulate concurrent edit");

    const form = h("form", { class: "card grid", novalidate: true },
      h("div", { class: "actions", style: "justify-content:space-between" },
        h("h2", {}, "Draft the correction"),
        badge(`bound to v${loan.version}`, "neutral")),
      h("div", { class: "grid grid-2" },
        h("div", { class: "field" }, h("label", { for: "escrow" }, "Corrected monthly escrow"), escrow),
        h("div", { class: "field" }, h("label", { for: "cure" }, "Cure held to release"), cure)),
      h("div", { class: "field" }, h("label", { for: "note" }, "Proposal note"), note),
      h("div", { class: "note", "data-tone": "info" }, h("i", {}, "i"),
        h("div", {}, h("strong", {}, "Version binding"),
          "The proposal stores ", h("span", { class: "mono" }, `expected_version: ${loan.version}`), " and an intent hash of this text. An approval must match both; if the loan moves, this proposal goes stale.")),
      h("div", { class: "actions" },
        h("button", { class: "btn btn--primary", type: "submit" }, "Create proposal"),
        bump));

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true;
      submit.textContent = "Drafting…";
      try {
        const proposal = await adapter.createProposal(loan.id, {
          expected_version: loan.version,
          correction: { escrow_monthly: Number(escrow.value), cure_amount: Number(cure.value), note: note.value },
        });
        toast("Proposal created", `${proposal.id} · ${proposal.intent_hash.slice(0, 22)}…`, "ok", 7000);
        await refresh();
      } catch (error) {
        submit.disabled = false;
        submit.textContent = "Create proposal";
        if (error.code === "STALE_PROPOSAL" || error.status === 409) {
          previewNode.innerHTML = "";
          previewNode.append(h("div", { class: "note", "data-tone": "bad" }, h("i", {}, "!"),
            h("div", {}, h("strong", {}, `HTTP 409 · ${error.code}`), `${error.message} ${error.detail || ""}`),
            h("div", { class: "actions", style: "margin-top:10px" },
              h("button", { class: "btn btn--sm btn--primary", type: "button", onclick: () => refresh() }, "Reload the latest version"))));
          announce(error.message);
        } else {
          toast("The proposal was not created", error.message, "bad");
        }
      }
    });

    view.append(h("div", { class: "split" }, form,
      h("aside", { class: "grid" },
        previewNode,
        h("section", { class: "card" }, h("h2", {}, "What approval will do"),
          h("ul", { style: "padding-left:18px;font-size:13px;color:var(--text-dim);display:grid;gap:8px;margin-top:10px" },
            h("li", {}, "Set readiness to READY_FOR_EXTERNAL_REVIEW."),
            h("li", {}, "Append a signed receipt to the audit chain."),
            h("li", {}, "Leave release_allowed false."),
            h("li", {}, "Require a principal who is not the proposer."))))));

    try {
      const preview = await adapter.getCorrectionPreview(loan.id);
      previewNode.innerHTML = "";
      previewNode.append(
        h("p", { class: "eyebrow" }, "Correction preview"),
        h("h2", { style: "margin:6px 0 12px" }, "Before → after"),
        h("dl", { class: "kv" },
          h("dt", {}, "Readiness"), h("dd", {}, `${preview.before.readiness} → ${preview.after.readiness}`),
          h("dt", {}, "Cure held"), h("dd", {}, `${money(preview.before.cure_held)} → ${money(preview.after.cure_held)}`),
          h("dt", {}, "Findings"), h("dd", {}, `${preview.before.findings} → ${preview.after.findings}`),
          h("dt", {}, "Release"), h("dd", {}, "false → false")),
        h("p", { style: "font-size:12px;color:var(--text-faint);margin-top:12px" }, preview.note));
    } catch (error) {
      previewNode.innerHTML = "";
      previewNode.append(h("p", { style: "font-size:13px;color:var(--discrepancy)" }, error.message));
    }
  }

  /* ————————————————————————————— 11 approval ————————————— */

  async function screenApproval(loan) {
    view.append(pageHead("Authorization", "Independent approval",
      `${loan.external_ref} · the decision binds to the proposal's intent hash and the loan's current version.`));

    const proposal = loan.proposals[0];
    if (!proposal) {
      view.append(emptyState("Nothing to approve", "There is no proposal on this record",
        "Readiness moves only after a correction proposal exists and a second principal approves it. A clean reconciliation can still be confirmed by an approver.",
        [h("a", { class: "btn", href: `#/loans/${loan.id}/findings` }, "Read the findings"),
         h("a", { class: "btn", href: `#/loans/${loan.id}/proposal` }, "Draft a correction")]));
      return;
    }

    if (proposal.state !== "AWAITING_APPROVAL") {
      view.append(h("div", { class: "note", "data-tone": proposal.state === "APPROVED" ? "ok" : "bad" }, h("i", {}, proposal.state === "APPROVED" ? "✓" : "!"),
        h("div", {}, h("strong", {}, `Proposal ${proposal.state.toLowerCase()}`),
          `${proposal.decided_by || "A principal"} decided ${proposal.id} on ${dateTime(proposal.decided_at)}. Readiness is ${loan.readiness}; release_allowed is false.`),
        h("div", { class: "actions", style: "margin-top:10px" },
          h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/audit` }, "Read the receipt"))));
      return;
    }

    const stale = proposal.expected_version !== loan.version;
    const selfSigned = proposal.created_by === state.me.principal_id;
    const canDecide = can("decisions:write");

    view.append(h("div", { class: "split" },
      h("div", { class: "grid" },
        h("section", { class: "card" },
          h("div", { class: "actions", style: "justify-content:space-between" },
            h("div", {}, h("p", { class: "eyebrow" }, proposal.id), h("h2", { style: "margin-top:4px" }, "Stored proposal")),
            badge(proposal.state.replaceAll("_", " "), "warn")),
          h("dl", { class: "kv", style: "margin-top:14px" },
            h("dt", {}, "Correction"), h("dd", {}, proposal.correction.note),
            h("dt", {}, "Monthly escrow"), h("dd", {}, money(proposal.correction.escrow_monthly)),
            h("dt", {}, "Cure"), h("dd", {}, money(proposal.correction.cure_amount)),
            h("dt", {}, "Expected version"), h("dd", {}, String(proposal.expected_version)),
            h("dt", {}, "Current version"), h("dd", {}, String(loan.version)),
            h("dt", {}, "Proposed by"), h("dd", {}, h("span", { class: "mono" }, proposal.created_by))),
          h("div", { class: "field", style: "margin-top:14px" },
            h("label", { for: "intent" }, "Intent hash"),
            h("input", { id: "intent", value: proposal.intent_hash, readOnly: true, class: "mono", style: "font-size:12px" }),
            h("p", { class: "field__hint" }, "Copy this into the decision. A decision that does not match is rejected with 409 INTENT_MISMATCH."))),

        stale
          ? h("div", { class: "note", "data-tone": "bad" }, h("i", {}, "!"),
              h("div", {}, h("strong", {}, "This proposal cannot be approved"),
                `It was written against version ${proposal.expected_version}; the loan is now version ${loan.version}. The contract returns 409 VERSION_CONFLICT. Re-draft from the current version.`),
              h("div", { class: "actions", style: "margin-top:10px" },
                h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/proposal` }, "Open the editor")))
          : null,

        selfSigned && canDecide
          ? h("div", { class: "note", "data-tone": "bad" }, h("i", {}, "!"),
              h("div", {}, h("strong", {}, "Separation of duties"),
                "You proposed this correction. The contract rejects a decision from the proposer, regardless of role."))
          : null),

      h("aside", { class: "grid" },
        h("section", { class: "card" },
          h("h2", {}, "Decision"),
          canDecide
            ? h("form", { id: "approve-form", class: "grid", style: "margin-top:12px" },
                h("div", { class: "field" }, h("label", { for: "decision-hash" }, "Intent hash (paste)"),
                  h("input", { id: "decision-hash", required: true, placeholder: proposal.intent_hash })),
                h("div", { class: "field" }, h("label", { for: "decision" }, "Decision"),
                  h("select", { id: "decision" },
                    h("option", { value: "approve" }, "Approve"),
                    h("option", { value: "reject" }, "Reject"))),
                h("div", { class: "field" }, h("label", { for: "reason" }, "Reason (required on reject)"),
                  h("textarea", { id: "reason", rows: "2", placeholder: "Why this decision was made" })),
                h("div", { class: "actions" },
                  h("button", { class: "btn btn--primary", type: "submit", disabled: stale || selfSigned ? true : null }, "Record decision")))
            : h("div", { class: "note", "data-tone": "info", style: "margin-top:12px" }, h("i", {}, "i"),
                h("div", {}, h("strong", {}, "Your principal cannot decide"),
                  `You are acting as ${state.me.role.replace("_", " ")}. Approval is restricted to an approver principal, and never the proposer.`)),
          h("p", { style: "font-size:12px;color:var(--text-faint);margin-top:12px" },
            "Approval sets readiness. It does not release funds, deliver documents, or create legal effect.")),
        h("section", { class: "card" },
          h("h2", {}, "Record state"),
          h("dl", { class: "kv", style: "margin-top:10px" },
            h("dt", {}, "Readiness"), h("dd", {}, readinessBadge(loan)),
            h("dt", {}, "Release"), h("dd", {}, releaseBadge()),
            h("dt", {}, "Version"), h("dd", {}, String(loan.version)))))));

    const approveForm = document.getElementById("approve-form");
    if (approveForm) {
      approveForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const decision = document.getElementById("decision").value;
        const hashValue = document.getElementById("decision-hash").value.trim();
        const reason = document.getElementById("reason").value.trim();
        if (decision === "reject" && !reason) {
          toast("A reason is required to reject", "Write why the correction cannot proceed.", "bad");
          document.getElementById("reason").focus();
          return;
        }
        confirmDialog({
          title: decision === "approve" ? "Approve this correction?" : "Reject this correction?",
          body: h("div", { class: "grid" },
            h("p", {}, decision === "approve"
              ? "The loan will move to READY_FOR_EXTERNAL_REVIEW and a receipt will be written. release_allowed remains false."
              : "The proposal is rejected and readiness does not change. The receipt records your reason."),
            h("p", { class: "mono", style: "font-size:11.5px;color:var(--text-faint)" }, `intent ${hashValue} · expected version ${proposal.expected_version}`)),
          confirmLabel: decision === "approve" ? "Approve" : "Reject",
          danger: decision === "reject",
          onConfirm: async () => {
            try {
              const result = await adapter.decideProposal(proposal.id, {
                decision, intent_hash: hashValue, expected_version: proposal.expected_version, reason,
              });
              toast(decision === "approve" ? "Approval recorded" : "Proposal rejected",
                `Readiness ${result.loan.readiness} · release_allowed ${result.release_allowed}`, decision === "approve" ? "ok" : "warn", 8000);
              if (decision === "approve") {
                view.innerHTML = "";
                view.append(
                  pageHead("Authorization", "Approval recorded", `${loan.external_ref} · a second principal signed the correction.`),
                  h("div", { class: "note", "data-tone": "ok" }, h("i", {}, "✓"),
                    h("div", {}, h("strong", {}, "Readiness is now READY_FOR_EXTERNAL_REVIEW"),
                      `${result.proposal.decided_by} approved ${result.proposal.id}. The audit chain gained one receipt binding the intent hash and version.`)),
                  h("div", { class: "note", "data-tone": "bad", style: "margin-top:12px" }, h("i", {}, "!"),
                    h("div", {}, h("strong", {}, "Release remains false"),
                      "Readiness is an internal state. No funding, delivery or legal effect is claimed by this prototype.")),
                  h("div", { class: "actions", style: "margin-top:16px" },
                    h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/audit` }, "Read the receipt"),
                    h("a", { class: "btn", href: `#/loans/${loan.id}` }, "Back to the record")));
                announce("Approval recorded. Readiness updated; release remains false.");
              } else {
                await refresh();
              }
            } catch (error) {
              toast("The decision was not recorded", `${error.message} ${error.detail || ""}`, "bad", 9000);
              announce(error.message);
            }
          },
        });
      });
    }
  }

  /* ————————————————————————————— 12 audit ————————————— */

  async function screenAudit(loan) {
    const audit = await adapter.getAudit(loan.id);
    const verifyResult = state.verify && state.verify.loan_id === loan.id ? state.verify : null;

    view.append(pageHead("Audit history", "Receipts and chain integrity",
      `${loan.external_ref} · ${audit.events.length} receipts · each event carries the previous digest.`,
      [h("button", {
        class: "btn btn--primary", type: "button",
        onclick: async () => {
          const result = await adapter.verifyAudit(loan.id);
          state.verify = result;
          toast(result.verified ? "Chain verified" : "Chain broken",
            result.verified ? `${result.checked} receipts checked.` : `Mismatch at receipt ${result.broken_at}.`, result.verified ? "ok" : "bad");
          await refresh();
        },
      }, "Verify chain"),
      h("button", {
        class: "btn btn--danger", type: "button",
        onclick: async () => {
          adapter.tamper(loan.id);
          state.verify = null;
          toast("Fixture tamper applied", "One early receipt was altered without a new digest. Verify to see the failure.", "warn");
          await refresh();
        },
      }, state.tampered ? "Restore fixture" : "Simulate tamper"),
      h("button", {
        class: "btn btn--sm", type: "button",
        onclick: () => copyText(JSON.stringify(audit.events, null, 2), "Audit JSON copied"),
      }, "Copy JSON")]));

    if (verifyResult) {
      view.append(h("div", { class: "note", "data-tone": verifyResult.verified ? "ok" : "bad", style: "margin-bottom:16px" },
        h("i", {}, verifyResult.verified ? "✓" : "!"),
        h("div", {}, h("strong", {}, verifyResult.verified ? `Chain verified · ${verifyResult.checked} receipts` : `Chain broken at receipt ${verifyResult.broken_at}`),
          verifyResult.verified
            ? "Every stored digest matches its predecessor and its own fields."
            : "A receipt's fields no longer match its digest. The record cannot be treated as intact; export the audit and investigate before any approval."),
        h("p", { class: "mono", style: "font-size:11px;color:var(--text-faint);margin-top:8px" }, verifyResult.note)));
    }

    const chain = h("ol", { class: "chain" });
    for (const event of audit.events) {
      const broken = verifyResult && verifyResult.checks.find((check) => check.seq === event.seq && !check.ok);
      chain.append(h("li", { "data-tampered": broken ? "true" : null },
        h("i", {}, `#${String(event.seq).padStart(2, "0")}`),
        h("span", { class: "mono", style: "font-size:11.5px" }, event.action),
        h("span", {}, h("span", { style: "font-size:12.5px" }, event.object), h("br"),
          h("span", { class: "mono", style: "font-size:10.5px;color:var(--text-faint)" }, `${event.actor} · ${dateTime(event.at)}`)),
        h("span", { class: "hash", title: event.hash }, event.hash.slice(0, 12) + "…")));
    }

    view.append(h("div", { class: "split" },
      h("section", { class: "card" }, h("h2", {}, "Receipts"), h("div", { style: "margin-top:14px" }, chain)),
      h("aside", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "How verification works"),
          h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:10px" },
            "Each receipt's digest is recomputed from its predecessor, actor, timestamp and object. A single altered field breaks the chain from that point forward."),
          h("p", { style: "font-size:12px;color:var(--text-faint);margin-top:10px" }, "This is a synthetic fixture ledger, not a distributed or notarised record.")),
        h("section", { class: "card" }, h("h2", {}, "Release boundary"),
          h("div", { class: "note", "data-tone": "bad", style: "margin-top:10px" }, h("i", {}, "!"),
            h("div", {}, h("strong", {}, "Approval does not release"),
              "Even a fully verified chain ends at readiness. release_allowed is false in every receipt."))))));
  }

  /* ————————————————————————————— 13 agent ————————————— */

  async function screenAgent(loan) {
    view.append(pageHead("Agent investigation", "A bounded run inside granted capabilities",
      `${loan.external_ref} · the agent reads evidence and explains deterministic results. It cannot widen its own grant.`));

    if (!can("loans:write")) {
      view.append(restriction("Your principal cannot start an agent run",
        `You are acting as ${state.me.role.replace("_", " ")}. A run is granted by the closer with an explicit capability set.`,
        "Switch principal to Synthetic Closer to run the investigation."));
      return;
    }

    const capability = h("select", { "aria-label": "Capability grant" },
      ...["evidence:read", "findings:explain", "tasks:request"].map((value) => h("option", { value }, value)));

    const resultNode = h("div", { id: "agent-result" },
      h("p", { style: "font-size:13px;color:var(--text-dim)" }, "No run has been started for this record yet."));

    const start = h("button", {
      class: "btn btn--primary", type: "button",
      onclick: async () => {
        resultNode.innerHTML = "";
        resultNode.append(h("div", { class: "grid" }, h("div", { class: "skeleton--card" }), h("p", { class: "eyebrow" }, "Run in progress …")));
        try {
          const run = await adapter.runAgent(loan.id, { capability: capability.value });
          resultNode.innerHTML = "";
          resultNode.append(h("div", { class: "card" },
            h("div", { class: "actions", style: "justify-content:space-between" },
              h("div", {}, h("p", { class: "eyebrow" }, run.run_id), h("h2", { style: "margin-top:4px" }, "Run completed")),
              badge(run.state, "ok")),
            h("p", { style: "font-size:13px;color:var(--text-dim);margin:10px 0 4px" }, run.result),
            h("ol", { class: "chain", style: "margin-top:12px" },
              ...run.steps.map((step) => h("li", {},
                h("i", {}, String(step.step)), h("span", { class: "mono", style: "font-size:11.5px" }, step.action),
                h("span", {}, `${step.target} → ${step.result}`), h("span", { class: "hash" }, "")))),
            h("p", { class: "mono", style: "font-size:11px;color:var(--text-faint);margin-top:12px" }, `receipt ${run.receipt} · capability ${run.capability}`)));
          toast("Agent run completed", run.run_id, "ok");
        } catch (error) {
          renderUnknown(error);
        }
      },
    }, "Start bounded run");

    const unknownButton = h("button", {
      class: "btn btn--danger", type: "button",
      onclick: async () => {
        resultNode.innerHTML = "";
        resultNode.append(h("p", { class: "mono", style: "font-size:12px;color:var(--text-dim)" }, "Invoking the run …"));
        try {
          await adapter.runAgent(loan.id, { capability: capability.value, unknown: true });
        } catch (error) {
          renderUnknown(error);
        }
      },
    }, "Simulate uncertain outcome");

    function renderUnknown(error) {
      resultNode.innerHTML = "";
      resultNode.append(h("div", { class: "note", "data-tone": "bad" }, h("i", {}, "!"),
        h("div", {},
          h("strong", {}, `HTTP ${error.status} · ${error.code}`),
          "The invocation did not report an outcome. A write may or may not have landed.",
          h("p", { style: "font-size:12.5px;margin-top:8px" }, error.detail || ""),
          h("ol", { style: "padding-left:18px;font-size:12.5px;color:var(--text-dim);display:grid;gap:6px;margin-top:10px" },
            h("li", {}, "Check the run's transitions before authorizing another write."),
            h("li", {}, "Check this loan's tasks, proposals and audit receipts."),
            h("li", {}, "Replaying the same idempotency key returns the original receipt rather than duplicating.")),
          h("div", { class: "actions", style: "margin-top:12px" },
            h("button", {
              class: "btn btn--sm btn--primary", type: "button",
              onclick: async () => {
                const audit = await adapter.getAudit(loan.id);
                const proposals = loan.proposals.length;
                resultNode.innerHTML = "";
                resultNode.append(h("div", { class: "note", "data-tone": "ok" }, h("i", {}, "✓"),
                  h("div", {}, h("strong", {}, "Reconciled after the uncertain outcome"),
                    `No duplicate write was found: ${audit.events.length} receipts, ${proposals} proposal${proposals === 1 ? "" : "s"}, no new task. It is safe to retry with the same idempotency key.`),
                  h("div", { class: "actions", style: "margin-top:10px" },
                    h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/audit` }, "Read the receipts"))));
                announce("Run reconciled. No duplicate write found.");
              },
            }, "Check run and loan"),
            h("button", { class: "btn btn--sm", type: "button", onclick: () => resultNode.innerHTML = "" }, "Dismiss")))));
      toast("Uncertain agent outcome", "Do not retry a write before checking the run and the loan.", "bad", 9000);
      announce("Uncertain agent outcome recorded. Check the run and loan before another write.");
    }

    view.append(h("div", { class: "split" },
      h("div", { class: "grid" },
        h("section", { class: "card" },
          h("h2", {}, "Grant and run"),
          h("p", { style: "font-size:13px;color:var(--text-dim);margin:8px 0 14px" }, "The closer grants a bounded capability. The run token can read its loan, inspect evidence and explain deterministic results — nothing more."),
          h("div", { class: "field" }, h("label", { for: "capability" }, "Capability"), capability),
          h("div", { class: "actions", style: "margin-top:12px" }, start, unknownButton)),
        resultNode),
      h("aside", { class: "grid" },
        h("section", { class: "card" }, h("h2", {}, "Granted scope"),
          h("ul", { style: "padding-left:18px;font-size:13px;color:var(--text-dim);display:grid;gap:8px;margin-top:10px" },
            h("li", {}, "Read this loan and its evidence."),
            h("li", {}, "Explain the deterministic findings."),
            h("li", {}, "Request evidence or propose a correction, only with a grant."),
            h("li", {}, "Never widen its own capability or approve."))),
        h("section", { class: "card" }, h("h2", {}, "Output discipline"),
          h("p", { style: "font-size:13px;color:var(--text-dim);margin-top:10px" },
            "An unknown outcome is a state, not an error to retry blindly. The safe next action is always the same: read the run, read the loan, then replay with the same key.")))));
  }

  return { screenRecord, screenEvidence, screenFindings, screenUpload, screenTasks, screenProposal, screenApproval, screenAudit, screenAgent, openLeEditor };
}
