// V02 self-test: drives the real DOM (clicks, typing, dialogs) and reports into
// <pre id="selftest">, which the capture script reads from --dump-dom.
const out = document.createElement("pre");
out.id = "selftest";
out.style.cssText = "position:fixed;left:-9999px;top:0";
document.body.append(out);
const lines = [];
const log = (name, ok, detail = "") => { lines.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " · " + detail : ""}`); out.textContent = lines.join("\n"); };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = () => document.body.textContent || "";
const go = async (hash, ms = 750) => { location.hash = hash; await wait(ms); };
const button = (pattern) => [...document.querySelectorAll("button")].find((node) => pattern.test(node.textContent));

async function run() {
  try {
    await wait(700);
    log("overview renders dashboard figures", /Cure held/.test(text()));

    // portfolio search filters the adapter
    await go("#/loans");
    const search = document.querySelector("#search");
    search.value = "Lindqvist";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(900);
    const rows = [...document.querySelectorAll("table.data tbody tr")].map((row) => row.textContent);
    log("search filters portfolio to one case", rows.length === 1 && /Lindqvist/.test(rows[0]), `${rows.length} row(s)`);

    // empty search result
    search.value = "no-such-case";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(900);
    log("empty search state explains what to do", /No case matches this search/.test(text()));

    // create-loan validation
    await go("#/loans/new");
    const form = [...document.querySelectorAll("form")].find((node) => /Create synthetic case/.test(node.textContent));
    for (const input of form.querySelectorAll("input")) {
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    form.requestSubmit();
    await wait(500);
    log("create-loan validation blocks an invalid form", /The case was not created/.test(text()) && /Reference must start with SYN-/.test(text()));

    // approval: proposer disabled, approver succeeds
    await go("#/loans/SYN-2026-0142/approval", 900);
    const first = button(/Approve as independent/);
    log("approval disabled for the proposer", Boolean(first && first.disabled));
    const role = document.querySelector("#role");
    role.value = "approver";
    role.dispatchEvent(new Event("change"));
    await wait(1100);
    const second = button(/Approve as independent/);
    log("approval enabled for a different principal", Boolean(second && !second.disabled));
    second.click();
    await wait(1000);
    log("independent approval recorded", /Independent approval recorded/.test(text()));
    log("release stays false after approval", /release_allowed false/.test(text()));

    // permission restriction for auditor
    const role2 = document.querySelector("#role");
    role2.value = "auditor";
    role2.dispatchEvent(new Event("change"));
    await wait(900);
    await go("#/loans/SYN-2026-0142/proposal", 1100);
    log("auditor is refused the correction editor", /cannot open/.test(text()));

    // restore closer, upload failure with armed fault
    const role3 = document.querySelector("#role");
    role3.value = "closer";
    role3.dispatchEvent(new Event("change"));
    await wait(900);
    window.__v02Simulate.processingFailure = true;
    await go("#/loans/SYN-2026-0142/upload", 1100);
    const fixtureButton = button(/Use a synthetic fixture file/);
    log("upload screen opened for the closer", Boolean(fixtureButton));
    if (!fixtureButton) throw new Error("upload screen did not open for the closer");
    fixtureButton.click();
    await wait(1400);
    log("processing failure is explained, nothing applied", /Extraction failed/.test(text()));
    window.__v02Simulate.processingFailure = false;

    // upload success path on the CD-processing case
    await go("#/loans/SYN-2026-0203/upload", 1100);
    button(/Use a synthetic fixture file/).click();
    await wait(1500);
    log("closing disclosure applied and version reported", /Closing Disclosure applied/.test(text()));

    // audit verification
    await go("#/loans/SYN-2026-0142/audit", 900);
    button(/Verify chain/).click();
    await wait(900);
    log("audit chain verifies", /Chain verified/.test(text()));

    // agent unknown outcome
    window.__v02Simulate.agentUnknown = true;
    await go("#/loans/SYN-2026-0142/agent", 900);
    button(/Start bounded run/).click();
    await wait(1200);
    log("unknown agent outcome is surfaced with recovery", /INVOCATION_OUTCOME_UNKNOWN/.test(text()) && /before authorizing another write/.test(text()));
    window.__v02Simulate.agentUnknown = false;

    // dialog focus trap
    await go("#/loans/SYN-2026-0142/tasks", 900);
    button(/Request counterparty evidence/).click();
    await wait(500);
    const dialog = document.querySelector("dialog[open]");
    log("dialog opens and traps focus inside", Boolean(dialog && dialog.contains(document.activeElement)));
    // A real Escape keypress surfaces as a cancel event on <dialog>; dispatch that
    // rather than a synthetic keydown, which the browser does not convert.
    document.querySelector("dialog[open]").dispatchEvent(new Event("cancel", { cancelable: true }));
    await wait(300);
    log("dialog closes on cancel (Escape)", !document.querySelector("dialog[open]"));

    // expired session
    window.__v02Simulate.sessionExpired = true;
    await go("#/overview", 900);
    log("expired session asks to sign in again", /session expired/i.test(text()) && /Sign in again/.test(text()));
    window.__v02Simulate.sessionExpired = false;

    // stale proposal: a proposal pinned one version behind the case
    window.__v02Simulate.staleProposal = true;
    await go("#/loans/SYN-2026-0188/proposal", 1000);
    const staleForm = [...document.querySelectorAll("form")].find((node) => /Create proposal/.test(node.textContent));
    staleForm.requestSubmit();
    await wait(1000);
    // Re-enter the screen: the stale banner is computed from the stored proposal
    // and the case version at draw time.
    location.hash = "#/loans/SYN-2026-0188";
    await wait(700);
    location.hash = "#/loans/SYN-2026-0188/proposal";
    await wait(1000);
    log("stale proposal is labelled and explainable", /proposal is stale/i.test(text()));
    window.__v02Simulate.staleProposal = false;

    // concurrency conflict on proposal submit
    await go("#/loans/SYN-2026-0142/proposal", 900);
    window.__v02Simulate.conflict = true;
    const proposalForm = [...document.querySelectorAll("form")].find((node) => /Create proposal/.test(node.textContent));
    proposalForm.requestSubmit();
    await wait(1000);
    log("concurrent version conflict is reported as 409", /409|concurrent version conflict/i.test(text()));
    window.__v02Simulate.conflict = false;
  } catch (error) {
    log("self-test crashed", false, `${error.name}: ${error.message}`);
  } finally {
    const passed = lines.filter((line) => line.startsWith("PASS")).length;
    document.documentElement.dataset.selftest = `${passed}/${lines.length}`;
  }
}

run();
