/**
 * state-marks.js — Accessible 7-state mark + label renderer.
 * Rule: NEVER use colour alone to communicate state.
 * Every state pairs a distinct 14x14 SVG geometric symbol with text.
 */

export const ALL_STATES = [
  "Observed",
  "Proposed",
  "Awaiting evidence",
  "Awaiting authorization",
  "Blocked",
  "Authorized",
  "Executed",
];

const STATE_CONFIG = {
  Observed: {
    cls: "state-observed",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
      <circle cx="8" cy="8" r="2" fill="currentColor"/>
    </svg>`,
  },
  Proposed: {
    cls: "state-proposed",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <polygon points="8,1.5 14.5,8 8,14.5 1.5,8" fill="none" stroke="currentColor" stroke-width="1.5"/>
    </svg>`,
  },
  "Awaiting evidence": {
    cls: "state-awaiting-evidence",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
      <path d="M8 2.5 A5.5 5.5 0 0 1 8 13.5 Z" fill="currentColor"/>
    </svg>`,
  },
  "Awaiting authorization": {
    cls: "state-awaiting-auth",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.4"/>
      <circle cx="8" cy="8" r="2.7" fill="none" stroke="currentColor" stroke-width="1.4"/>
    </svg>`,
  },
  Blocked: {
    cls: "state-blocked",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <polygon points="5,1.5 11,1.5 14.5,5 14.5,11 11,14.5 5,14.5 1.5,11 1.5,5" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <line x1="5.5" y1="5.5" x2="10.5" y2="10.5" stroke="currentColor" stroke-width="1.6"/>
      <line x1="10.5" y1="5.5" x2="5.5" y2="10.5" stroke="currentColor" stroke-width="1.6"/>
    </svg>`,
  },
  Authorized: {
    cls: "state-authorized",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <polygon points="8,1.5 14.5,8 8,14.5 1.5,8" fill="none" stroke="currentColor" stroke-width="1.5"/>
      <path d="M5.5 8.1L7.3 9.9L10.7 6.3" fill="none" stroke="currentColor" stroke-width="1.6"/>
    </svg>`,
  },
  Executed: {
    cls: "state-executed",
    svg: `<svg class="state-svg" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"/>
      <path d="M4.8 8.2L7.1 10.5L11.4 5.7" fill="none" stroke="currentColor" stroke-width="1.6"/>
    </svg>`,
  },
};

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderStateMark(state, extraText = "") {
  const cfg = STATE_CONFIG[state] || STATE_CONFIG.Observed;
  const label = extraText ? `${state} · ${extraText}` : state;
  return `<span class="state-badge ${cfg.cls}" data-state-label="${escapeHtml(state)}">${cfg.svg}<span>${escapeHtml(label)}</span></span>`;
}

export function renderStateLegend() {
  return `<div class="state-legend" aria-label="Seven compliance states legend">
    <span class="legend-kicker">7 STATES (MARK + TEXT):</span>
    ${ALL_STATES.map((s) => renderStateMark(s)).join("")}
  </div>`;
}
