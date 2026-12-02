/**
 * dither.js — Direct MIT port of dithercn (github.com/opencoredev/dithercn)
 * 4x4 Bayer ordered dithering pattern + deterministic SVG bar charts for Evidence tab.
 * Texture stays strictly inside SVG bar geometry; numeric readouts sit on solid backgrounds.
 */

import { escapeHtml, formatCents } from "./money.js";

// Normalized 4x4 Bayer ordered-dither matrix (from dithercn matrices.ts, MIT)
export const BAYER_4 = [
  [0 / 16, 8 / 16, 2 / 16, 10 / 16],
  [12 / 16, 4 / 16, 14 / 16, 6 / 16],
  [3 / 16, 11 / 16, 1 / 16, 9 / 16],
  [15 / 16, 7 / 16, 13 / 16, 5 / 16]
];

/**
 * Generate an SVG <pattern> definition using the dithercn Bayer matrix algorithm.
 */
export function buildBayerPatternDef(id, intensity, color, cellSize = 2) {
  const step = cellSize;
  const tile = step * 4;
  let rects = "";
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if (intensity > BAYER_4[y][x]) {
        rects += `<rect x="${x * step}" y="${y * step}" width="${step}" height="${step}" fill="${escapeHtml(color)}" />`;
      }
    }
  }
  return (
    `<pattern id="${escapeHtml(id)}" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse">` +
    rects +
    `</pattern>`
  );
}

/**
 * Render ordered-dithered SVG TRID tolerance bucket bars.
 * Values sit cleanly in tabular mono columns to the right — zero texture overlap on text.
 */
export function renderToleranceDitherChart(buckets) {
  const list = buckets || [];
  const maxCents = Math.max(
    100000,
    ...list.map((b) => Math.max(b.le_cents || 0, b.limit_cents || 0, b.cd_cents || 0))
  );

  const rowH = 56;
  const svgH = Math.max(120, list.length * rowH + 24);
  const svgW = 540;
  const barX = 128;
  const barMaxW = 280;

  let rowsSvg = "";
  list.forEach((b, idx) => {
    const y = 14 + idx * rowH;
    const leW = Math.round(((b.le_cents || 0) / maxCents) * barMaxW);
    const cdW = Math.round(((b.cd_cents || 0) / maxCents) * barMaxW);
    const limitX = barX + Math.round(((b.limit_cents || 0) / maxCents) * barMaxW);
    const hasBreach = (b.breach_cents || 0) > 0;
    const fillPattern = hasBreach ? "url(#dither-crimson)" : "url(#dither-brass)";

    rowsSvg += `
      <g>
        <text x="4" y="${y + 16}" fill="#d4dae4" font-family="Inter, sans-serif" font-size="11" font-weight="500">${escapeHtml(b.name)}</text>
        <text x="4" y="${y + 32}" fill="#9fa6b2" font-family="IBM Plex Mono, monospace" font-size="10">LE ${escapeHtml(formatCents(b.le_cents))}</text>

        <!-- LE baseline thin bar -->
        <rect x="${barX}" y="${y + 6}" width="${leW}" height="8" fill="url(#dither-slate)" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
        <!-- CD dithered bar -->
        <rect x="${barX}" y="${y + 18}" width="${cdW}" height="16" fill="${fillPattern}" stroke="${hasBreach ? "#c94b43" : "#c9a24b"}" stroke-width="1" />
        <!-- Tolerance cap rule -->
        <line x1="${limitX}" y1="${y + 2}" x2="${limitX}" y2="${y + 38}" stroke="#e6c77a" stroke-width="1.5" stroke-dasharray="3 2" />

        <!-- Clean solid tabular values on right margin -->
        <text x="${barX + barMaxW + 14}" y="${y + 18}" fill="#ffffff" font-family="IBM Plex Mono, monospace" font-size="11">${escapeHtml(formatCents(b.cd_cents))}</text>
        <text x="${barX + barMaxW + 14}" y="${y + 34}" fill="${hasBreach ? "#ffb9b4" : "#9fa6b2"}" font-family="IBM Plex Mono, monospace" font-size="10">${hasBreach ? "Cure " + escapeHtml(formatCents(b.breach_cents)) : "Within cap"}</text>
      </g>
    `;
  });

  return `
    <div class="dither-card">
      <div class="dither-card__head">
        <div>
          <div class="eyebrow">Ordered Bayer 4×4 Tolerance Strata</div>
          <div class="dither-card__title">LE Baseline vs. CD Disclosed &amp; Breach</div>
        </div>
        <span class="mono dither-card__cite">dithercn · MIT</span>
      </div>
      <svg class="dither-svg" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="TRID tolerance bucket dithered bar chart">
        <defs>
          ${buildBayerPatternDef("dither-slate", 0.36, "#9fa6b2", 2)}
          ${buildBayerPatternDef("dither-brass", 0.56, "#c9a24b", 2)}
          ${buildBayerPatternDef("dither-crimson", 0.68, "#c94b43", 2)}
        </defs>
        ${rowsSvg}
      </svg>
    </div>
  `;
}

