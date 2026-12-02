(function () {
  "use strict";

  const BEATS = [
    { id: 0, key: "foundation", still: "storyboard-01-foundation.png", heroDesktop: false, scale: 1.04, x: "0%", y: "0%", progress: 0.14, caption: "Beat 01 · Foundation — Obsidian marble datum plinth & concrete piers" },
    { id: 1, key: "assembly", still: "storyboard-02-assembly.png", heroDesktop: false, scale: 1.03, x: "-1%", y: "0%", progress: 0.32, caption: "Beat 02 · Assembly — +1.05m suspended strata & slender tension cables" },
    { id: 2, key: "verification", still: "storyboard-03-evidence-verification.png", heroDesktop: false, scale: 1.03, x: "1%", y: "0%", progress: 0.50, caption: "Beat 03 · Verification — Clear anti-reflective glazing & readable interior" },
    { id: 3, key: "hold", still: "storyboard-04-interrupted-release.png", heroDesktop: false, scale: 1.05, x: "-1%", y: "-1%", progress: 0.70, caption: "Beat 04 · Hold — Precision compliance arrestor holds $615.00 cure" },
    { id: 4, key: "settle", still: "hero-desktop-clean.png", heroMobile: "hero-mobile-clean.png", heroDesktop: true, scale: 1.0, x: "0%", y: "0%", progress: 0.86, caption: "Beat 05 · Settle — Human authorization required · Funding never available" },
    { id: 5, key: "workspace", still: "storyboard-06-audit-transition.png", heroDesktop: false, scale: 1.02, x: "0%", y: "1%", progress: 1.0, caption: "Beat 06 · Workspace Transition — Elevated audit overlook" }
  ];

  const stage = document.getElementById("v51-stage");
  const stillEl = document.getElementById("stage-still");
  const captionEl = document.getElementById("beat-caption");
  const progressFill = document.getElementById("progress-fill");
  const beatBtns = Array.from(document.querySelectorAll(".beat-btn"));
  const rmCheck = document.getElementById("chk-reduced-motion");
  const playDesk = document.getElementById("btn-play-motion");
  const playMob = document.getElementById("btn-play-mob");
  const drawer = document.getElementById("exception-drawer");
  const sourceNote = document.getElementById("still-source-note");

  const systemReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let reducedMotion = Boolean(systemReduced);
  let activeBeat = 4; // Settled hero by default
  let timer = null;
  let lastTrigger = null;

  rmCheck.checked = reducedMotion;
  stage.classList.toggle("is-reduced", reducedMotion);

  function resolveStillName(beat) {
    const isMob = window.innerWidth <= 820;
    if (beat.heroDesktop && isMob && beat.heroMobile) return beat.heroMobile;
    return beat.still;
  }

  function loadStill(fileName) {
    const v51Path = "direction-b/" + fileName;
    const v5Fallback = "../artwork-v5/direction-b/" + fileName;
    stillEl.src = v5Fallback;
    sourceNote.textContent = "Stills: V5 clean base (run run_v51.ps1 for V5.1 renders)";
    const probe = new Image();
    probe.onload = function () {
      stillEl.src = v51Path;
      sourceNote.textContent = "Stills: V5.1 polished renders";
    };
    probe.src = v51Path;
  }

  function applyBeat(idx) {
    activeBeat = idx;
    const beat = BEATS[idx];
    loadStill(resolveStillName(beat));
    if (!reducedMotion) {
      stage.style.setProperty("--cam-scale", String(beat.scale));
      stage.style.setProperty("--cam-x", beat.x);
      stage.style.setProperty("--cam-y", beat.y);
    } else {
      stage.style.setProperty("--cam-scale", "1");
      stage.style.setProperty("--cam-x", "0%");
      stage.style.setProperty("--cam-y", "0%");
    }
    progressFill.style.transform = "scaleX(" + beat.progress + ")";
    captionEl.textContent = beat.caption + (reducedMotion ? " [Reduced Motion]" : "");
    beatBtns.forEach((b, i) => b.classList.toggle("active", i === idx));
  }

  function stopMotion() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    playDesk.textContent = "Play preview motion";
    playMob.textContent = "Play motion";
  }

  function startMotion() {
    if (reducedMotion) {
      applyBeat(4);
      return;
    }
    stopMotion();
    let step = 0;
    applyBeat(0);
    playDesk.textContent = "Stop preview";
    playMob.textContent = "Stop";
    timer = setInterval(() => {
      step += 1;
      if (step >= BEATS.length) {
        stopMotion();
        applyBeat(4);
        return;
      }
      applyBeat(step);
    }, 1550);
  }

  beatBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      stopMotion();
      applyBeat(Number(btn.dataset.beat));
    });
  });

  function togglePlay() {
    if (timer) stopMotion();
    else startMotion();
  }
  playDesk.addEventListener("click", togglePlay);
  playMob.addEventListener("click", togglePlay);

  rmCheck.addEventListener("change", () => {
    reducedMotion = rmCheck.checked;
    stage.classList.toggle("is-reduced", reducedMotion);
    if (reducedMotion) {
      stopMotion();
      applyBeat(4);
    } else {
      applyBeat(activeBeat);
    }
  });

  function openDrawer(trigger) {
    lastTrigger = trigger;
    drawer.showModal();
    document.getElementById("btn-auth-drawer").setAttribute("aria-expanded", "true");
  }
  function closeDrawer() {
    drawer.close();
    document.getElementById("btn-auth-drawer").setAttribute("aria-expanded", "false");
    if (lastTrigger) lastTrigger.focus();
  }

  document.getElementById("btn-inspect").addEventListener("click", (e) => openDrawer(e.currentTarget));
  document.getElementById("btn-inspect-mob").addEventListener("click", (e) => openDrawer(e.currentTarget));
  document.getElementById("btn-auth-drawer").addEventListener("click", (e) => openDrawer(e.currentTarget));
  document.getElementById("btn-close-drawer").addEventListener("click", closeDrawer);
  drawer.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeDrawer();
  });

  window.addEventListener("resize", () => applyBeat(activeBeat));
  applyBeat(4);
})();
