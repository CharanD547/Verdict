"""One-off refactor: split app.js into modules, preserving function bodies verbatim.

Reads frontend/lab/r7/app.js, writes core/viewport.js, core/ui.js, core/permissions.js,
core/screens/*.js, core/shell.js, and reduces app.js to bootstrap code.
"""
from __future__ import annotations

import pathlib
import re

ROOT = pathlib.Path("frontend/lab/r7")
source = (ROOT / "_legacy-app.js.txt").read_text(encoding="utf-8")
lines = source.splitlines()


def find_block(name: str) -> tuple[int, int]:
    """Return (start, end) line indexes of a top-level function/const block."""
    patterns = [rf"^(?:async )?function {re.escape(name)}\(", rf"^const {re.escape(name)}\b", rf"^let {re.escape(name)}\b"]
    start = None
    for index, line in enumerate(lines):
        if any(re.match(p, line) for p in patterns):
            start = index
            break
    if start is None:
        raise SystemExit(f"block not found: {name}")
    # Single-line declarations (arrow consts, one-line lets) balance on their own line.
    first = lines[start]
    if first.count("{") == first.count("}") and first.rstrip().endswith((";", "}")):
        return start, start
    # Otherwise a top-level block ends at the first line that begins with a
    # closing brace or bracket in column 0. Counting braces per line is unreliable here
    # because array elements are themselves balanced object literals.
    for index in range(start + 1, len(lines)):
        if re.match(r"^[}\]]", lines[index]):
            return start, index
    raise SystemExit(f"unterminated block: {name}")


def take(names: list[str]) -> str:
    chunks = []
    for name in names:
        a, b = find_block(name)
        chunks.append("\n".join(lines[a:b + 1]))
    return "\n\n".join(chunks)


def write(rel: str, header: str, body: str) -> None:
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    if rel.startswith("core/screens") or rel in ("core/ui.js", "core/shell.js"):
        body = body.replace("view.innerHTML", "viewport.innerHTML")
        body = body.replace("wireTabs(view,", "wireTabs(viewport,")
        body = body.replace("wireTabs(view)", "wireTabs(viewport)")
    text = header.rstrip() + "\n\n" + body.strip() + "\n"
    path.write_text(text, encoding="utf-8")
    print(f"{rel}: {len(text.splitlines())} lines")


SCREEN_HEADER = """import { api, ApiError, key } from "../api.js";
import { store, saveDraft, clearDraft, applyTheme, applySystem, signOut } from "../state.js";
import {
  esc, qs, qsa, badge, spinner, skeleton, empty, field, select, toast, openDialog,
  tabs, wireTabs, errorPanel,
} from "../components.js";
import {
  money, percent, shortDate, dateTime, ago, titleCase, readinessLabel, toMinor, dollarsInput,
} from "../format.js";
import { viewport } from "../viewport.js";
import { wireRetry, updateCounts } from "../ui.js";
import { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan } from "../permissions.js";"""

# ── shared modules ───────────────────────────────────────────────────────
viewport = '''let node = null;

export function attachViewport(element) {
  node = element;
}

/** The routed content area, shared by every screen module. */
export const viewport = {
  get innerHTML() { return node.innerHTML; },
  set innerHTML(value) { node.innerHTML = value; },
  querySelector: (selector) => node.querySelector(selector),
  querySelectorAll: (selector) => node.querySelectorAll(selector),
  setAttribute: (name, value) => node.setAttribute(name, value),
};'''
write("core/viewport.js", "/* Shared handle on the routed content area. */", viewport)

ui = """import { api } from "./api.js";
import { qs, qsa } from "./components.js";
""" + take(["wireRetry", "updateCounts"]).replace("view", "viewport") + "\n\nexport { wireRetry, updateCounts };"
write("core/ui.js", "/* Small cross-screen helpers that do not belong to one screen. */", ui)

