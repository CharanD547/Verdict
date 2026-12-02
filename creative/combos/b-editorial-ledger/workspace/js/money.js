// The ONE money/rate format file. Money = integer cents. No toFixed, no floats, true minus U+2212.
export const MINUS = "\u2212";

export function assertCents(c) {
  if (!Number.isSafeInteger(c)) throw new TypeError("money must be integer cents, got " + c);
  return c;
}
const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pad = (n, w) => String(n).padStart(w, "0");

/** 49500 -> "$495.00"; -46100 -> "\u2212$461.00" */
export function fmtCents(c, opts = {}) {
  assertCents(c);
  const a = Math.abs(c);
  const body = "$" + group(String(Math.floor(a / 100))) + "." + pad(a % 100, 2);
  if (c < 0) return MINUS + body;
  return opts.plus && c > 0 ? "+" + body : body;
}
/** Whole-dollar variant for prose only, e.g. $1,261 (never used for ledger figures). */
export function fmtDollars(c) {
  assertCents(c);
  const a = Math.abs(c);
  if (a % 100 !== 0) return fmtCents(c);
  return (c < 0 ? MINUS : "") + "$" + group(String(a / 100));
}
export const sum = (...xs) => xs.reduce((a, b) => assertCents(a) + assertCents(b), 0);
export const tenPercent = (c) => Math.floor(assertCents(c) / 10); // truncating integer division

/** basis points: 4343 -> "43.43%" */
export function fmtBp(bp) {
  const a = Math.abs(bp);
  return (bp < 0 ? MINUS : "") + Math.floor(a / 100) + "." + pad(a % 100, 2) + "%";
}
/** units of 1e-4 percent: 71163 -> "7.1163%" */
export function fmtPctE4(v) {
  const a = Math.abs(v);
  return (v < 0 ? MINUS : "") + Math.floor(a / 10000) + "." + pad(a % 10000, 4) + "%";
}
/** percentage-point difference in 1e-4 units: 125 -> "0.0125 pp" */
export function fmtPpE4(v) {
  const a = Math.abs(v);
  return (v < 0 ? MINUS : "+") + Math.floor(a / 10000) + "." + pad(a % 10000, 4) + " pp";
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
