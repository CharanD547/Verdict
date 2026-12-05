import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { open, step, ORG, ADMIN, PASS, APP, OUT, steps } from "./r9_journey.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, item, i, all) => {
  if (item.startsWith("--")) acc.push([item.slice(2), all[i + 1]]);
  return acc;
}, []));

const LOAN_FILE = "var/r9-workspace/loan-id.txt";
const STAFF_FILE = "var/r9-workspace/staff-invitations.json";
const CP_FILE = "var/r9-workspace/counterparty.json";
let loanId = "";
const FROM = Number(args.from || 1);
const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});

async function dialogText(s) {
  return s.evaluate(`(() => { const d = document.querySelector('dialog[open], .dialog'); return d ? d.innerText : ''; })()`);
}
async function acceptInvite(s, code) {
  await s.goto(`${APP}/signin.html`, 1500);
  await s.click("#tab-invite", 300);
  await s.type("#invitation_code", code);
  await s.type("#new_passphrase", PASS);
  await s.click('#invite-form button[type="submit"]', 2800);
  return s.url();
}

const maybe = (n, ...rest) => (n >= FROM ? step(n, ...rest) : Promise.resolve(null));

async function run() {
  loanId = existsSync(LOAN_FILE) ? readFileSync(LOAN_FILE, "utf8").trim() : "";
  const staff = readJson(STAFF_FILE);
  let wizard = null;

  await maybe(1, "Accept the administrator invitation", async (dir) => {
    const s = await open("admin", 9701);
    try {
      const where = await acceptInvite(s, ADMIN.invitation_code);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: where.includes("app.html") ? "passed" : "failed", url: where, note: where.includes("app.html") ? "One-time administrator invitation accepted through the visible form" : "invitation did not open the workspace", asserted: body.slice(0, 260), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(2, "Administrator signed in", async (dir) => {
    const s = await open("admin", 9702);
    try {
      await s.goto(`${APP}/app.html#/overview`, 2200);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      const ok = /Harborline/i.test(body);
      return { status: ok ? "passed" : "failed", note: ok ? "Overview shows the organization and its access state" : "organization not shown", asserted: body.slice(0, 300), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  for (const [n, subject, name, role] of [[3, "closer-account", "Harborline Closer", "closer"], [4, "approver-account", "Harborline Approver", "approver"]]) {
    await maybe(n, role === "closer" ? "Invite a closer" : "Invite an independent approver", async (dir) => {
      const s = await open("admin", 9703 + n);
      try {
        await s.goto(`${APP}/app.html#/settings`, 1800);
        await s.type("#invite-subject", subject);
        await s.type("#invite-name", name);
        await s.select("#invite-role", role);
        await s.click("Create invitation", 2000);
        const body = await s.text();
        const code = (body.match(/invite_[A-Za-z0-9_-]{43}/) || [])[0] || null;
        staff[role] = code;
        writeFileSync(STAFF_FILE, JSON.stringify(staff, null, 2));
        await s.shot(`${dir}/desktop.png`);
        return { status: code ? "passed" : "failed", note: code ? `${role} invited from Settings; code stored outside all evidence` : "no invitation code returned", asserted: body.slice(0, 280), captures: [`${dir}/desktop.png`] };
      } finally { s.close(); }
    });
  }

  await maybe(5, "Accept both staff invitations in separate browser contexts", async (dir) => {
    const out = {};
    for (const [role, port] of [["closer", 9705], ["approver", 9706]]) {
      const s = await open(role, port);
      try {
        const where = await acceptInvite(s, staff[role]);
        out[role] = where.includes("app.html");
        await s.shot(`${dir}/${role}.png`);
      } finally { s.close(); }
    }
    return { status: out.closer && out.approver ? "passed" : "failed", note: `Closer accepted: ${out.closer}; approver accepted: ${out.approver}`, captures: [`${dir}/closer.png`, `${dir}/approver.png`] };
  });

  await maybe(6, "Closer signed in", async (dir) => {
    const s = await open("closer", 9707);
    try {
      await s.goto(`${APP}/signin.html`, 1500);
      await s.type("#tenant_id", ORG);
      await s.type("#subject", "closer-account");
      await s.type("#passphrase", PASS);
      await s.click('#signin-form button[type="submit"]', 2800);
      const where = await s.url();
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: where.includes("app.html") ? "passed" : "failed", url: where, note: where.includes("app.html") ? "Closer signed in through the form" : "sign-in failed", asserted: body.slice(0, 300), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(7, "Observe the empty loan portfolio", async (dir) => {
    const s = await open("closer", 9708);
    try {
      await s.goto(`${APP}/app.html#/loans`, 1800);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`, 1440, 900);
      await s.shot(`${dir}/mobile.png`, 390, 844);
      const empty = /no loans|first loan|no cases/i.test(body);
      return { status: empty ? "passed" : "failed", note: empty ? "Portfolio is empty on the fresh workspace" : "portfolio did not read as empty", asserted: body.slice(0, 360), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { s.close(); }
  });

  await maybe(8, "Create a loan through the visible form (terms)", async (dir) => {
    wizard = await open("closer", 9708);
    try {
      await wizard.goto(`${APP}/app.html#/loans/new`, 1600);
      await wizard.type("#reference", `SYN-R9-${String(Math.floor(Math.random() * 9000) + 1000)}`);
      await wizard.type("#principal", "412000.00");
      await wizard.type("#rate", "6.875");
      await wizard.type("#payment", "2706.90");
      await wizard.type("#term", "360");
      await wizard.type("#closing", "2026-12-18");
      await wizard.click("Continue to Loan Estimate", 1200);
      const body = await wizard.text();
      await wizard.shot(`${dir}/desktop.png`);
      await wizard.shot(`${dir}/mobile.png`, 390, 844);
      return { status: /Loan Estimate/.test(body) ? "passed" : "failed", note: /Loan Estimate/.test(body) ? "Terms accepted; Loan Estimate form shown" : "did not reach the Loan Estimate", asserted: body.slice(0, 280), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } catch (error) { wizard?.close(); throw error; }
  });

  await maybe(9, "Submit the Loan Estimate", async (dir) => {
    const s = wizard;
    try {
      await s.click("Create loan", 2800);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      if (!/Closing Disclosure/.test(body)) throw new Error(`loan not created: ${body.slice(0, 200).replace(/\n/g, " / ")}`);
      const payload = await s.evaluate(`fetch('/v1/loans?limit=5', {credentials:'same-origin'}).then(r => r.json())`);
      const loan = (payload.items || [])[0];
      if (loan) { loanId = loan.loan_id; writeFileSync(LOAN_FILE, loanId); }
      return { status: loan ? "passed" : "failed", note: loan ? `Server created ${loan.loan_id} with the disclosed fees` : "the list did not return the new case", asserted: body.slice(0, 300), captures: [`${dir}/desktop.png`] };
    } catch (error) { s.close(); wizard = null; throw error; }
  });

  await maybe(10, "Upload a supported Closing Disclosure", async (dir) => {
    const s = wizard;
    try {
      await s.click("Use the sample disclosure", 1600);
      await s.click("Upload and continue", 2600);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: /accepted|Reconciliation/i.test(body) ? "passed" : "failed", note: /accepted|Reconciliation/i.test(body) ? "Disclosure uploaded and accepted by the server" : "upload not confirmed", asserted: body.slice(0, 320), captures: [`${dir}/desktop.png`] };
    } catch (error) { s.close(); wizard = null; throw error; }
  });

  await maybe(11, "Wait for actual document processing", async (dir) => {
    const s = wizard;
    try {
      let state = null;
      const started = Date.now();
      while (Date.now() - started < 45000) {
        const payload = await s.evaluate(`fetch('/v1/loans/${loanId}/artifacts', {credentials:'same-origin'}).then(r => r.json())`);
        const items = payload.items || [];
        const cd = items.find((a) => a.kind === "closing_disclosure");
        state = { count: items.length, cd: cd ? cd.state : null, reason: cd?.reason || null };
        if (cd && cd.state === "APPLIED") break;
        await sleep(1200);
      }
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: state?.cd === "APPLIED" ? "passed" : "failed", note: `Disclosure processing state ${state?.cd || "missing"}${state?.reason ? ` (${state.reason})` : ""}; ${state?.count || 0} artifact(s)`, asserted: `${JSON.stringify(state)} ${body.slice(0, 180)}`, captures: [`${dir}/desktop.png`] };
    } finally { s.close(); wizard = null; }
  });

  await maybe(12, "Review actual reconciliation findings", async (dir) => {
    const s = await open("closer", 9711);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}/findings`, 2000);
      await s.click("Re-run reconciliation", 3200);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      await s.shot(`${dir}/mobile.png`, 390, 844);
      const found = /tolerance|cure|discrepan|Blocking/i.test(body);
      return { status: found ? "passed" : "failed", note: found ? "Rule-pack findings visible for the current version" : "no findings visible after reconciliation", asserted: body.slice(0, 600), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { s.close(); }
  });

  const cp = readJson(CP_FILE);
  await maybe(13, "Invite a restricted counterparty", async (dir) => {
    const s = await open("closer", 9712);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}/requests`, 2000);
      await s.click("Request evidence", 900);
      await s.select("#task-kind", "INSURANCE_BINDER");
      await s.type("#task-name", "Harborline Insurance");
      await s.click("Create request", 2600);
      const body = await s.text();
      const code = (body.match(/invite_[A-Za-z0-9_-]{43}/) || [])[0] || null;
      const subject = (body.match(/sign in as ([A-Za-z0-9._@+-]+)/) || [])[1] || "";
      cp.code = code; cp.subject = subject;
      writeFileSync(CP_FILE, JSON.stringify(cp, null, 2));
      await s.shot(`${dir}/desktop.png`);
      return { status: code ? "passed" : "failed", note: code ? `One-request invitation issued for ${subject || "the counterparty"}; code never enters evidence` : "invitation not created", asserted: body.slice(0, 360), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(14, "Accept the counterparty invitation", async (dir) => {
    const s = await open("counterparty", 9713);
    try {
      const where = await acceptInvite(s, cp.code);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      await s.shot(`${dir}/mobile.png`, 390, 844);
      const ok = /evidence request|what to provide|binder/i.test(body);
      return { status: ok ? "passed" : "failed", url: where, note: ok ? "Counterparty sees only the assigned request, not the lender workspace" : "did not reach the task view", asserted: body.slice(0, 300), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { s.close(); }
  });

  await maybe(15, "Submit authorized evidence", async (dir) => {
    const s = await open("counterparty", 9714);
    try {
      await s.goto(`${APP}/app.html#/task`, 2000);
      await s.select('[name="binder_status"]', "Bound");
      await s.type('[name="coverage_amount_minor"]', "500000.00");
      await s.type('[name="annual_premium_minor"]', "1450.00");
      await s.type('[name="effective_date"]', "2026-12-01");
      await s.click("Submit evidence", 2800);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      const ok = /evidence accepted|submission receipt|validated/i.test(body);
      return { status: ok ? "passed" : "failed", note: ok ? "Binder accepted; the counterparty sees a receipt" : "submission not confirmed", asserted: body.slice(0, 480), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(16, "Return to the closer workspace", async (dir) => {
    const s = await open("closer", 9715);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}`, 2000);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: /case summary|SYN-/i.test(body) ? "passed" : "failed", note: "Closer sees the case after evidence arrived", asserted: body.slice(0, 300), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(17, "Prepare a correction from the server's preview", async (dir) => {
    const s = await open("closer", 9716);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}/findings`, 2000);
      await s.click("Re-run reconciliation", 3200).catch(() => {});
      await s.goto(`${APP}/app.html#/loans/${loanId}/corrections`, 2000);
      await s.click("Prepare correction", 1800);
      const preview = await dialogText(s);
      await s.shot(`${dir}/desktop.png`);
      await s.click("Submit proposal", 2800);
      const body = await s.text();
      const ok = /proposal|PENDING_REVIEW/i.test(body) && /(set_|amount_minor|ops)/i.test(preview);
      return { status: ok ? "passed" : "failed", note: ok ? "Proposal submitted with the server's suggested operations unchanged" : "proposal or preview missing", asserted: `${body.slice(0, 380)} | preview: ${preview.slice(0, 240)}`, captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(18, "Independent approver signed in", async (dir) => {
    const s = await open("approver", 9717);
    try {
      await s.goto(`${APP}/signin.html`, 1500);
      await s.type("#tenant_id", ORG);
      await s.type("#subject", "approver-account");
      await s.type("#passphrase", PASS);
      await s.click('#signin-form button[type="submit"]', 2600);
      await s.goto(`${APP}/app.html#/approvals`, 1800);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: /approval/i.test(body) ? "passed" : "failed", note: "Approver signed in; no loan-creation action on the approvals surface", asserted: body.slice(0, 340), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(19, "Inspect the proposal and supporting evidence", async (dir) => {
    const s = await open("approver", 9718);
    try {
      await s.goto(`${APP}/app.html#/approvals`, 2000);
      await s.click("[data-approve]", 1800);
      const modal = await dialogText(s);
      await s.shot(`${dir}/desktop.png`);
      await s.shot(`${dir}/mobile.png`, 390, 844);
      const ok = /CORRECTION|set_cure_credit|intent hash|version/i.test(modal);
      if (!ok) throw new Error(`dialog text: ${modal.slice(0, 200)}`);
      await s.click("[data-close]", 500);
      return { status: ok ? "passed" : "failed", note: ok ? "Approver sees the operations, version and intent hash before deciding" : "dialog lacked decision facts", asserted: modal.slice(0, 480), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { s.close(); }
  });

  await maybe(20, "Approve the correction, then confirm readiness", async (dir) => {
    const approver = await open("approver", 9731);
    let approved = false;
    try {
      await approver.goto(`${APP}/app.html#/approvals`, 2200);
      const queue = await approver.text();
      if (/data-approve/.test(await approver.evaluate("document.body.innerHTML"))) {
        await approver.click("[data-approve]", 1600);
        await approver.click("Approve", 3000);
        approved = /approved|nothing awaiting/i.test(await approver.text());
      } else {
        approved = /nothing awaiting/i.test(queue);
      }
      await approver.shot(`${dir}/desktop.png`, 1440, 900);
    } finally { approver.close(); }

    const closer = await open("closer", 9732);
    let proposed = false;
    try {
      await closer.goto(`${APP}/app.html#/loans/${loanId}/findings`, 2000);
      await closer.click("Re-run reconciliation", 3200).catch(() => {});
      await closer.goto(`${APP}/app.html#/loans/${loanId}/corrections`, 2200);
      const panel = await closer.text();
      if (/Propose ready/i.test(panel)) {
        await closer.click("Propose ready for external review", 2600);
        proposed = /confirmation|proposal/i.test(await closer.text());
      }
    } finally { closer.close(); }

    const second = await open("approver", 9733);
    try {
      await second.goto(`${APP}/app.html#/approvals`, 1800);
      if (/data-approve/.test(await second.evaluate("document.body.innerHTML"))) {
        await second.click("[data-approve]", 1400);
        await second.click("Approve", 2800);
      }
    } finally { second.close(); }

    const check = await open("closer", 9734);
    try {
      await check.goto(`${APP}/app.html#/loans/${loanId}`, 2400);
      const body = await check.text();
      await check.shot(`${dir}/desktop.png`, 1440, 900);
      await check.shot(`${dir}/mobile.png`, 390, 844);
      const ready = /Ready for external review/i.test(body);
      return { status: approved && ready ? "passed" : "failed", note: `Correction approved: ${approved}; readiness proposal sent: ${proposed}; case ${ready ? "Ready for external review" : "not yet ready"}`, asserted: body.slice(0, 500), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { check.close(); }
  });

  await maybe(21, "Verify the audit chain on screen", async (dir) => {
    const s = await open("closer", 9734);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}/history`, 2200);
      await s.click("Verify chain", 2600);
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: /chain verified/i.test(body) ? "passed" : "failed", note: /chain verified/i.test(body) ? "Audit chain verified on screen" : "verification did not report", asserted: body.slice(0, 460), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(22, "Sign out", async (dir) => {
    const s = await open("approver", 9735);
    try {
      await s.goto(`${APP}/app.html#/overview`, 1800);
      await s.click("[data-signout]", 800);
      await s.click("[data-confirm]", 2600);
      const where = await s.url();
      const body = await s.text();
      await s.shot(`${dir}/desktop.png`);
      return { status: /signin\.html/.test(where) ? "passed" : "failed", url: where, note: /signin\.html/.test(where) ? "Server revoked the session; page returned to sign-in" : "still signed in", asserted: body.slice(0, 240), captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(23, "Sign in again", async (dir) => {
    const s = await open("closer", 9736);
    try {
      await s.goto(`${APP}/signin.html`, 1500);
      await s.type("#tenant_id", ORG);
      await s.type("#subject", "closer-account");
      await s.type("#passphrase", PASS);
      await s.click('#signin-form button[type="submit"]', 2800);
      const where = await s.url();
      await s.shot(`${dir}/desktop.png`);
      return { status: where.includes("app.html") ? "passed" : "failed", url: where, note: where.includes("app.html") ? "Fresh sign-in accepted" : "sign-in did not open the workspace", captures: [`${dir}/desktop.png`] };
    } finally { s.close(); }
  });

  await maybe(24, "Confirm persisted loan state", async (dir) => {
    const s = await open("closer", 9737);
    try {
      await s.goto(`${APP}/app.html#/loans/${loanId}`, 2400);
      const body = await s.text();
      const html = await s.evaluate("document.body.innerHTML");
      await s.shot(`${dir}/desktop.png`, 1440, 900);
      await s.shot(`${dir}/mobile.png`, 390, 844);
      const ready = /Ready for external review/i.test(body);
      const release = /release_allowed<\/dt><dd>false/i.test(html) || /no funds are released/i.test(body);
      return { status: ready && release ? "passed" : "failed", note: `In a new browser session the case is ${ready ? "still Ready for external review" : "not ready"}; funding stays outside Verdict`, asserted: body.slice(0, 460), captures: [`${dir}/desktop.png`, `${dir}/mobile.png`] };
    } finally { s.close(); }
  });

  const passed = steps.filter((s) => s.status === "passed").length;
  writeFileSync(`${OUT}/summary.json`, JSON.stringify({ org: ORG, loanId, passed, total: 24, finishedAt: new Date().toISOString() }, null, 2));
  console.log(`\nRESULT ${passed}/24 passed; loan ${loanId}`);
}

run().catch((error) => {
  console.error("JOURNEY STOPPED:", error.message);
  const passed = steps.filter((s) => s.status === "passed").length;
  writeFileSync(`${OUT}/summary.json`, JSON.stringify({ org: ORG, loanId, passed, total: 24, stoppedBecause: error.message }, null, 2));
  process.exitCode = 1;
});
