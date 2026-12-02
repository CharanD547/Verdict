/**
 * COMBO A — Closing Instrument · Homepage Film Controller
 * Five-beat 7.5s timeline, integer-cents hero count-up (ONLY in hero),
 * Scrolltide film progress pattern + Morphos-inspired additive particle convergence
 * + Fluxora amber raking light + reduced-motion / ?still static instrument mode.
 */
(function () {
  "use strict";

  var TOTAL_DURATION = 7.5; // seconds
  var docEl = document.documentElement;
  var params = new URLSearchParams(window.location.search);
  var stillRequested = params.has("still");
  var returnTo = params.get("returnTo");
  var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var staticMode = Boolean(prefersReduced || stillRequested);

  if (staticMode) {
    docEl.dataset.reducedMotion = "true";
  }

  // Integer-cents currency formatter (never toFixed)
  function formatCents(cents) {
    var neg = cents < 0;
    var abs = Math.abs(Math.round(cents));
    var dollars = Math.floor(abs / 100);
    var rem = abs % 100;
    var dStr = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    var cStr = rem < 10 ? "0" + rem : String(rem);
    return (neg ? "\u2212$" : "$") + dStr + "." + cStr;
  }

  // DOM references
  var canvas = document.getElementById("instrument-canvas");
  var ctx = canvas.getContext("2d");
  var beatLabelEl = document.getElementById("beat-label");
  var headlineRoman = document.querySelector(".film-headline__roman");
  var headlineBreak = document.getElementById("headline-break");
  var subheadEl = document.getElementById("film-subhead");
  var proofBeam = document.getElementById("proof-beam");
  var proofNodes = Array.from(document.querySelectorAll(".proof-node"));
  var partyChips = Array.from(document.querySelectorAll(".party-chip"));
  var card495 = document.getElementById("card-495");
  var card120 = document.getElementById("card-120");
  var card615 = document.getElementById("card-615");
  var heroTotalEl = document.getElementById("hero-total-amount");
  var rangeEl = document.getElementById("film-range");
  var stepBtns = Array.from(document.querySelectorAll(".film-step"));
  var btnSkip = document.getElementById("btn-skip");
  var btnReplay = document.getElementById("btn-replay");
  var btnSeparate = document.getElementById("btn-separate");
  var linkWorkspace = document.getElementById("link-workspace");

  if (returnTo && /^workspace\/index\.html(#.*)?$/.test(returnTo)) {
    linkWorkspace.setAttribute("href", "./" + returnTo);
  }

  // State
  var currentTime = staticMode ? TOTAL_DURATION : 0;
  var playing = !staticMode;
  var separated = false;
  var sepFactor = 0; // 0 converged -> 1 exploded
  var lastFrameTs = null;

  // Morphos-inspired additive convergence particles (deterministic seed, zero external assets)
  var particles = [];
  for (var i = 0; i < 64; i++) {
    var angle = (i / 64) * Math.PI * 2 + (i % 4) * 0.21;
    var dist = 160 + (i % 7) * 28;
    particles.push({
      angle: angle,
      radius: dist,
      size: 1.2 + (i % 3) * 0.85,
      color: i % 5 === 0 ? "rgba(92, 168, 199, 0.85)" : "rgba(230, 199, 122, 0.9)",
      phase: (i % 13) / 13
    });
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var size = Math.max(260, Math.round(rect.width || 440));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return size;
  }

  function drawInstrument(t) {
    var size = resizeCanvas();
    var cx = size / 2;
    var cy = size / 2;
    var R = size * 0.36;

    ctx.clearRect(0, 0, size, size);

    // Subtle dark vignette plate
    var bgGrad = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.4);
    bgGrad.addColorStop(0, "#141a28");
    bgGrad.addColorStop(0.7, "#0b0e15");
    bgGrad.addColorStop(1, "rgba(9, 11, 16, 0)");
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Beat 1-5 motion weights
    var dialSpin = staticMode ? 0.35 : Math.min(t, TOTAL_DURATION) * 0.22;
    var convergeP = staticMode ? 1 : easeOutCubic((t - 0.9) / 1.5);
    var explodeOffset = sepFactor * R * 0.42;
    var rakingP = staticMode ? 0.62 : clamp01((t - 4.0) / 1.8);
    var arrestEngage = staticMode ? 1 : easeOutCubic((t - 2.4) / 0.8);

    // Fluxora amber raking light across the dial (Beat 4+) — clipped cleanly to disc
    if (rakingP > 0.01) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.36, 0, Math.PI * 2);
      ctx.clip();
      ctx.rotate(-0.55 + rakingP * 1.15);
      var rakeGrad = ctx.createLinearGradient(-R * 1.3, 0, R * 1.3, 0);
      rakeGrad.addColorStop(0, "rgba(201, 162, 75, 0)");
      rakeGrad.addColorStop(0.45, "rgba(230, 199, 122, " + (0.14 * rakingP).toFixed(3) + ")");
      rakeGrad.addColorStop(0.55, "rgba(230, 199, 122, " + (0.06 * rakingP).toFixed(3) + ")");
      rakeGrad.addColorStop(1, "rgba(201, 162, 75, 0)");
      ctx.fillStyle = rakeGrad;
      ctx.fillRect(-R * 1.4, -R * 1.4, R * 2.8, R * 2.8);
      ctx.restore();
    }

    // Outer brass micrometer bezel
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(dialSpin * 0.4);
    ctx.strokeStyle = "rgba(201, 162, 75, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.06, 0, Math.PI * 2);
    ctx.stroke();

    // Knurled micrometer ticks (72 ticks)
    for (var k = 0; k < 72; k++) {
      var th = (k / 72) * Math.PI * 2;
      var major = k % 6 === 0;
      var r1 = R * (major ? 0.93 : 0.98);
      var r2 = R * 1.05;
      ctx.strokeStyle = major ? "rgba(230, 199, 122, 0.85)" : "rgba(201, 162, 75, 0.35)";
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(th) * r1, Math.sin(th) * r1);
      ctx.lineTo(Math.cos(th) * r2, Math.sin(th) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // Inner glass core ring & precision crosshairs (no blur over text)
    ctx.save();
    ctx.strokeStyle = "rgba(92, 168, 199, 0.32)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(18, 25, 39, 0.72)";
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.57, 0, Math.PI * 2);
    ctx.fill();

    // Inner brass collar
    ctx.strokeStyle = "#c9a24b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.24, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshairs
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.54, cy);
    ctx.lineTo(cx + R * 0.54, cy);
    ctx.moveTo(cx, cy - R * 0.54);
    ctx.lineTo(cx, cy + R * 0.54);
    ctx.stroke();
    ctx.restore();

    // Morphos-inspired additive-blended converging particles (Beat 2)
    if (!staticMode && t >= 0.85 && t <= 3.0) {
      var partAlpha = t < 2.3 ? clamp01((t - 0.85) / 0.4) : clamp01(1 - (t - 2.3) / 0.7);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = partAlpha;
      for (var pIdx = 0; pIdx < particles.length; pIdx++) {
        var pt = particles[pIdx];
        var travel = easeOutCubic(clamp01((t - 0.9 - pt.phase * 0.35) / 1.1));
        var pr = pt.radius * (1 - travel * 0.68) * (size / 440);
        var px = cx + Math.cos(pt.angle + travel * 0.6) * pr;
        var py = cy + Math.sin(pt.angle + travel * 0.6) * pr;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(px, py, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Four converging party strata blocks (Lender, Borrower, Title, Insurance)
    var parties = [
      { code: "LND", label: "LENDER", ang: -Math.PI * 0.75, color: "#e6c77a" },
      { code: "BRW", label: "BORROWER", ang: -Math.PI * 0.25, color: "#d4dae4" },
      { code: "TTL", label: "TITLE", ang: Math.PI * 0.25, color: "#5ca8c7" },
      { code: "INS", label: "INSURANCE", ang: Math.PI * 0.75, color: "#c9a24b" }
    ];

    for (var j = 0; j < parties.length; j++) {
      var party = parties[j];
      var baseDist = R * 0.72 + (1 - convergeP) * R * 0.62 + explodeOffset;
      var sx = cx + Math.cos(party.ang) * baseDist;
      var sy = cy + Math.sin(party.ang) * baseDist;

      // Tension cable linking stratum to center collar
      ctx.strokeStyle = "rgba(201, 162, 75, 0.32)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(party.ang) * R * 0.24, cy + Math.sin(party.ang) * R * 0.24);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      // Machined stratum plate
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = "#121927";
      ctx.strokeStyle = party.color;
      ctx.lineWidth = 1.5;
      ctx.fillRect(-20, -13, 40, 26);
      ctx.strokeRect(-20, -13, 40, 26);
      ctx.fillStyle = party.color;
      ctx.font = "500 10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(party.code, 0, 1);
      ctx.restore();
    }

    // Crimson Policy Arrestor (blocks release ring)
    var arrestX = cx + R * (0.48 + (1 - arrestEngage) * 0.35 + explodeOffset * 0.35);
    var arrestY = cy;
    ctx.save();
    ctx.strokeStyle = "#c94b43";
    ctx.lineWidth = 2;
    ctx.fillStyle = "#211216";
    ctx.fillRect(arrestX - 10, arrestY - 22, 20, 44);
    ctx.strokeRect(arrestX - 10, arrestY - 22, 20, 44);
    // Stopper pin bridging into outer gap
    ctx.fillStyle = "#c94b43";
    ctx.fillRect(arrestX - 24, arrestY - 3, 14, 6);
    ctx.restore();

    // Center specimen engraving
    ctx.save();
    ctx.fillStyle = "#9fa6b2";
    ctx.font = "500 10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("M-495", cx, cy - 6);
    ctx.fillStyle = arrestEngage > 0.7 ? "#e26e66" : "#e6c77a";
    ctx.font = "500 11px 'IBM Plex Mono', monospace";
    ctx.fillText(arrestEngage > 0.7 ? "HELD" : "V2", cx, cy + 10);
    ctx.restore();
  }

  function applyTimelineUI(t) {
    // Update slider & step highlights
    rangeEl.value = String(Math.min(t, TOTAL_DURATION).toFixed(2));

    var beatIdx = t < 1.0 ? 0 : t < 2.5 ? 1 : t < 4.0 ? 2 : t < 6.0 ? 3 : 4;
    stepBtns.forEach(function (btn, idx) {
      btn.classList.toggle("is-current", idx === beatIdx);
    });

    // Narrative per beat
    if (beatIdx === 0) {
      beatLabelEl.textContent = "BEAT 01 / 05 · MATERIAL STUDY";
      headlineRoman.textContent = "SPECIMEN";
      headlineBreak.textContent = "M-495";
      headlineBreak.classList.remove("is-italic");
      subheadEl.textContent = "Brushed brass micrometer dial, glass core, and crimson policy arrestor holding release.";
    } else if (beatIdx === 1) {
      beatLabelEl.textContent = "BEAT 02 / 05 · CONVERGENCE";
      headlineRoman.textContent = "FOUR PARTIES";
      headlineBreak.textContent = "converge.";
      headlineBreak.classList.add("is-italic");
      subheadEl.textContent = "Lender, Borrower, Title (:8083), and Insurance (:8082) converge on one immutable snapshot.";
    } else if (beatIdx === 2) {
      beatLabelEl.textContent = "BEAT 03 / 05 · EXCEPTION";
      headlineRoman.textContent = "DETERMINISTIC";
      headlineBreak.textContent = "reconciliation.";
      headlineBreak.classList.add("is-italic");
      subheadEl.textContent = "Box A breach ($495.00) plus 10% bucket excess ($120.00) computes a $615.00 lender cure held.";
    } else if (beatIdx === 3) {
      beatLabelEl.textContent = "BEAT 04 / 05 · PROOF CHAIN";
      headlineRoman.textContent = "RELEASE WAITS FOR";
      headlineBreak.textContent = "authorization.";
      headlineBreak.classList.add("is-italic");
      subheadEl.textContent = "Evidence feeds deterministic check; separate human authorization seals the SHA-256 receipt.";
    } else {
      beatLabelEl.textContent = "BEAT 05 / 05 · DECISION READY";
      headlineRoman.textContent = "THE CLOSING";
      headlineBreak.textContent = "ENGINE";
      headlineBreak.classList.remove("is-italic");
      subheadEl.textContent = "Four parties converge on one closing decision. Release waits for human authorization.";
    }

    // Party chip landings (Beat 2)
    var partyThresholds = [1.05, 1.35, 1.65, 1.95];
    partyChips.forEach(function (chip, idx) {
      chip.classList.toggle("is-landed", staticMode || t >= partyThresholds[idx]);
    });

    // Exception card stack (Beat 3)
    card495.classList.toggle("is-visible", staticMode || t >= 2.5);
    card120.classList.toggle("is-visible", staticMode || t >= 3.0);
    card615.classList.toggle("is-visible", staticMode || t >= 3.45);

    // Hero-only CountUp in integer cents ($0.00 -> $495.00 -> $615.00)
    if (staticMode || t >= 4.2) {
      heroTotalEl.textContent = formatCents(61500);
    } else if (t >= 3.45) {
      var p = easeOutCubic((t - 3.45) / 0.75);
      var centsVal = Math.round(49500 + p * 12000);
      heroTotalEl.textContent = formatCents(centsVal);
    } else {
      heroTotalEl.textContent = formatCents(0);
    }

    // Proof chain Animated Beam (Beat 4)
    var beamOn = staticMode || t >= 4.0;
    proofBeam.classList.toggle("is-active", beamOn);
    var nodeThresholds = [4.05, 4.45, 4.9, 5.4];
    proofNodes.forEach(function (node, idx) {
      node.classList.toggle("is-lit", staticMode || t >= nodeThresholds[idx]);
    });

    // Lifecycle dataset state for Playwright film recorder
    if (!staticMode) {
      if (t >= TOTAL_DURATION) {
        docEl.dataset.state = "settled";
      } else {
        docEl.dataset.state = "playing";
      }
    }
  }

  function tick(ts) {
    if (lastFrameTs === null) lastFrameTs = ts;
    var dt = Math.min(0.08, (ts - lastFrameTs) / 1000);
    lastFrameTs = ts;

    // Smooth assembly separation interpolation
    var targetSep = separated ? 1 : 0;
    if (staticMode) {
      sepFactor = targetSep;
    } else {
      sepFactor += (targetSep - sepFactor) * Math.min(1, dt * 8);
    }

    if (playing && !staticMode) {
      currentTime = Math.min(TOTAL_DURATION, currentTime + dt);
      if (currentTime >= TOTAL_DURATION) {
        playing = false;
      }
    }

    applyTimelineUI(currentTime);
    drawInstrument(currentTime);

    if (playing || Math.abs(sepFactor - targetSep) > 0.004) {
      window.requestAnimationFrame(tick);
    } else {
      lastFrameTs = null;
    }
  }

  function startLoop() {
    lastFrameTs = null;
    window.requestAnimationFrame(tick);
  }

  function jumpToSettled() {
    playing = false;
    currentTime = TOTAL_DURATION;
    applyTimelineUI(TOTAL_DURATION);
    drawInstrument(TOTAL_DURATION);
    docEl.dataset.state = "settled";
  }

  function replayFilm() {
    if (staticMode) {
      // Respect reduced motion: stay settled, pulse visual focus to headline
      jumpToSettled();
      return;
    }
    separated = false;
    btnSeparate.setAttribute("aria-pressed", "false");
    btnSeparate.textContent = "SEPARATE THE ASSEMBLY";
    currentTime = 0;
    playing = true;
    docEl.dataset.state = "playing";
    startLoop();
  }

  // Event wiring
  btnSkip.addEventListener("click", jumpToSettled);
  btnReplay.addEventListener("click", replayFilm);

  btnSeparate.addEventListener("click", function () {
    separated = !separated;
    btnSeparate.setAttribute("aria-pressed", separated ? "true" : "false");
    btnSeparate.textContent = separated ? "CONVERGE THE ASSEMBLY" : "SEPARATE THE ASSEMBLY";
    if (staticMode) {
      sepFactor = separated ? 1 : 0;
      drawInstrument(currentTime);
    } else {
      startLoop();
    }
  });

  rangeEl.addEventListener("input", function () {
    playing = false;
    currentTime = parseFloat(rangeEl.value) || 0;
    applyTimelineUI(currentTime);
    drawInstrument(currentTime);
  });

  stepBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      playing = false;
      currentTime = parseFloat(btn.dataset.seek) || 0;
      applyTimelineUI(currentTime);
      drawInstrument(currentTime);
    });
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      jumpToSettled();
    }
  });

  window.addEventListener("resize", function () {
    drawInstrument(currentTime);
  });

  // Initial mount
  if (staticMode) {
    docEl.dataset.state = "settled";
    applyTimelineUI(TOTAL_DURATION);
    drawInstrument(TOTAL_DURATION);
  } else {
    docEl.dataset.state = "playing";
    applyTimelineUI(0);
    drawInstrument(0);
    startLoop();
  }
})();
