// Kanban, vanilla JS. Pattern-inspired by Cult UI's Kanban Board (MIT); no code copied (it is React/Tailwind/dnd-kit).
// Columns: Awaiting evidence | Held | Review ready | Ready for external review. Native drag-and-drop + keyboard buttons.
import * as store from "../store.js";
import { esc } from "../money.js";
import { stateMark } from "../marks.js";
import { pageHead } from "../ui.js";

const COL_STATE = { awaiting_evidence: "awaiting_evidence", held: "awaiting_authorization", review_ready: "proposed", ready_for_external_review: "authorized" };
let message = "";

export function render(root) {
  const ts = store.tasks();
  root.innerHTML = `${pageHead({ kicker: "Tasks · board", title: "Held → Review ready → Ready for external review.",
    dek: "Drag a card or use the arrow buttons. Ready for external review is the highest state there is; nothing here releases a loan." })}
    <p class="sub" id="board-msg" role="status" aria-live="polite">${esc(message)}</p>
    <div class="board" role="group" aria-label="Task board">
    ${store.COLUMNS.map((col, ci) => { const cards = ts.filter((t) => t.column === col);
      return `<section class="bcol" data-col="${col}" aria-labelledby="h-${col}">
        <header class="bcol-head"><h2 id="h-${col}" class="label">${store.COLUMN_LABEL[col]}</h2><span class="count fig" aria-label="${cards.length} cards">${cards.length}</span></header>
        <ul class="bcards" data-drop="${col}">${cards.map((t) => `<li class="bcard" draggable="true" data-id="${t.id}">
          <p class="slug">${t.id} · ${t.loan_id}</p><p class="bcard-t">${esc(t.title)}</p>
          <div class="bcard-foot">${stateMark(store.loanState(store.loanById(t.loan_id)))}
            <span class="bmove"><button class="btn mv" type="button" data-id="${t.id}" data-dir="-1" aria-label="Move ${t.id} left" ${ci === 0 ? "disabled" : ""}>←</button>
            <button class="btn mv" type="button" data-id="${t.id}" data-dir="1" aria-label="Move ${t.id} right" ${ci === store.COLUMNS.length - 1 ? "disabled" : ""}>→</button></span></div></li>`).join("")
          || `<li class="bempty">${col === "ready_for_external_review" ? "None yet. Needs an authorized proposal and a separate human step." : "Empty."}</li>`}</ul></section>`; }).join("")}
    </div>`;
  const move = (id, col) => { const r = store.moveTask(id, col); message = r.ok ? "" : r.reason; if (!r.ok) { const m = root.querySelector("#board-msg"); m.textContent = message; m.classList.add("neg", "strong"); } };
  root.querySelectorAll(".mv").forEach((b) => b.addEventListener("click", () => {
    const t = store.tasks().find((x) => x.id === b.dataset.id); const i = store.COLUMNS.indexOf(t.column) + Number(b.dataset.dir); move(t.id, store.COLUMNS[i]); }));
  root.querySelectorAll(".bcard").forEach((c) => c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", c.dataset.id); e.dataTransfer.effectAllowed = "move"; }));
  root.querySelectorAll("[data-drop]").forEach((z) => {
    z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("over"); });
    z.addEventListener("dragleave", () => z.classList.remove("over"));
    z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("over"); move(e.dataTransfer.getData("text/plain"), z.dataset.drop); });
  });
}
