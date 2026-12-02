/**
 * money.js — Single deterministic integer-cents formatter & shared status marks.
 * NEVER uses toFixed for money. Negatives always use U+2212 (−).
 */

export function formatCents(cents) {
  if (!Number.isInteger(cents)) {
    throw new TypeError("formatCents requires integer cents, got " + String(cents));
  }
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const dStr = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const cStr = rem < 10 ? "0" + String(rem) : String(rem);
  return (neg ? "\u2212$" : "$") + dStr + "." + cStr;
}

export function sumCents(values) {
  let total = 0;
  for (const v of values) {
    if (!Number.isInteger(v)) {
      throw new TypeError("sumCents requires integer cents, got " + String(v));
    }
    total += v;
  }
  return total;
}

export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const ALL_STATES = [
  "Observed",
  "Proposed",
  "Awaiting evidence",
  "Awaiting authorization",
  "Blocked",
  "Authorized",
  "Executed"
];

export function statusMarkHtml(state, customLabel) {
  const safeState = ALL_STATES.includes(state) ? state : "Observed";
  const label = escapeHtml(customLabel || safeState);
  return (
    `<span class="status-mark" data-state="${escapeHtml(safeState)}">` +
    `<span class="status-mark__sq" aria-hidden="true"></span>` +
    `<span>${label}</span>` +
    `</span>`
  );
}
