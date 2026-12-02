// Deterministic figures, derived from fixture inputs in integer cents. Never from a model, never animated.
import { sum, tenPercent } from "./money.js";

export function computeTolerances(loan) {
  const lines = loan.fee_lines || [];
  const zero = lines.filter((l) => l.tolerance === "zero");
  const ten = lines.filter((l) => l.tolerance === "ten");
  const boxA = sum(0, ...zero.map((l) => l.cd_cents - l.le_cents).map((d) => Math.max(d, 0)));
  const bucketLe = sum(0, ...ten.map((l) => l.le_cents));
  const bucketCd = sum(0, ...ten.map((l) => l.cd_cents));
  const bucketDelta = bucketCd - bucketLe;
  const bucketAllowed = tenPercent(bucketLe);
  const bucketExcess = Math.max(bucketDelta - bucketAllowed, 0);
  const cureTotal = sum(boxA, bucketExcess);           // $495.00 + $120.00 = $615.00
  const fcUnderstatement = loan.finance_charge_understatement_cents || 0; // separate, NEVER netted
  const aprDeltaE4 = loan.apr ? loan.apr.computed_pct_e4 - loan.apr.disclosed_pct_e4 : 0;
  return { boxA, bucketLe, bucketCd, bucketDelta, bucketAllowed, bucketExcess, cureTotal, fcUnderstatement, aprDeltaE4 };
}

export function dtiOutcome(dti) {
  // Review flag only; never an eligibility decision.
  return dti.after_bp > dti.threshold_bp ? "review" : "within";
}
