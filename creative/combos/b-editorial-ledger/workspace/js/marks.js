// Seven states, each = text label + a SQUARE mark whose shape differs (never colour alone).
export const STATES = {
  observed:               { label: "Observed",               cls: "s-observed" },
  proposed:               { label: "Proposed",               cls: "s-proposed" },
  awaiting_evidence:      { label: "Awaiting evidence",      cls: "s-awaiting-evidence" },
  awaiting_authorization: { label: "Awaiting authorization", cls: "s-awaiting-authorization" },
  blocked:                { label: "Blocked",                cls: "s-blocked" },
  authorized:             { label: "Authorized",             cls: "s-authorized" },
  executed:               { label: "Executed",               cls: "s-executed" },
};
export const STATE_ORDER = Object.keys(STATES);
const R = '<rect class="mark-line" x="1.5" y="1.5" width="13" height="13"/>';
const CHECK = '<path d="M4.2 8.4 L7 11 L11.8 5" fill="none" stroke-width="2" stroke="';
const SHAPES = {
  observed: R,
  proposed: R + '<rect class="mark-fill" x="1.5" y="1.5" width="6.5" height="13"/>',
  awaiting_evidence: '<rect class="mark-line" x="1.5" y="1.5" width="13" height="13" stroke-dasharray="3 2"/><rect class="mark-fill" x="6" y="6" width="4" height="4"/>',
  awaiting_authorization: R + '<rect class="mark-line" x="5" y="5" width="6" height="6"/>',
  blocked: '<rect class="mark-fill" x="0.5" y="0.5" width="15" height="15"/><path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="var(--paper)" stroke-width="2"/>',
  authorized: R + CHECK + 'currentColor"/>',
  executed: '<rect class="mark-fill" x="0.5" y="0.5" width="15" height="15"/>' + CHECK + 'var(--paper)"/>',
};
export function stateMark(key, opts = {}) {
  const s = STATES[key]; if (!s) return "";
  const text = opts.label || s.label;
  return `<span class="state ${s.cls}" data-state="${key}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${SHAPES[key]}</svg><span>${text}</span></span>`;
}
