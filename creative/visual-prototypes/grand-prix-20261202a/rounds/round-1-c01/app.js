(() => {
  "use strict";
  const root = document.documentElement;
  root.classList.remove("no-js");
  root.classList.add("js");
  const body = document.body;
  const status = document.getElementById("motionStatus");
  const beatNames = { "1": "01 Converge", "2": "02 Align & Check", "3": "03 Arrest Drop", "4": "04 Human Gate Hold" };
  let paused = false;
  let scrubbing = false;

  function announce(message) { if (status) status.textContent = message; }
  function setBeat(beat, announceChange = true) {
    const value = String(beat);
    body.dataset.beat = value;
    document.querySelectorAll("[data-beat]").forEach((control) => {
      control.setAttribute("aria-pressed", String(control.dataset.beat === value));
    });
    window.dispatchEvent(new CustomEvent("grandprix:beat", { detail: { beat: Number(value) } }));
    if (announceChange) announce(`${beatNames[value]}. M-495 held; independent human authorization required; funding never available.`);
  }
  function setPaused(value) {
    paused = value;
    const button = document.querySelector("[data-pause]");
    if (button) { button.setAttribute("aria-pressed", String(paused)); button.textContent = paused ? "Resume motion" : "Pause motion"; }
    window.dispatchEvent(new CustomEvent("grandprix:pause", { detail: { paused } }));
    announce(paused ? "Motion paused. Semantic facts remain available." : "Motion resumed. No funding action.");
  }

  document.addEventListener("click", (event) => {
    const beat = event.target.closest("[data-beat]");
    if (beat) { setBeat(beat.dataset.beat); return; }
    if (event.target.closest("[data-scrub-toggle]")) {
      scrubbing = !scrubbing;
      const button = event.target.closest("[data-scrub-toggle]");
      button.setAttribute("aria-pressed", String(scrubbing));
      window.dispatchEvent(new CustomEvent("grandprix:scrub", { detail: { active: scrubbing } }));
      announce(scrubbing ? "Scrub mechanism active. Choose a named state; no funding." : "Scrub mechanism inactive. Current hold retained.");
      return;
    }
    if (event.target.closest("[data-skip-motion]")) { setBeat(4); window.dispatchEvent(new CustomEvent("grandprix:skip", { detail: { beat: 4 } })); announce("Skipped to human gate. Independent review required; funding never available."); return; }
    if (event.target.closest("[data-pause]")) { setPaused(!paused); return; }
    if (event.target.closest("[data-replay]")) { setBeat(1); window.dispatchEvent(new CustomEvent("grandprix:replay", { detail: {} })); announce("Mechanism replayed once. No funding."); return; }
    const plate = event.target.closest("[data-plate]");
    if (plate) {
      const workspace = document.querySelector(".workspace");
      workspace.dataset.plate = plate.dataset.plate;
      workspace.querySelectorAll("[data-plate]").forEach((control) => control.setAttribute("aria-pressed", String(control === plate)));
      announce(`${plate.textContent.trim()} selected. No data or authorization state changed.`);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { setPaused(true); announce("Motion paused with Escape. No action taken."); }
  });
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  body.dataset.reducedMotion = String(motionQuery.matches);
  motionQuery.addEventListener("change", (event) => { body.dataset.reducedMotion = String(event.matches); if (event.matches) setPaused(true); });
  setBeat(1, false);
  announce("Static semantic hold until local 3D loads. Four mechanism states available; no funding.");
})();