perms = "import { store } from \"./state.js\";\n\n" + take([
    "role", "actions", "can", "canLoans", "canTasks", "canApprovals", "canAudit", "canOrg",
    "canCreateLoan", "primaryLoanAction", "destinations",
]) + "\n\nexport { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan, primaryLoanAction, destinations };"
write("core/permissions.js", "/* Server-reported permissions, expressed once. */", perms)

# ── screens ──────────────────────────────────────────────────────────────
overview = take(["viewOverview", "viewOrganizationOverview", "roleFirstScreen"])
write("core/screens/overview.js", SCREEN_HEADER, overview + "\n\nexport { viewOverview, viewOrganizationOverview, roleFirstScreen };")

loans = take(["loanQuery", "viewLoans", "loadLoanResults"])
write("core/screens/loans.js", SCREEN_HEADER, loans + "\n\nexport { viewLoans, loadLoanResults, loanQuery };")

wizard = take([
    "LE_FEE_TEMPLATE", "wizard", "viewLoanNew", "setStep", "fieldError", "numberField",
    "renderWizardStep", "validateStep1", "validateStep2", "runReconciliation",
])
write("core/screens/loan-new.js", SCREEN_HEADER, wizard + "\n\nexport { viewLoanNew };")

loan = take([
    "LOAN_TABS", "viewLoan", "nextActionCard", "loanPanel", "summaryPanel", "documentsPanel",
    "findingsPanel", "requestsPanel", "wireRequests", "correctionsPanel", "wireCorrections",
    "historyPanel", "wireAudit",
])
write("core/screens/loan.js", SCREEN_HEADER, loan + "\n\nexport { viewLoan, wireAudit };")

write("core/screens/tasks.js", SCREEN_HEADER, take(["viewTasks"]) + "\n\nexport { viewTasks };")
write("core/screens/approvals.js", SCREEN_HEADER, take(["viewApprovals"]) + "\n\nexport { viewApprovals };")
activity = take(["viewActivity"]) + "\n\nimport { wireAudit } from \"./loan.js\";"
write("core/screens/activity.js", SCREEN_HEADER, activity + "\n\nexport { viewActivity };")
write("core/screens/settings.js", SCREEN_HEADER, take(["viewSettings"]) + "\n\nexport { viewSettings };")

# ── shell ────────────────────────────────────────────────────────────────
shell_header = """import { loadSession, store, systemFromUrl, themeFromUrl, applySystem, applyTheme, signOut } from "./state.js";
import { qs, qsa, esc, openDialog, errorPanel, titleCase } from "./components.js";
import { destinations } from "./permissions.js";
import { attachViewport, viewport } from "./viewport.js";
import { wireRetry, updateCounts } from "./ui.js";
import { viewOverview } from "./screens/overview.js";
import { viewLoans } from "./screens/loans.js";
import { viewLoanNew } from "./screens/loan-new.js";
import { viewLoan } from "./screens/loan.js";
import { viewTasks } from "./screens/tasks.js";
import { viewApprovals } from "./screens/approvals.js";
import { viewActivity } from "./screens/activity.js";
import { viewSettings } from "./screens/settings.js";"""
shell_body = take(["modeChip", "shell", "mountShell", "parseRoute", "route", "boot"])
shell_body = shell_body.replace("view = qs(\"#view\");", "attachViewport(qs(\"#view\"));")
shell_body = shell_body.replace("view.innerHTML", "viewport.innerHTML")
shell_body = shell_body.replace("if (view)", "if (document.querySelector(\"#view\"))")
shell_body = shell_body.replace("wiring", "wiring")
write("core/shell.js", shell_header, shell_body + "\n\nexport { boot };")

# ── app.js becomes a bootstrap ───────────────────────────────────────────
app = '''import { boot } from "./core/shell.js";
import { esc } from "./core/components.js";

boot().catch((error) => {
  console.error(error);
  document.body.innerHTML = `<main class="main"><div class="notice notice--danger"><h3>The workspace failed to start</h3><p>${esc(error.message)}</p></div></main>`;
});
'''
(ROOT / "app.js").write_text(app, encoding="utf-8")
print(f"app.js: {len(app.splitlines())} lines (was {len(lines)})")
