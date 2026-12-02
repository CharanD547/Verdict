// Shared presentational helpers (HTML strings). No figure here is animated.
import { fmtCents, fmtPctE4, fmtPpE4, esc } from "./money.js";
import { computeTolerances } from "./compute.js";
import { STATE_ORDER, stateMark } from "./marks.js";

export const fig = (text, cls = "") => `<span class="fig ${cls}">${esc(text)}</span>`;
export const money = (c, cls = "") => fig(fmtCents(c), (c < 0 ? "neg " : "") + cls);

export function pageHead({ kicker, title, dek, extra = "" }) {
  return `<header class="page-head"><p class="kicker">${kicker}</p><h1 class="hed page-hed">${title}</h1>${dek ? `<p class="dek">${dek}</p>` : ""}${extra}</header>`;
}

/** Four-metric row: $495 / $120 / $615 / APR. Plain type, no motion. */
export function metricsRow(loan) {
  const c = computeTolerances(loan);
  const feeOrig = loan.fee_lines.find((l) => l.tolerance === "zero");
  return `<section class="metrics" aria-label="Figures for ${loan.id}">
    <div class="metric"><p class="label">Box A zero-tolerance breach</p><p class="metric-fig fig neg">${fmtCents(c.boxA)}</p>
      <p class="metric-sub">${feeOrig ? `LE ${fig(fmtCents(feeOrig.le_cents))} → CD ${fig(fmtCents(feeOrig.cd_cents))}` : ""}</p></div>
    <div class="metric"><p class="label">10% bucket excess</p><p class="metric-fig fig neg">${fmtCents(c.bucketExcess)}</p>
      <p class="metric-sub">Change ${fig(fmtCents(c.bucketDelta))} − allowed ${fig(fmtCents(c.bucketAllowed))}</p></div>
    <div class="metric metric-total"><p class="label">Total lender cure held</p><p class="metric-fig fig">${fmtCents(c.cureTotal)}</p>
      <p class="metric-sub">${fig(fmtCents(c.boxA))} + ${fig(fmtCents(c.bucketExcess))} = ${fig(fmtCents(c.cureTotal))}</p></div>
    <div class="metric"><p class="label">APR disclosed → computed</p>
      <p class="metric-fig metric-apr fig"><span class="apr-from">${fmtPctE4(loan.apr.disclosed_pct_e4)} <span aria-hidden="true">→</span><span class="sr-only"> to </span></span><span>${fmtPctE4(loan.apr.computed_pct_e4)}</span></p>
      <p class="metric-sub">${fig(fmtPpE4(c.aprDeltaE4))}, regular-APR check passes</p></div>
  </section>
  <p class="separate"><span class="label">Separate figure, never netted</span> Finance-charge understatement ${money(c.fcUnderstatement)} <span class="muted">is reported on its own and is not subtracted from, or added to, the ${fig(fmtCents(c.cureTotal))} cure.</span></p>`;
}

export function stateLegend() {
  return `<ul class="legend" aria-label="The seven states">${STATE_ORDER.map((s) => `<li>${stateMark(s)}</li>`).join("")}</ul>`;
}

export function relExpiry(iso, nowIso) {
  const ms = Date.parse(iso) - Date.parse(nowIso);
  if (ms <= 0) return "expired";
  const h = Math.floor(ms / 3600000);
  return h >= 48 ? `in ${Math.floor(h / 24)}d ${h % 24}h` : `in ${h}h`;
}

export function who(p) { return `<span class="who">${esc(p.name)}<span class="role">${esc(p.role)}</span></span>`; }
export function hashStamp(h, cls = "") { return `<span class="stamp ${cls}" data-hash>${esc(h)}</span>`; }
export const shortHash = (h) => h.slice(0, 8) + "\u2026" + h.slice(-8);
