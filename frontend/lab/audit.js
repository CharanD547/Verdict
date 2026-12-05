/* Verdict lab — in-browser audit.
   Measures rendered evidence (contrast, hit targets, overflow, structure, weight)
   for a document and returns a plain object. Read-only; used by the review board. */
(function () {
  "use strict";

  function parse(rgb) {
    var m = rgb && rgb.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(",").map(function (x) { return parseFloat(x); });
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }

  function lum(c) {
    function ch(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function ratio(a, b) {
    var l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function blend(top, under) {
    var a = top.a == null ? 1 : top.a;
    return {
      r: top.r * a + under.r * (1 - a),
      g: top.g * a + under.g * (1 - a),
      b: top.b * a + under.b * (1 - a),
      a: 1
    };
  }

  var styleCache = null;
  function styleOf(win, el) {
    var key = el;
    var hit = styleCache && styleCache.get(key);
    if (hit) return hit;
    var value = win.getComputedStyle(el);
    if (styleCache) styleCache.set(key, value);
    return value;
  }

  function backgroundOf(el, win) {
    var layers = [];
    var node = el;
    while (node && node.nodeType === 1) {
      var bg = parse(styleOf(win, node).backgroundColor);
      if (bg && bg.a > 0) layers.push(bg);
      if (bg && bg.a >= 1) break;
      node = node.parentElement;
    }
    var base = parse(styleOf(win, el.ownerDocument.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
    var merged = layers.length ? layers[layers.length - 1] : base;
    for (var i = layers.length - 2; i >= 0; i--) merged = blend(layers[i], merged);
    return merged;
  }

  function visible(el, win) {
    var cs = styleOf(win, el);
    if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) < 0.05) return false;
    var r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  function auditDocument(doc) {
    styleCache = new WeakMap();
    var win = doc.defaultView;
    var body = doc.body;
    var result = {
      title: doc.title,
      url: doc.location.pathname,
      textSamples: 0,
      contrastMin: 99,
      contrastViolations: [],
      largeTextViolations: 0,
      targets: 0,
      smallTargets: [],
      overflowX: doc.documentElement.scrollWidth - doc.documentElement.clientWidth,
      headings: [],
      h1: 0,
      skips: 0,
      imagesWithoutAlt: 0,
      canvases: doc.querySelectorAll("canvas").length,
      bytes: 0,
      external: [],
      fonts: 0,
      links: doc.querySelectorAll("a[href]").length,
      textOverflow: [],
      outOfView: []
    };

    /* text contrast, sampled across block-level text elements */
    var nodes = doc.querySelectorAll("p, h1, h2, h3, h4, li, dt, dd, th, td, a, span, code, figcaption, caption, button");
    var seen = 0;
    for (var i = 0; i < nodes.length && seen < 300; i++) {
      var el = nodes[i];
      var ownText = Array.prototype.some.call(el.childNodes, function (n) {
        return n.nodeType === 3 && n.textContent.trim().length > 1;
      });
      if (!ownText || !visible(el, win)) continue;
      var cs = styleOf(win, el);
      var fg = parse(cs.color);
      if (!fg) continue;
      var bg = backgroundOf(el, win);
      var r = ratio(fg, bg);
      var size = parseFloat(cs.fontSize);
      var bold = parseInt(cs.fontWeight, 10) >= 700;
      var large = size >= 24 || (bold && size >= 18.66);
      var need = large ? 3 : 4.5;
      seen++;
      result.textSamples++;
      if (r < result.contrastMin) result.contrastMin = r;
      if (r < need) {
        var entry = { text: el.textContent.trim().slice(0, 42), ratio: Math.round(r * 100) / 100, size: size, need: need };
        if (result.contrastViolations.length < 8) result.contrastViolations.push(entry);
        if (large) result.largeTextViolations++;
      }
    }
    result.contrastMin = Math.round(result.contrastMin * 100) / 100;

    /* hit targets */
    var interactive = doc.querySelectorAll("a[href], button, input, select, textarea, summary");
    for (var j = 0; j < interactive.length; j++) {
      var t = interactive[j];
      if (!visible(t, win)) continue;
      result.targets++;
      var tr = t.getBoundingClientRect();
      if (tr.width < 44 || tr.height < 44) {
        if (result.smallTargets.length < 8) {
          result.smallTargets.push({
            el: t.tagName.toLowerCase(),
            label: (t.textContent || t.getAttribute("aria-label") || "").trim().slice(0, 28),
            w: Math.round(tr.width),
            h: Math.round(tr.height)
          });
        }
      }
    }

    /* text that overflows its own box: colliding figures, clipped labels */
    var textNodes = doc.querySelectorAll("dd, dt, h1, h2, h3, p, li, a, span, code, td, th, figcaption, button");
    for (var q = 0; q < textNodes.length; q++) {
      var node = textNodes[q];
      if (!visible(node, win)) continue;
      var cs2 = styleOf(win, node);
      if (cs2.overflow === "hidden" || cs2.overflowX === "hidden") continue;
      if (node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0) {
        if (result.textOverflow.length < 6) {
          result.textOverflow.push({
            text: (node.textContent || "").trim().slice(0, 26),
            box: Math.round(node.clientWidth),
            needs: Math.round(node.scrollWidth)
          });
        }
      }
    }

    /* elements painted outside the viewport (masked by overflow-x: hidden).
       Content inside a deliberate horizontal scroller is not a defect. */
    function inScroller(node) {
      var up = node.parentElement;
      while (up && up !== doc.body) {
        var ucs = styleOf(win, up);
        if (ucs.overflowX === "auto" || ucs.overflowX === "scroll") return true;
        up = up.parentElement;
      }
      return false;
    }

    var every = doc.querySelectorAll("main *, header *, footer *");
    for (var v = 0; v < every.length; v++) {
      var el2 = every[v];
      if (el2.classList.contains("skip") || !visible(el2, win)) continue;
      if (inScroller(el2)) continue;
      var rr = el2.getBoundingClientRect();
      if (rr.right > win.innerWidth + 2 || rr.left < -2) {
        if (result.outOfView.length < 6) {
          result.outOfView.push({
            el: el2.tagName.toLowerCase() + (el2.className ? "." + String(el2.className).split(" ")[0] : ""),
            right: Math.round(rr.right),
            width: Math.round(rr.width)
          });
        }
      }
    }

    /* heading structure */
    var hs = doc.querySelectorAll("h1, h2, h3, h4, h5, h6");
    var prev = 0;
    for (var k = 0; k < hs.length; k++) {
      var lvl = parseInt(hs[k].tagName.slice(1), 10);
      result.headings.push(lvl);
      if (lvl === 1) result.h1++;
      if (prev && lvl > prev + 1) result.skips++;
      prev = lvl;
    }

    /* images and media weight */
    var imgs = doc.querySelectorAll("img");
    for (var m = 0; m < imgs.length; m++) if (!imgs[m].hasAttribute("alt")) result.imagesWithoutAlt++;
    result.fonts = doc.fonts ? doc.fonts.size : 0;

    if (win.performance && win.performance.getEntriesByType) {
      var res = win.performance.getEntriesByType("resource");
      for (var n = 0; n < res.length; n++) {
        result.bytes += res[n].transferSize || res[n].encodedBodySize || 0;
        var host = "";
        try { host = new URL(res[n].name).host; } catch (e) { host = ""; }
        if (host && host !== win.location.host && result.external.indexOf(host) === -1) result.external.push(host);
      }
    }
    var nav = win.performance && win.performance.getEntriesByType ? win.performance.getEntriesByType("navigation")[0] : null;
    result.bytes += nav ? (nav.transferSize || nav.encodedBodySize || 0) : 0;

    return result;
  }

  window.__auditDocument = auditDocument;

  /* Composite score, 0-100, at two viewports. Full credit needs AAA contrast (7:1),
     no target under 44px, no overflow, one h1, no third-party origin and <250KB.
     AA-only contrast (4.5-7:1) earns partial credit; below AA earns none. */
  function contrastPoints(a, max) {
    if (a.contrastViolations.length) return Math.max(0, max - a.contrastViolations.length * 5);
    if (a.contrastMin >= 7) return max;
    if (a.contrastMin >= 4.5) return Math.round(max * 0.7);
    return 0;
  }

  window.__scoreAudit = function (audit) {
    var d = audit.desktop || audit;
    var m = audit.mobile || d;
    var s = 0;
    s += contrastPoints(d, 22);
    s += contrastPoints(m, 8);
    s += d.smallTargets.length === 0 ? 20 : Math.max(0, 20 - d.smallTargets.length * 4);
    s += m.smallTargets.length === 0 ? 10 : Math.max(0, 10 - m.smallTargets.length * 2);

    /* layout integrity: nothing clipped, nothing painted off-screen, no scroll */
    var integrity = 15;
    integrity -= Math.min(9, (d.textOverflow.length + m.textOverflow.length) * 3);
    integrity -= Math.min(9, (d.outOfView.length + m.outOfView.length) * 3);
    if (d.overflowX > 1 || m.overflowX > 1) integrity -= 3;
    s += Math.max(0, integrity);

    s += d.h1 === 1 && d.skips === 0 ? 10 : d.h1 === 1 ? 5 : 0;
    s += d.external.length === 0 ? 5 : 0;
    var kb = d.bytes / 1024;
    s += kb < 250 ? 10 : kb < 500 ? 6 : kb < 1000 ? 3 : 0;
    return Math.round(s);
  };
})();
