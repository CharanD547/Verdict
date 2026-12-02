import { createInstrumentController } from "./three-scene.js";

const scrubInput = document.getElementById("timelineScrub");
const timecodeEl = document.getElementById("timecode");
const btnPause = document.getElementById("btnPause");
const btnReplay = document.getElementById("btnReplay");
const btnSkipHold = document.getElementById("btnSkipHold");

const beatButtons = Array.from(document.querySelectorAll("button[data-beat]"));
const macroButtons = Array.from(document.querySelectorAll("button[data-macro]"));

const workspaceEl = document.getElementById("workspace");
const plateButtons = Array.from(document.querySelectorAll("button.plate-btn[data-plate]"));
const attestCheck = document.getElementById("humanAttestCheck");
const btnApprove = document.getElementById("btnContractApprove");
const btnReject = document.getElementById("btnContractReject");
const btnReset = document.getElementById("btnResetReview");
const gateStatusEl = document.getElementById("gateStatusValue");
const gateReceiptEl = document.getElementById("gateReceipt");
const mastheadAuthBadge = document.getElementById("mastheadAuthBadge");

let reviewDecision = "PENDING_REVIEW";

function syncUI(state) {
  if (scrubInput) {
    scrubInput.value = state.time.toFixed(2);
  }
  if (timecodeEl) {
    timecodeEl.textContent = `${state.time.toFixed(1).padStart(4, "0")}s / 12.0s`;
  }
  if (btnPause) {
    btnPause.textContent = state.playing ? "Pause" : "Play";
    btnPause.setAttribute("aria-pressed", state.playing ? "false" : "true");
  }
  beatButtons.forEach((btn) => {
    const isCurrent = Number(btn.dataset.beat) === state.beat;
    btn.setAttribute("aria-pressed", isCurrent ? "true" : "false");
  });
  macroButtons.forEach((btn) => {
    const isCurrent = btn.dataset.macro === state.activeMacro;
    btn.setAttribute("aria-pressed", isCurrent ? "true" : "false");
  });
}

const sceneCtrl = createInstrumentController({
  onStateChange: syncUI
});

// Safe delegated click handling scoped strictly to interactive buttons
document.addEventListener("click", (e) => {
  const beatBtn = e.target.closest("button[data-beat]");
  if (beatBtn) {
    sceneCtrl.jumpToBeat(Number(beatBtn.dataset.beat), true);
    return;
  }

  const macroBtn = e.target.closest("button[data-macro]");
  if (macroBtn) {
    const nextMacro = macroBtn.dataset.macro;
    const currentlyActive = macroBtn.getAttribute("aria-pressed") === "true";
    sceneCtrl.setMacro(currentlyActive ? null : nextMacro, true);
    if (!currentlyActive && window.innerWidth >= 900) {
      document.getElementById("hero")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return;
  }

  const plateBtn = e.target.closest("button.plate-btn[data-plate]");
  if (plateBtn && workspaceEl) {
    const plate = plateBtn.dataset.plate;
    workspaceEl.setAttribute("data-plate", plate);
    plateButtons.forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.plate === plate ? "true" : "false");
    });
  }
});

scrubInput?.addEventListener("input", () => {
  sceneCtrl.setScrub(scrubInput.value);
});

btnPause?.addEventListener("click", () => {
  sceneCtrl.togglePlay();
});

btnReplay?.addEventListener("click", () => {
  sceneCtrl.replay();
});

btnSkipHold?.addEventListener("click", () => {
  sceneCtrl.hold();
});

// Keyboard accessibility and fast engineering navigation
document.addEventListener("keydown", (e) => {
  const tag = (e.target?.tagName || "").toLowerCase();
  const isFormControl = tag === "input" || tag === "textarea" || tag === "select";

  if (e.key === "Escape") {
    sceneCtrl.pause();
    return;
  }

  if (isFormControl && e.target !== scrubInput) return;

  if (["1", "2", "3", "4"].includes(e.key)) {
    e.preventDefault();
    sceneCtrl.jumpToBeat(Number(e.key), true);
    return;
  }

  if (e.key === "r" || e.key === "R") {
    e.preventDefault();
    sceneCtrl.replay();
    return;
  }

  if (e.key === "h" || e.key === "H") {
    e.preventDefault();
    sceneCtrl.hold();
    return;
  }

  if (e.code === "Space" && !isFormControl && tag !== "button" && tag !== "a") {
    e.preventDefault();
    sceneCtrl.togglePlay();
  }
});

// Independent Human Authorization Gate state machine
function syncGateControls() {
  const attested = Boolean(attestCheck?.checked);
  const resolved = reviewDecision !== "PENDING_REVIEW";
  if (btnApprove) btnApprove.disabled = !attested || resolved;
  if (btnReject) btnReject.disabled = !attested || resolved;
  if (gateStatusEl) gateStatusEl.textContent = reviewDecision;

  if (mastheadAuthBadge) {
    mastheadAuthBadge.textContent =
      reviewDecision === "PENDING_REVIEW" ? "HUMAN AUTH REQUIRED" : `GATE: ${reviewDecision}`;
  }
}

attestCheck?.addEventListener("change", syncGateControls);

btnApprove?.addEventListener("click", () => {
  if (!attestCheck?.checked) return;
  reviewDecision = "ATTESTED_CURE_HOLD";
  syncGateControls();
  if (gateReceiptEl) {
    gateReceiptEl.textContent =
      "STATUS: ATTESTED_CURE_HOLD · M-495 human audit receipt recorded (+$615.00 TRID cure; -$495.00 FC separate) · release_allowed=false · FUNDING: NEVER AVAILABLE.";
  }
});

btnReject?.addEventListener("click", () => {
  if (!attestCheck?.checked) return;
  reviewDecision = "ESCALATED_HOLD";
  syncGateControls();
  if (gateReceiptEl) {
    gateReceiptEl.textContent =
      "STATUS: ESCALATED_HOLD · M-495 held for compliance officer remediation · release_allowed=false · FUNDING: NEVER AVAILABLE.";
  }
});

btnReset?.addEventListener("click", () => {
  reviewDecision = "PENDING_REVIEW";
  if (attestCheck) attestCheck.checked = false;
  syncGateControls();
  if (gateReceiptEl) {
    gateReceiptEl.textContent =
      "STATUS: PENDING_REVIEW · HUMAN AUTH REQUIRED · release_allowed=false · FUNDING: NEVER AVAILABLE.";
  }
});

syncGateControls();
syncUI(sceneCtrl.getState());
