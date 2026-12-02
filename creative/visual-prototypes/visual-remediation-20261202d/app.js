(() => {
  "use strict";

  document.documentElement.classList.remove("no-js");
  document.documentElement.classList.add("js");

  const body = document.body;
  const statusEl = document.getElementById("motionStatus");
  const stageNodeEl = document.getElementById("stageNodeCaption");
  const pauseBtn = document.getElementById("btnPause");
  const replayBtn = document.getElementById("btnReplay");
  const skipBtn = document.getElementById("btnSkipHold");
  const workspace = document.getElementById("workspace");
  const gateBadge = document.getElementById("gateStatusBadge");
  const gateReceipt = document.getElementById("gateReceipt");
  const attestCheck = document.getElementById("humanAttestCheck");
  const approveBtn = document.getElementById("btnContractApprove");
  const rejectBtn = document.getElementById("btnContractReject");
  const resetBtn = document.getElementById("btnResetReview");

  const BEAT_META = {
    1: "Beat 01 · 01_Converge: Arm_01..03 radial carriages glide inward cleanly.",
    2: "Beat 02 · 02_Align_Check: MainRingGear & CentralPinion index $615 cure separately from $495 FC (APR 7.1163% → 7.1288%).",
    3: "Beat 03 · 03_Arrest_Drop: Arm_04_ComplianceArbiter_StopGate drops onto the datum stop; no release.",
    4: "Beat 04 · 04_Human_Gate_Hold: Settled hold; PENDING_REVIEW requires separate independent authorization; funding NEVER AVAILABLE.",
  };

  const STAGE_NODE_READOUT = {
    1: "Arm_01..03 Carriages → Converging Lender (+$495) + Title (+$120) + Hazard",
    2: "MainRingGear + CentralPinion → Indexing $615 Cure · Sep $495 FC · 7.1163→7.1288%",
    3: "Arm_04_ComplianceArbiter_StopGate → Dropped & HELD · No Release",
    4: "Chamber_HumanGate · Deadbolt_FundingLock → Settled Hold · Funding Severed",
  };

  let isPlaying = false;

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

  function clearMacroPressed() {
    document.querySelectorAll(".macro-btn[data-macro]").forEach((b) => b.setAttribute("aria-pressed", "false"));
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

  document.querySelectorAll(".macro-btn[data-macro]").forEach((macroBtn) => {
    macroBtn.addEventListener("click", () => {
      const m = macroBtn.dataset.macro || "";
      document.querySelectorAll(".macro-btn[data-macro]").forEach((b) => b.setAttribute("aria-pressed", String(b === macroBtn)));
      window.dispatchEvent(new CustomEvent("rem:macro", { detail: { macro: m } }));
    });
  });

  document.addEventListener("click", (e) => {
    const beatBtn = e.target.closest("button[data-beat]");
    if (beatBtn) {
      clearMacroPressed();
      const n = Number(beatBtn.dataset.beat) || 1;
      syncBeatUI(n);
      window.dispatchEvent(new CustomEvent("rem:beat", { detail: { beat: n } }));
    }
  });

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("rem:pause-toggle"));
    });
  }

  if (replayBtn) {
    replayBtn.addEventListener("click", () => {
      clearMacroPressed();
      syncBeatUI(1);
      window.dispatchEvent(new CustomEvent("rem:replay"));
    });
  }

  if (skipBtn) {
    skipBtn.addEventListener("click", () => {
      clearMacroPressed();
      syncBeatUI(4);
      window.dispatchEvent(new CustomEvent("rem:beat", { detail: { beat: 4 } }));
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      window.dispatchEvent(new CustomEvent("rem:pause"));
      announce("Motion paused via Escape. Funding remains never available.");
    }
  });

  window.addEventListener("rem:beat-sync", (e) => {
    if (e.detail && e.detail.beat) syncBeatUI(e.detail.beat);
  });

  window.addEventListener("rem:play-state", (e) => {
    isPlaying = Boolean(e.detail && e.detail.playing);
    if (pauseBtn) {
      pauseBtn.textContent = isPlaying ? "Pause" : "Play";
      pauseBtn.setAttribute("aria-pressed", String(isPlaying));
    }
  });

  // FRMS Contract Preview Controls (No fake approval or backend connection)
  function updateGateControls() {
    const attested = Boolean(attestCheck && attestCheck.checked);
    if (approveBtn) approveBtn.disabled = !attested;
    if (rejectBtn) rejectBtn.disabled = !attested;
  }

  function setContractPreview(decision, cls, msg) {
    if (gateBadge) {
      gateBadge.textContent = `PENDING_REVIEW · ${decision}`;
      gateBadge.classList.remove("preview-approve", "preview-reject");
      if (cls) gateBadge.classList.add(cls);
    }
    if (gateReceipt) gateReceipt.textContent = msg;
  }

  if (attestCheck) attestCheck.addEventListener("change", updateGateControls);
  if (approveBtn) {
    approveBtn.addEventListener("click", () => {
      setContractPreview(
        "PREVIEW APPROVE CONTRACT",
        "preview-approve",
        "FRMS contract preview: decision=APPROVE requires separate independent server actor (expected_version=null; intent_hash=null; idempotency_key=null; release_allowed=false; not connected to backend)."
      );
    });
  }
  if (rejectBtn) {
    rejectBtn.addEventListener("click", () => {
      setContractPreview(
        "PREVIEW REJECT CONTRACT",
        "preview-reject",
        "FRMS contract preview: decision=REJECT holds M-495 ($615 cure; separate $495 FC; APR 7.1163%→7.1288%; release_allowed=false; no backend mutation)."
      );
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (attestCheck) attestCheck.checked = false;
      updateGateControls();
      setContractPreview(
        "HELD",
        "",
        "PENDING_REVIEW. Proposal is not approval; expected_version / intent_hash / Idempotency-Key belong to FRMS server execution; funding NEVER AVAILABLE."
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
    const heartbeat = setInterval(() => { if (auditDone) clearInterval(heartbeat); }, 80);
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

      window.dispatchEvent(new CustomEvent("rem:seek", { detail: { progress: 0.0 } }));
      const m_0000 = window.__rem3dMetrics ? window.__rem3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rem:seek", { detail: { progress: 0.24 } }));
      const m_1500 = window.__rem3dMetrics ? window.__rem3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rem:seek", { detail: { progress: 0.54 } }));
      const m_3500 = window.__rem3dMetrics ? window.__rem3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rem:seek", { detail: { progress: 0.80 } }));
      const m_5100 = window.__rem3dMetrics ? window.__rem3dMetrics() : null;
      window.dispatchEvent(new CustomEvent("rem:seek", { detail: { progress: 1.00 } }));
      const m_6400 = window.__rem3dMetrics ? window.__rem3dMetrics() : null;

      document.querySelector('.plate-btn[data-plate="dark"]')?.click();
      const plateAfter = workspace?.dataset.plate;
      const approveBefore = approveBtn?.disabled;
      if (attestCheck) attestCheck.click();
      const approveAfter = approveBtn?.disabled;
      approveBtn?.click();
      const badgeAfter = gateBadge?.textContent;

      const stageRect = document.querySelector(".stage")?.getBoundingClientRect();
      const ctaRect = document.querySelector(".btn-primary")?.getBoundingClientRect();

      const out = document.createElement("pre");
      out.id = "auditOut";
      out.hidden = true;
      out.textContent = JSON.stringify({
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: de.scrollWidth,
        overflowPx: Math.max(0, de.scrollWidth - window.innerWidth),
        ready: window.__rem3dReady,
        clips: window.__rem3dClips,
        renders: window.__rem3dRenderCount,
        brokenImgs,
        controlCount: controls.length,
        smallTargets,
        ctaBottom: ctaRect ? Math.round(ctaRect.bottom) : null,
        stageTop: stageRect ? Math.round(stageRect.top) : null,
        stageBottom: stageRect ? Math.round(stageRect.bottom) : null,
        motionMetrics: { m_0000, m_1500, m_3500, m_5100, m_6400 },
        plateAfter, approveBefore, approveAfter, badgeAfter,
      }, null, 2);
      document.body.appendChild(out);
    };
    if (window.__rem3dReady) emitAudit();
    else window.addEventListener("rem:ready", emitAudit, { once: true });
  }
})();
