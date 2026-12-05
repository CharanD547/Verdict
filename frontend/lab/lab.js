/* Verdict lab — board logic: build cards from the variant list, scale previews,
   load measured scores, and expose a one-call audit over every frame. */
(function () {
  "use strict";

  var LIST = [
    "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11"
  ];

  var grid = document.getElementById("grid");
  var state = document.getElementById("score-state");

  function make(tag, props, text) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "class") el.className = props[k];
      else el.setAttribute(k, props[k]);
    });
    if (text != null) el.textContent = text;
    return el;
  }

  var cards = {};

  LIST.forEach(function (id) {
    var card = make("li", { class: "card", "data-id": id });
    var head = make("div", { class: "card-head" });
    head.appendChild(make("span", { class: "card-id" }, id.toUpperCase()));
    var tags = make("span", { class: "card-tags" });
    tags.appendChild(make("span", { class: "pill", "data-tag": "layout" }, "…"));
    tags.appendChild(make("span", { class: "pill", "data-tag": "theme" }, "…"));
    head.appendChild(tags);
    var score = make("span", { class: "score", "data-score": id }, "—");
    head.appendChild(score);
    card.appendChild(head);

    var shot = make("div", { class: "shot" });
    var frame = make("iframe", {
      src: "./variants/" + id + "/",
      title: "Preview of variant " + id,
      loading: "lazy",
      width: "1280",
      height: "900"
    });
    frame.setAttribute("scrolling", "no");
    frame.setAttribute("tabindex", "-1");
    shot.appendChild(frame);
    var cover = make("a", { class: "cover", href: "./variants/" + id + "/", "aria-label": "Open variant " + id + " full size" });
    shot.appendChild(cover);
    card.appendChild(shot);

    var foot = make("div", { class: "card-foot" });
    var metrics = make("span", { class: "metrics", "data-metrics": id }, "");
    foot.appendChild(metrics);
    foot.appendChild(make("a", { class: "open", href: "./variants/" + id + "/" }, "Open \u2197"));
    card.appendChild(foot);

    grid.appendChild(card);
    cards[id] = { card: card, shot: shot, frame: frame, score: score, metrics: metrics, tags: tags };
  });

  /* scale 1280x900 previews into their card */
  function scaleAll() {
    Object.keys(cards).forEach(function (id) {
      var c = cards[id];
      var w = c.shot.clientWidth;
      if (!w) return;
      var s = w / 1280;
      c.frame.style.transform = "scale(" + s + ")";
      c.shot.style.height = Math.round(900 * s) + "px";
    });
  }
  var ro = new ResizeObserver(scaleAll);
  Object.keys(cards).forEach(function (id) { ro.observe(cards[id].shot); });
  window.addEventListener("load", scaleAll);
  scaleAll();

  /* fill tags from each frame's config once it is ready (same origin) */
  function readTags() {
    Object.keys(cards).forEach(function (id) {
      var c = cards[id];
      try {
        var cfg = c.frame.contentWindow && c.frame.contentWindow.VERDICT_VARIANT;
        if (!cfg) return;
        c.tags.querySelector('[data-tag="layout"]').textContent = cfg.layout;
        c.tags.querySelector('[data-tag="theme"]').textContent = cfg.theme;
        c.tags.querySelector('[data-tag="layout"]').setAttribute("title", cfg.art + (cfg.tune ? " · tuned" : ""));
      } catch (e) { /* frame not ready */ }
    });
  }
  window.addEventListener("load", readTags);
  setInterval(readTags, 1200);

  /* ---------------------------------------------------------------- mobile probes
     11 variants + 2 baselines at 390x844, off-screen but laid out, so the narrow
     composition is measured rather than assumed. */

  var host = document.querySelector(".host");
  var mobile = {};
  LIST.concat(["dossier", "workspace"]).forEach(function (id) {
    if (id === "dossier" || id === "workspace") return;
    var frame = make("iframe", {
      src: "./variants/" + id + "/", width: "390", height: "844", loading: "eager",
      title: "Mobile probe " + id
    });
    frame.setAttribute("tabindex", "-1");
    frame.dataset.probe = id;
    host.appendChild(frame);
    mobile[id] = frame;
  });
  ["dossier", "workspace"].forEach(function (id) {
    var frame = make("iframe", {
      src: "/" + id + "/", width: "390", height: "844", loading: "eager",
      title: "Mobile probe " + id
    });
    frame.setAttribute("tabindex", "-1");
    frame.dataset.probe = "m-" + id;
    host.appendChild(frame);
    mobile["m-" + id] = frame;
  });

  /* ---------------------------------------------------------------- audit API */

  function auditFrame(frame) {
    var doc = frame && frame.contentDocument;
    if (!doc || !doc.body || !window.__auditDocument) return null;
    return window.__auditDocument(doc);
  }

  window.__labAudit = function () {
    var out = { viewport: { width: window.innerWidth, height: window.innerHeight }, variants: {}, baseline: {} };
    Object.keys(cards).forEach(function (id) {
      var desktop = auditFrame(cards[id].frame);
      var narrow = auditFrame(mobile[id]);
      if (!desktop) return;
      var pair = { desktop: desktop, mobile: narrow || desktop };
      pair.score = window.__scoreAudit(pair);
      out.variants[id] = pair;
    });
    ["dossier", "workspace"].forEach(function (name) {
      var desktop = auditFrame(document.getElementById("probe-" + name));
      var narrow = auditFrame(mobile["m-" + name]);
      if (!desktop) return;
      var pair = { desktop: desktop, mobile: narrow || desktop };
      pair.score = window.__scoreAudit(pair);
      out.baseline[name] = pair;
    });
    return out;
  };

  /* ---------------------------------------------------------------- scores */

  function weight(kb) { return kb >= 1024 ? (kb / 1024).toFixed(1) + " MB" : Math.round(kb) + " KB"; }

  function paintCard(id, entry) {
    var c = cards[id];
    if (!c || !entry || !entry.desktop) return;
    var d = entry.desktop;
    var m = entry.mobile || d;
    var score = entry.score;
    c.score.textContent = score + "/100";
    c.score.dataset.band = score >= 95 ? "top" : score >= 85 ? "good" : "weak";
    c.metrics.textContent = "";
    [
      ["contrast", d.contrastMin.toFixed(2) + ":1"],
      ["mobile", m.contrastMin.toFixed(2) + ":1"],
      ["targets", (d.smallTargets.length + m.smallTargets.length) || "ok"],
      ["weight", weight(d.bytes / 1024)]
    ].forEach(function (pair) {
      var el = make("span", {});
      el.appendChild(document.createTextNode(pair[0] + " "));
      el.appendChild(make("b", {}, String(pair[1])));
      c.metrics.appendChild(el);
    });
  }

  function paintBaseline(entries) {
    var body = document.querySelector("#baseline-table tbody");
    body.textContent = "";
    var rows = [
      ["Current dossier", entries.dossier, "The shipped homepage at /dossier/"],
      ["Current workspace", entries.workspace, "The app shell at /workspace/ (start view)"]
    ];
    rows.forEach(function (row) {
      var entry = row[1];
      if (!entry || !entry.desktop) return;
      var d = entry.desktop;
      var m = entry.mobile || d;
      var tr = make("tr", {});
      tr.appendChild(make("th", { scope: "row" }, row[0]));
      tr.appendChild(make("td", { class: "num" }, entry.score + "/100"));
      tr.appendChild(make("td", { class: "num" }, d.contrastMin.toFixed(2) + ":1"));
      tr.appendChild(make("td", { class: "num" }, String(d.smallTargets.length + m.smallTargets.length)));
      tr.appendChild(make("td", { class: "num" }, weight(d.bytes / 1024)));
      tr.appendChild(make("td", {}, row[2]));
      body.appendChild(tr);
    });
  }

  /* Measure in this browser, one variant at a time so the page stays responsive,
     and paint each card as its numbers land. Nothing comes from a stored run. */
  function whenFramesReady(done) {
    var started = Date.now();
    (function poll() {
      var previews = Object.keys(cards).map(function (id) { return cards[id].frame; });
      var probes = Array.prototype.slice.call(document.querySelectorAll(".host iframe"));
      var ready = previews.concat(probes).every(function (f) {
        return f.contentDocument && f.contentDocument.readyState === "complete";
      });
      if (ready && window.__labAudit) return done();
      if (Date.now() - started > 25000) return done();
      setTimeout(poll, 300);
    })();
  }

  /* Fonts are shared across variants and arrive from cache on every page after
     the first, so resource timing reports 0 for them. Weight the shared sheet
     once over HTTP and charge it to each variant, or every page looks lighter
     than a cold first visit. */
  function measureSharedFonts() {
    var sheetUrl = new URL("./fonts.css", location.href).href;
    return fetch(sheetUrl, { cache: "no-store" })
      .then(function (response) {
        var sheetBytes = +(response.headers.get("content-length") || 0);
        return response.text().then(function (text) {
          var urls = [];
          text.replace(/url\((['"]?)([^'")]+)\1\)/g, function (all, quote, path) {
            urls.push(path);
            return all;
          });
          return Promise.all(urls.map(function (path) {
            return fetch(new URL(path, sheetUrl).href, { method: "HEAD", cache: "no-store" })
              .then(function (r) { return +(r.headers.get("content-length") || 0); })
              .catch(function () { return 0; });
          })).then(function (sizes) {
            return sheetBytes + sizes.reduce(function (sum, n) { return sum + n; }, 0);
          });
        });
      })
      .catch(function () { return 0; });
  }

  measureSharedFonts().then(function (sharedBytes) {
    whenFramesReady(function () {
      var ids = Object.keys(cards);
      var results = {};
      var index = 0;
      var attempts = {};
      state.textContent = "Measuring in this browser…";

      (function step() {
        if (index < ids.length) {
          var id = ids[index++];
          try {
            var desktop = auditFrame(cards[id].frame);
            var narrow = auditFrame(mobile[id]);
            var tries = attempts[id] || 0;
            /* a frame that has not painted yet reports no text and no bytes */
            if (!desktop || desktop.textSamples === 0 || desktop.bytes === 0) {
              if (tries < 4) {
                attempts[id] = tries + 1;
                index -= 1;
                return setTimeout(step, 700);
              }
            }
            if (desktop) {
              desktop.bytes += sharedBytes;
              if (narrow) narrow.bytes += sharedBytes;
              var entry = { desktop: desktop, mobile: narrow || desktop };
              entry.score = window.__scoreAudit(entry);
              results[id] = entry;
              paintCard(id, entry);
              state.textContent = "Measured " + index + " / " + ids.length + " in this browser";
            }
          } catch (error) {
            /* keep going: one unreadable frame must not stop the board */
          }
          return setTimeout(step, 20);
        }

      var baseline = {};
      ["dossier", "workspace"].forEach(function (name) {
        try {
          var d = auditFrame(document.getElementById("probe-" + name));
          var m = auditFrame(mobile["m-" + name]);
          if (!d) return;
          var pair = { desktop: d, mobile: m || d };
          pair.score = window.__scoreAudit(pair);
          baseline[name] = pair;
        } catch (error) { /* baseline is optional evidence */ }
      });
        paintBaseline(baseline);
        state.textContent = "Measured in this browser · " + ids.length + " variants · 1440 and 390 px · shared fonts charged";
        window.__labScores = { variants: results, baseline: baseline, sharedFontBytes: sharedBytes };
      })();
    });
  });
})();
