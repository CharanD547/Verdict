/* Verdict lab — one renderer, many directions.
   Static, same-origin, no dependencies, no network media.
   All figures are the synthetic M-495 fixture; nothing is released. */
(function () {
  "use strict";

  var V = window.VERDICT_VARIANT;
  if (!V) {
    document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Missing variant config.</p>';
    return;
  }

  var root = document.documentElement;
  root.dataset.theme = V.theme;
  root.dataset.layout = V.layout;
  root.dataset.id = V.id;
  if (V.tune) root.dataset.tune = "true";
  document.title = V.title + " · Verdict";

  var reduced = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) ||
    new URLSearchParams(location.search).has("still");

  /* ---------------------------------------------------------------- fixture */

  var STATIONS = [
    ["LE v1", "Baseline observed", "APR 7.1163% · Box A $1,195.00"],
    ["CD v2", "Quarantined and ingested", "variance Δ · snapshot hashed"],
    ["HELD", "Tolerance arrest", "stop gate engaged"],
    ["Cure $615", "Arbiter computed", "$495 + $120 · finance charge separate"],
    ["REVIEW_READY", "Digest pinned", "approver ≠ proposer"],
    ["READY_FOR_EXTERNAL_REVIEW", "Human gate", "release_allowed = false"]
  ];

  var LEDGER = [
    ["Box A zero-tolerance breach", "$495.00", "TRID zero tolerance"],
    ["10% cumulative bucket excess", "$120.00", "10% bucket"],
    ["Total lender cure held", "$615.00", "$495 + $120, never netted"],
    ["Finance-charge understatement", "$495.00", "separate finding"],
    ["Disclosed APR", "7.1163% → 7.1288%", "Δ 0.0125 pp · check passes"]
  ];

  var TIMELINE = [
    ["v1", "2026-12-01T14:10Z", "LE baseline locked", "Box A $1,195.00 · APR 7.1163%"],
    ["v2", "2026-12-02T09:14Z", "CD ingested and held", "$495 + $120 = $615 cure"],
    [null, "2026-12-02T09:42Z", "STALE break", "New title evidence severs the unpinned digest"],
    ["v3", "2026-12-02T10:12Z", "Re-bound for authorization", "Cure proposal pinned · 8a18a8fd…49caa8af"]
  ];

  var JOURNAL = [
    ["01", "closer-ana", "BASELINE_LE_OBSERVED · v1", "c957c22524fdd6c8e82c66d70bf99b41"],
    ["02", "closer-ana", "CD_INGESTED_AND_HELD · v2", "b38fe129f5cee84f12e63da94c3fc75e1"],
    ["03", "title-tom", "COUNTERPARTY_SCHEDULE_VERIFIED · v2", "e98687d8497a1692cf45bb20ffeb4a36"],
    ["04", "agent-coordinator", "CURE_PROPOSAL_STAGED · PROP-M495-CURE", "a15aa35ff10a7aed5b67eb5824c440bf"],
    ["05", "closer-ana", "SUBMITTED_FOR_AUTHORIZATION · v2 → v3", "8beeee1cf43b2a936fec7bd235645561"]
  ];

  var PARTIES = [
    ["Harborline Insurance", "Awaiting evidence", "Binder exception holds the file; DTI 40.00% → 43.43% is a review flag, never eligibility."],
    ["Keystone Title &amp; Escrow", "Executed", "County recording schedule confirms the $120.00 10% bucket excess."],
    ["Lender compliance gate", "Awaiting authorization", "Flagship held at $615.00 cure; the wire-change notice is blocked with 0 payment calls."],
    ["Borrower · Maya K. Lin", "HELD", "Protected by the zero-tolerance cure and the corrected APR disclosure."]
  ];

  /* ---------------------------------------------------------------- markup */

  function station(s, i) {
    return '<li class="station"><span class="mono idx">' + (i < 9 ? "0" : "") + (i + 1) + "</span>" +
      '<span class="station-name">' + s[0] + "</span>" +
      '<span class="station-meta">' + s[1] + "</span>" +
      '<span class="mono station-detail">' + s[2] + "</span></li>";
  }

  function ledgerRow(r, i) {
    var strong = i === 2 || i === 0;
    return "<tr" + (strong ? ' class="key"' : "") + "><th scope=\"row\">" + r[0] + "</th>" +
      '<td class="mono num">' + r[1] + "</td><td class=\"mono rule\">" + r[2] + "</td></tr>";
  }

  function stop(t) {
    if (!t[0]) {
      return '<li class="stop stale"><span class="mono when">' + t[1] + "</span>" +
        '<span class="stop-title">⚠ ' + t[2] + "</span><p>" + t[3] + "</p></li>";
    }
    return '<li class="stop"><span class="mono when">' + t[1] + "</span>" +
      '<span class="mono ver">' + t[0] + "</span><span class=\"stop-title\">" + t[2] + "</span><p>" + t[3] + "</p></li>";
  }

  function entry(e) {
    return '<li class="entry"><div class="entry-top"><span class="mono seq">SEQ ' + e[0] + "</span>" +
      '<span class="mono who">' + e[1] + "</span></div>" +
      "<h3>" + e[2] + '</h3><code class="hash">' + e[3] + "…</code></li>";
  }

  function party(p) {
    return '<li class="party"><h3>' + p[0] + '</h3><span class="badge mono">' + p[1] + "</span>" +
      "<p>" + p[2] + "</p></li>";
  }

  function asideMarkup() {
    if (!V.aside || !V.aside.length) return "";
    return '<ul class="aside-facts">' + V.aside.map(function (pair) {
      return '<li><span class="mono">' + pair[0] + "</span><b>" + pair[1] + "</b></li>";
    }).join("") + "</ul>";
  }

  var hero = [
    '<section class="hero" aria-labelledby="hero-title">',
    '<div class="hero-copy">',
    '<p class="kicker mono">' + V.kicker + "</p>",
    '<h1 id="hero-title">' + V.h1 + " <em>" + V.h1em + "</em></h1>",
    '<p class="lede">' + V.lede + "</p>",
    '<p class="actions"><a class="btn btn-primary" href="/workspace/">Open the workspace</a>',
    '<a class="btn" href="#record">Read the record</a></p>',
    '<dl class="figures">',
    '<div><dt>Cure held</dt><dd>$615<span>.00</span></dd></div>',
    '<div><dt>Box A breach</dt><dd>$495<span>.00</span></dd></div>',
    '<div><dt>10% excess</dt><dd>$120<span>.00</span></dd></div>',
    '<div><dt>APR disclosed → computed</dt><dd class="small">7.1163% <span class="arrow">→</span> 7.1288%</dd></div>',
    "</dl>",
    asideMarkup(),
    "</div>",
    '<figure class="hero-art">',
    '<span class="frame-tick tl" aria-hidden="true"></span><span class="frame-tick tr" aria-hidden="true"></span>',
    '<span class="frame-tick bl" aria-hidden="true"></span><span class="frame-tick br" aria-hidden="true"></span>',
    '<canvas id="art" role="img" aria-label="' + V.artLabel + '"></canvas>',
    '<figcaption class="mono">' + V.caption + "</figcaption>",
    "</figure>",
    "</section>"
  ].join("");

  var markup = [
    '<a class="skip" href="#record">Skip to the record</a>',
    '<header class="mast">',
    '<span class="brand"><span class="brand-mark" aria-hidden="true"></span>Verdict',
    '<span class="brand-sub">Closing coordination</span></span>',
    '<span class="mono specimen">SPECIMEN M-495 · SYNTHETIC</span>',
    '<a class="mast-cta" href="/workspace/">Workspace</a>',
    "</header>",
    '<div class="progress" aria-hidden="true"></div>',
    '<div class="shell">',
    '<nav class="rail" aria-label="Sections">',
    '<a href="#record">01 Route</a><a href="#ledger">02 Ledger</a><a href="#timeline">03 Timeline</a>',
    '<a href="#journal">04 Journal</a><a href="#parties">05 Parties</a>',
    "</nav>",
    "<main id=\"main\">",
    hero,
    '<section class="section" id="record" aria-labelledby="record-h">',
    '<div class="sect-head"><p class="kicker mono">01 · Deterministic control route</p>',
    '<h2 id="record-h">Every figure traced, nothing released</h2>',
    '<p class="sect-note">One disclosure discrepancy, one deterministic path, one human gate. No net-offset accounting, no silent release.</p></div>',
    '<ol class="route">' + STATIONS.map(station).join("") + "</ol>",
    "</section>",
    '<section class="section" id="ledger" aria-labelledby="ledger-h">',
    '<div class="sect-head"><p class="kicker mono">02 · Computed tolerance ledger</p>',
    '<h2 id="ledger-h">The numbers, exactly</h2>',
    '<p class="sect-note">Decimal arithmetic, not a model. The finance-charge finding stays separate from the cure.</p></div>',
    '<div class="ledger-wrap"><table class="ledger">',
    "<caption class=\"mono\">Specimen M-495 · synthetic fixture · amounts in USD</caption>",
    "<thead><tr><th scope=\"col\">Finding</th><th scope=\"col\">Amount</th><th scope=\"col\">Basis</th></tr></thead>",
    "<tbody>" + LEDGER.map(ledgerRow).join("") + "</tbody></table></div>",
    "</section>",
    '<section class="section" id="timeline" aria-labelledby="timeline-h">',
    '<div class="sect-head"><p class="kicker mono">03 · Version and proposal integrity</p>',
    '<h2 id="timeline-h">Proposals pin; stale breaks are visible</h2></div>',
    '<ol class="timeline">' + TIMELINE.map(stop).join("") + "</ol>",
    "</section>",
    '<section class="section" id="journal" aria-labelledby="journal-h">',
    '<div class="sect-head"><p class="kicker mono">04 · Hash-chained receipt</p>',
    '<h2 id="journal-h">Audit journal</h2>',
    '<p class="sect-note">Five linked events. An independent stdlib verifier checks the chain offline.</p></div>',
    '<ol class="journal">' + JOURNAL.map(entry).join("") + "</ol>",
    "</section>",
    '<section class="section parties" id="parties" aria-labelledby="parties-h">',
    '<div class="sect-head"><p class="kicker mono">05 · Four-party topology</p>',
    '<h2 id="parties-h">Four parties, one held decision</h2></div>',
    '<ul class="party-grid">' + PARTIES.map(party).join("") + "</ul>",
    "</section>",
    "</main>",
    "</div>",
    '<footer class="boundary"><p>Synthetic demonstration only. No funding, payment, disclosure delivery or underwriting action is possible.</p>',
    '<p class="mono">RELEASE_ALLOWED=FALSE · PAYMENT_ADAPTER_CALLS=0 · HUMAN AUTHORIZATION REQUIRED</p>',
    '<p class="mono">Verdict lab · ' + V.id.toUpperCase() + " · " + V.layout + " / " + V.theme + "</p></footer>"
  ].join("");

  document.body.insertAdjacentHTML("afterbegin", markup);

  /* ---------------------------------------------------------------- palette */

  function palette() {
    var cs = getComputedStyle(root);
    function v(name) { return cs.getPropertyValue(name).trim(); }
    return {
      ink: v("--ink"),
      accent: v("--accent"),
      alert: v("--alert"),
      line: v("--line"),
      ground: v("--ground"),
      panel: v("--panel")
    };
  }

  /* ---------------------------------------------------------------- instruments */

  function ring(ctx, cx, cy, r, color, width, alpha) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  var paint = {
    /* Guilloché plate: dense concentric engraving, 64 tick bays, 32-petal seal. */
    guilloche: function (ctx, w, h, pal, p, o) {
      var cx = w * o.cx, cy = h * 0.5, R = Math.min(w, h) * 0.36;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(0.95 + 0.05 * p, 0.95 + 0.05 * p);
      ctx.translate(-cx, -cy);

      for (var i = 0; i < 38; i++) {
        var t = i / 37;
        var rr = R * (0.34 + 0.66 * t);
        var amp = R * 0.008 * (1 - t * 0.6);
        var hot = i === 24 || i === 25;
        ctx.beginPath();
        for (var k = 0; k <= 420; k++) {
          var a = k / 420 * Math.PI * 2;
          var rad = rr + amp * Math.sin(a * 32 + t * 5);
          var x = cx + rad * Math.cos(a) * 1.16;
          var y = cy + rad * Math.sin(a);
          if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.strokeStyle = hot ? pal.accent : pal.line;
        ctx.globalAlpha = hot ? 0.95 : 0.55;
        ctx.lineWidth = hot ? 1.5 : 0.8;
        ctx.stroke();
      }

      /* 64 tick bays between the two outer rings */
      for (var b = 0; b < 64; b++) {
        var ang = (b / 64) * Math.PI * 2;
        var r1 = R * 0.995, r2 = R * (b % 8 === 0 ? 0.9 : 0.955);
        ctx.beginPath();
        ctx.moveTo(cx + r1 * Math.cos(ang) * 1.16, cy + r1 * Math.sin(ang));
        ctx.lineTo(cx + r2 * Math.cos(ang) * 1.16, cy + r2 * Math.sin(ang));
        ctx.strokeStyle = b % 8 === 0 ? pal.accent : pal.line;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = b % 8 === 0 ? 1.2 : 0.7;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      /* 32-petal seal */
      var petals = 32, R2 = R * 0.30;
      ctx.beginPath();
      for (var j = 0; j <= petals * 2; j++) {
        var pa = j / (petals * 2) * Math.PI * 2;
        var pr = j % 2 ? R2 * 0.55 : R2;
        var px = cx + pr * Math.cos(pa) * 1.16, py = cy + pr * Math.sin(pa);
        if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ring(ctx, cx, cy, R2 * 1.24, pal.line, 0.8, 0.7);
      ring(ctx, cx, cy, R2 * 0.34, pal.alert, 2, 0.95);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.1, cy); ctx.lineTo(cx + R * 0.1, cy);
      ctx.moveTo(cx, cy - R * 0.1); ctx.lineTo(cx, cy + R * 0.1);
      ctx.strokeStyle = pal.alert;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    },

    /* Exploded strata: four architectural plates on datum rods, arrested short of release. */
    strata: function (ctx, w, h, pal, p, o) {
      var cx = w * o.cx, base = h * 0.80, s = Math.min(w, h) / 470;
      var spread = 30 * p;

      function plate(y, halfW, halfD, tone, edge, i) {
        var w2 = halfW * s, d2 = halfD * s * 0.46;
        ctx.beginPath();
        ctx.moveTo(cx, y - d2);
        ctx.lineTo(cx + w2, y);
        ctx.lineTo(cx, y + d2);
        ctx.lineTo(cx - w2, y);
        ctx.closePath();
        ctx.fillStyle = tone;
        ctx.globalAlpha = 0.92;
        ctx.fill();
        ctx.strokeStyle = i === 3 ? pal.accent : pal.ink;
        ctx.globalAlpha = i === 3 ? 0.8 : 0.45;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.globalAlpha = 1;

        /* left elevation */
        ctx.beginPath();
        ctx.moveTo(cx - w2, y);
        ctx.lineTo(cx - w2, y + 16 * s);
        ctx.lineTo(cx, y + d2 + 16 * s);
        ctx.lineTo(cx, y + d2);
        ctx.closePath();
        ctx.fillStyle = pal.panel;
        ctx.globalAlpha = 0.75;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = pal.ink;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.globalAlpha = 1;

        /* right elevation, hatched */
        ctx.beginPath();
        ctx.moveTo(cx + w2, y);
        ctx.lineTo(cx + w2, y + 16 * s);
        ctx.lineTo(cx, y + d2 + 16 * s);
        ctx.lineTo(cx, y + d2);
        ctx.closePath();
        ctx.fillStyle = pal.panel;
        ctx.globalAlpha = 1;
        ctx.fill();
        ctx.strokeStyle = pal.ink;
        ctx.globalAlpha = 0.4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = pal.ink;
        ctx.globalAlpha = 0.22;
        for (var hx = -w2; hx < w2; hx += 7 * s) {
          ctx.beginPath();
          ctx.moveTo(cx + hx, y);
          ctx.lineTo(cx + hx + 20 * s, y + 34 * s);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }

      for (var i = 3; i >= 0; i--) {
        var y = base - i * (78 + spread) * s;
        var alphaTone = i === 3 ? pal.accent : pal.panel;
        plate(y, 138 - i * 15, 84 - i * 6, pal.panel, i === 3 ? alphaTone : pal.line, i);
        ctx.globalAlpha = 1;
        /* plate label rule */
        ctx.beginPath();
        ctx.moveTo(cx - (138 - i * 15) * s, y);
        ctx.lineTo(cx - (138 - i * 15) * s - 18 * s, y);
        ctx.strokeStyle = i === 3 ? pal.accent : pal.line;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      /* datum rods with 16px ticks */
      for (var rod = -1; rod <= 1; rod += 2) {
        var rx = cx + rod * 96 * s;
        var top = base - 3 * (78 + spread) * s - 34 * s;
        ctx.beginPath();
        ctx.moveTo(rx, top);
        ctx.lineTo(rx, base + 46 * s);
        ctx.strokeStyle = pal.line;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1;
        ctx.stroke();
        for (var ty = top; ty < base + 46 * s; ty += 11 * s) {
          ctx.beginPath();
          ctx.moveTo(rx - 3 * s, ty);
          ctx.lineTo(rx + 3 * s, ty);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      /* release line, held short */
      var rel = base + 34 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 190 * s, rel);
      ctx.lineTo(cx + 190 * s, rel);
      ctx.setLineDash([7 * s, 7 * s]);
      ctx.strokeStyle = pal.alert;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      /* arrestor jaw above the release line */
      var jawY = base - 2 * (78 + spread) * s - 26 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 30 * s, jawY);
      ctx.lineTo(cx + 30 * s, jawY);
      ctx.lineTo(cx + 21 * s, jawY + 20 * s);
      ctx.lineTo(cx - 21 * s, jawY + 20 * s);
      ctx.closePath();
      ctx.fillStyle = pal.alert;
      ctx.globalAlpha = 0.95;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx, jawY + 20 * s);
      ctx.lineTo(cx, rel);
      ctx.setLineDash([3 * s, 5 * s]);
      ctx.strokeStyle = pal.alert;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    },

    /* Optical bench: barrel, aperture, collimated beam stopped at a shutter. */
    bench: function (ctx, w, h, pal, p, o) {
      var cx = w * o.cx, cy = h * 0.47, s = Math.min(w, h) / 470;
      ring(ctx, cx, cy, 168 * s, pal.line, 1, 0.95);
      ring(ctx, cx, cy, 108 * s, pal.line, 1, 0.85);
      for (var t = 0; t < 72; t++) {
        var ta = (t / 72) * Math.PI * 2;
        var long = t % 6 === 0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ta) * 168 * s, cy + Math.sin(ta) * 168 * s);
        ctx.lineTo(cx + Math.cos(ta) * (168 - (long ? 14 : 7)) * s, cy + Math.sin(ta) * (168 - (long ? 14 : 7)) * s);
        ctx.strokeStyle = long ? pal.accent : pal.line;
        ctx.globalAlpha = long ? 0.85 : 0.6;
        ctx.lineWidth = long ? 1.2 : 0.7;
        ctx.stroke();
      }
      for (var b = 0; b < 12; b++) {
        var a = (b / 12) * Math.PI * 2 + 0.18;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 108 * s, cy + Math.sin(a) * 108 * s);
        ctx.lineTo(cx + Math.cos(a + 0.4) * 46 * s, cy + Math.sin(a + 0.4) * 46 * s);
        ctx.strokeStyle = pal.line;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ring(ctx, cx, cy, 34 * s, pal.accent, 2, 1);
      ring(ctx, cx, cy, 8 * s, pal.accent, 1.4, 0.9);

      /* incoming beam and its stop */
      ctx.beginPath();
      ctx.moveTo(cx - 34 * s, cy);
      ctx.lineTo(cx - 230 * s, cy);
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 34 * s, cy);
      ctx.lineTo(cx + 230 * s, cy);
      ctx.strokeStyle = pal.alert;
      ctx.globalAlpha = 1;
      ctx.setLineDash([2 * s, 6 * s]);
      ctx.stroke();
      ctx.setLineDash([]);

      /* shutter */
      ctx.beginPath();
      ctx.rect(cx + 128 * s, cy - 30 * s, 9 * s, 60 * s);
      ctx.fillStyle = pal.alert;
      ctx.globalAlpha = 1;
      ctx.fill();
      ctx.beginPath();
      ctx.rect(cx + 128 * s, cy - 30 * s, 9 * s, 60 * s);
      ctx.strokeStyle = pal.ground;
      ctx.globalAlpha = 0.6;
      ctx.stroke();

      /* reference pips */
      for (var r = 0; r < 4; r++) {
        ring(ctx, cx - (214 + r * 26) * s, cy, 7 * s, pal.line, 1, 0.7);
      }
      ctx.globalAlpha = 1;
    },

    /* Ledger lattice: fine ruling, column rules, a held stamp. */
    lattice: function (ctx, w, h, pal, p, o) {
      var step = 24;
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 0.8;
      for (var x = 0; x <= w; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (var y = 0; y <= h; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      var colW = w * 0.78 / 4, left = w * 0.08;
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.2;
      for (var c = 1; c < 5; c++) {
        ctx.beginPath();
        ctx.moveTo(left + c * colW, h * 0.12);
        ctx.lineTo(left + c * colW, h * 0.88);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(left, h * 0.12); ctx.lineTo(left + colW * 4, h * 0.12);
      ctx.moveTo(left, h * 0.88); ctx.lineTo(left + colW * 4, h * 0.88);
      ctx.stroke();

      ctx.globalAlpha = 0.35;
      ctx.fillStyle = pal.accent;
      for (var r = 0; r < 7; r++) {
        ctx.fillRect(left + colW * 0.1, h * 0.2 + r * 30, colW * 0.72, 5);
        ctx.fillRect(left + colW * 1.1, h * 0.2 + r * 30, colW * 0.34, 5);
        ctx.fillRect(left + colW * 2.1, h * 0.2 + r * 30, colW * 0.56, 5);
      }
      ctx.globalAlpha = 1;

      var sx = w * 0.66, sy = h * 0.68;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.1);
      ctx.strokeStyle = pal.alert;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.95;
      ctx.strokeRect(-80, -30, 160, 60);
      ctx.font = "600 20px 'IBM Plex Mono', monospace";
      ctx.fillStyle = pal.alert;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("HELD", 0, 1);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  };

  /* ---------------------------------------------------------------- canvas loop */

  var canvas = document.getElementById("art");
  var ctx = canvas.getContext("2d");
  var progress = reduced ? 1 : 0;
  var started = 0;
  var dims = { w: 1, h: 1 };

  /* Poster compositions carry the instrument to the right of the copy column. */
  function artOrigin() {
    return { cx: V.layout === "poster" ? 0.78 : V.layout === "console" ? 0.5 : 0.5 };
  }

  function size() {
    var box = canvas.parentElement.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(box.width));
    var h = Math.max(1, Math.round(box.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dims = { w: w, h: h };
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, dims.w, dims.h);
    var pal = palette();
    var painter = paint[V.art] || paint.guilloche;
    painter(ctx, dims.w, dims.h, pal, progress, artOrigin());
  }

  function frame(now) {
    if (!started) started = now;
    var t = Math.min(1, (now - started) / 1100);
    progress = 1 - Math.pow(1 - t, 3);
    draw();
    if (t < 1) requestAnimationFrame(frame);
    else root.dataset.settled = "true";
  }

  size();
  var ro = new ResizeObserver(function () {
    var box = canvas.parentElement.getBoundingClientRect();
    if (!box.width) return;
    size();
  });
  ro.observe(canvas.parentElement);

  if (reduced) {
    root.dataset.settled = "true";
    draw();
  } else {
    requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------------- tuned extras */

  var bar = document.querySelector(".progress");
  if (V.tune && bar) {
    var onScroll = function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ")";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  window.__lab = { id: V.id, layout: V.layout, theme: V.theme, art: V.art, tune: Boolean(V.tune) };
})();
