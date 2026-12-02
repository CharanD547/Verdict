(() => {
  "use strict";

  const body = document.body;
  const statusEl = document.getElementById("motionStatus");
  const pauseBtn = document.getElementById("btnPause");
  const replayBtn = document.getElementById("btnReplay");
  const workspace = document.getElementById("workspace");
  const gateBadge = document.getElementById("gateStatusBadge");
  const gateReceipt = document.getElementById("gateReceipt");
  const attestCheck = document.getElementById("humanAttestCheck");
  const approveBtn = document.getElementById("btnStageApprove");
  const returnBtn = document.getElementById("btnStageReturn");
  const resetBtn = document.getElementById("btnResetReview");

  const BEAT_META = {
    1: "Beat 01 · 01_Converge: Lender CD (+$495), Title (+$120), and Hazard sleds slide radially inward along steel rails.",
    2: "Beat 02 · 02_Align_Check: Arbiter gear indexes $615.00 held cure separate from $495.00 FC understatement (APR 7.1163% → 7.1288%).",
    3: "Beat 03 · 03_Arrest_Drop: Anodized crimson Arm_04_ComplianceArbiter_StopGate drops onto the stop block, physically halting release.",
    4: "Beat 04 · 04_Human_Gate_Hold: Settled deterministic hold. Independent human review required; funding remains NEVER AVAILABLE.",
  };

  const STAGE_NODE_READOUT = {
    1: "Arm_01..03 Carriages → Converging Lender (+$495) + Title (+$120) + Hazard",
    2: "MainRingGear + CentralPinion → Indexing $615 Cure · Sep $495 FC · 7.1163→7.1288%",
    3: "Arm_04_ComplianceArbiter_StopGate → Dropped & HELD · No Release",
    4: "Chamber_HumanGate · Deadbolt_FundingLock → Settled Hold · Funding Severed",
  };
  const stageNodeEl = document.getElementById("stageNodeCaption");

  let isPlaying = false;
  let reviewDecision = "PENDING_REVIEW";

  function announce(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function syncBeatUI(beatNum) {
    const val = String(beatNum);
    body.dataset.beat = val;
    document.querySelectorAll("[data-beat]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.beat === val));
    });
    if (stageNodeEl && STAGE_NODE_READOUT[beatNum]) {
      stageNodeEl.textContent = STAGE_NODE_READOUT[beatNum];
    }
    if (BEAT_META[beatNum]) announce(BEAT_META[beatNum]);
  }

  document.querySelectorAll(".plate-btn[data-plate]").forEach((plateBtn) => {
    plateBtn.addEventListener("click", () => {
      if (!workspace) return;
      const mode = plateBtn.dataset.plate;
      workspace.dataset.plate = mode;
      document.querySelectorAll(".plate-btn[data-plate]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn === plateBtn));
      });
    });
  });

  document.addEventListener("click", (e) => {
    const beatBtn = e.target.closest("[data-beat]");
    if (beatBtn) {
      const n = Number(beatBtn.dataset.beat) || 1;
      syncBeatUI(n);
      window.dispatchEvent(new CustomEvent("rescue:beat", { detail: { beat: n } }));
      return;
    }
  });

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("rescue:pause-toggle"));
    });
  }

  if (replayBtn) {
    replayBtn.addEventListener("click", () => {
      syncBeatUI(1);
      window.dispatchEvent(new CustomEvent("rescue:replay"));
    });
  }

  window.addEventListener("rescue:beat-sync", (e) => {
    if (e.detail && e.detail.beat) syncBeatUI(e.detail.beat);
  });

  window.addEventListener("rescue:play-state", (e) => {
    isPlaying = Boolean(e.detail && e.detail.playing);
    if (pauseBtn) {
      pauseBtn.textContent = isPlaying ? "Pause" : "Play";
      pauseBtn.setAttribute("aria-pressed", String(isPlaying));
    }
  });

  // Synthetic Independent Human Review Controls (zero auto-release or funding)
  function updateGateControls() {
    const attested = Boolean(attestCheck && attestCheck.checked);
    if (approveBtn) approveBtn.disabled = !attested;
    if (returnBtn) returnBtn.disabled = !attested;
  }

  function setReviewState(state, message) {
    reviewDecision = state;
    if (gateBadge) {
      gateBadge.textContent = `${state} · HELD`;
      gateBadge.classList.toggle("approved", state === "STAGED_APPROVE_RECORD");
      gateBadge.classList.toggle("returned", state === "RETURNED_FOR_CORRECTION");
    }
    if (gateReceipt) gateReceipt.textContent = message;
  }

  if (attestCheck) {
    attestCheck.addEventListener("change", updateGateControls);
  }
  if (approveBtn) {
    approveBtn.addEventListener("click", () => {
      setReviewState(
        "STAGED_APPROVE_RECORD",
        "Synthetic review recorded: APPROVE_RE_DISCLOSURE (release_allowed=false; funding_available=false; no backend mutation)."
      );
    });
  }
  if (returnBtn) {
    returnBtn.addEventListener("click", () => {
      setReviewState(
        "RETURNED_FOR_CORRECTION",
        "Synthetic review recorded: RETURN_FOR_CORRECTION (Box A $495 + 10% $120 + separate $495 FC hold retained; no funding)."
      );
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (attestCheck) attestCheck.checked = false;
      updateGateControls();
      setReviewState(
        "PENDING_REVIEW",
        "Awaiting independent human review. Proposal is not approval; funding is never available."
      );
    });
  }

  updateGateControls();
  const qParams = new URLSearchParams(location.search);
  const qBeat = Number(qParams.get("beat"));
  const initialBeat = qBeat >= 1 && qBeat <= 4 ? qBeat : (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 4 : 1);
  syncBeatUI(initialBeat);
  if (qParams.get("plate") === "dark" && workspace) {
    workspace.dataset.plate = "dark";
    document.querySelectorAll(".plate-btn[data-plate]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.plate === "dark"));
    });
  }
  if (qParams.get("staged") === "1") {
    if (attestCheck) { attestCheck.checked = true; updateGateControls(); }
    if (approveBtn) approveBtn.click();
  }
  if (qParams.get("scroll") === "workspace" && workspace) {
    requestAnimationFrame(() => workspace.scrollIntoView({ behavior: "instant", block: "start" }));
  }

  if (qParams.get("audit") === "1") {
    let auditDone = false;
    const heartbeat = setInterval(() => {
      if (auditDone) clearInterval(heartbeat);
    }, 80);
    const emitAudit = () => {
      if (auditDone) return;
      auditDone = true;
      clearInterval(heartbeat);
      const de = document.documentElement;
      const imgs = [...document.querySelectorAll("img")].map((i) => ({
        src: i.getAttribute("src"), hidden: i.hidden, complete: i.complete, nw: i.naturalWidth,
      }));
      const brokenImgs = imgs.filter((i) => !i.hidden && (!i.complete || i.nw === 0));
      const controls = [...document.querySelectorAll("a[href], button, input, summary")].filter((el) => {
        const s = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return !el.hidden && s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
      });
      const smallTargets = controls.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height < 44 || r.width < 44;
      }).map((el) => ({
        tag: el.tagName, text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40),
        w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height),
      }));

      window.dispatchEvent(new CustomEvent("rescue:seek", { detail: { progress: 0.0 } }));
      const m_0000 = window.__rescue3dMetrics ? window.__rescue3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rescue:seek", { detail: { progress: 0.24 } }));
      const m_1500 = window.__rescue3dMetrics ? window.__rescue3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rescue:seek", { detail: { progress: 0.54 } }));
      const m_3500 = window.__rescue3dMetrics ? window.__rescue3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rescue:seek", { detail: { progress: 0.80 } }));
      const m_5100 = window.__rescue3dMetrics ? window.__rescue3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rescue:seek", { detail: { progress: 1.00 } }));
      const m_6400 = window.__rescue3dMetrics ? window.__rescue3dMetrics() : null;

      document.querySelector('.plate-btn[data-plate="dark"]')?.click();
      const plateAfter = workspace?.dataset.plate;
      const approveBefore = approveBtn?.disabled;
      if (attestCheck) attestCheck.click();
      const approveAfter = approveBtn?.disabled;
      approveBtn?.click();
      const badgeAfter = gateBadge?.textContent;

      let out = document.getElementById("auditOut");
      if (!out) {
        out = document.createElement("pre");
        out.id = "auditOut";
        out.hidden = true;
        document.body.appendChild(out);
      }
      out.textContent = JSON.stringify({
        innerWidth: window.innerWidth,
        scrollWidth: de.scrollWidth,
        overflow: de.scrollWidth > window.innerWidth,
        ready: window.__rescue3dReady,
        clips: window.__rescue3dClips,
        renders: window.__rescue3dRenderCount,
        brokenImgs,
        controlCount: controls.length,
        smallTargets,
        motionMetrics: { m_0000, m_1500, m_3500, m_5100, m_6400 },
        plateAfter, approveBefore, approveAfter, badgeAfter,
      }, null, 2);
    };
    if (window.__rescue3dReady) emitAudit();
    else window.addEventListener("rescue:ready", emitAudit, { once: true });
  }
})();