/**
 * Render Scenario B DTI comparison chart (40.00% -> 43.43% vs 43.00% review threshold).
 */
export function renderDtiDitherChart(beforeStr, afterStr, thresholdStr) {
  const parsePct = (s) => Math.max(0, Math.min(60, parseFloat(String(s).replace("%", "")) || 0));
  const before = parsePct(beforeStr);
  const after = parsePct(afterStr);
  const thresh = parsePct(thresholdStr || "43.00%");
  const scaleMax = 55;
  const barX = 128;
  const barMaxW = 280;
  const toW = (v) => Math.round((v / scaleMax) * barMaxW);
  const threshX = barX + toW(thresh);
  const exceeds = after > thresh;

  return `
    <div class="dither-card">
      <div class="dither-card__head">
        <div>
          <div class="eyebrow">DTI Sensitivity Trajectory</div>
          <div class="dither-card__title">${escapeHtml(beforeStr)} → ${escapeHtml(afterStr)} vs. ${escapeHtml(thresholdStr)} Demo Review Threshold</div>
        </div>
        <span class="mono dither-card__cite">Review flag only</span>
      </div>
      <svg class="dither-svg" viewBox="0 0 540 120" role="img" aria-label="DTI trajectory chart comparing ${escapeHtml(beforeStr)} and ${escapeHtml(afterStr)} against ${escapeHtml(thresholdStr)} review threshold">
        <defs>
          ${buildBayerPatternDef("dither-dti-base", 0.38, "#5ca8c7", 2)}
          ${buildBayerPatternDef("dither-dti-warn", 0.62, exceeds ? "#c9a24b" : "#7ab98c", 2)}
        </defs>
        <text x="4" y="34" fill="#d4dae4" font-family="Inter, sans-serif" font-size="11">Baseline DTI</text>
        <rect x="${barX}" y="20" width="${toW(before)}" height="18" fill="url(#dither-dti-base)" stroke="#5ca8c7" stroke-width="1" />
        <text x="${barX + barMaxW + 14}" y="33" fill="#ffffff" font-family="IBM Plex Mono, monospace" font-size="11">${escapeHtml(beforeStr)}</text>

        <text x="4" y="76" fill="#d4dae4" font-family="Inter, sans-serif" font-size="11">Post-Exception</text>
        <rect x="${barX}" y="62" width="${toW(after)}" height="18" fill="url(#dither-dti-warn)" stroke="${exceeds ? "#e6c77a" : "#7ab98c"}" stroke-width="1" />
        <text x="${barX + barMaxW + 14}" y="75" fill="${exceeds ? "#e6c77a" : "#ffffff"}" font-family="IBM Plex Mono, monospace" font-size="11">${escapeHtml(afterStr)}</text>

        <!-- 43% Review Threshold Line -->
        <line x1="${threshX}" y1="10" x2="${threshX}" y2="96" stroke="#c94b43" stroke-width="1.5" stroke-dasharray="4 2" />
        <text x="${threshX - 4}" y="110" text-anchor="middle" fill="#ffb9b4" font-family="IBM Plex Mono, monospace" font-size="10">Demo Threshold ${escapeHtml(thresholdStr)} (Review, not eligibility)</text>
      </svg>
    </div>
  `;
}
