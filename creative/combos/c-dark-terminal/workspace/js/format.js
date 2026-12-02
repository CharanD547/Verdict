/**
 * format.js — THE ONLY formatting & exact integer arithmetic module for COMBO C.
 *
 * Rules:
 *   - Money is strictly integer cents (safe integers).
 *   - Rates (APR / DTI) are strictly integer scaled units:
 *       * APR in ten-thousandths of a percent (1e-4 %): 7.1163% -> 71163, 7.1288% -> 71288
 *       * DTI in hundredths of a percent (bps, 1e-2 %): 40.00% -> 4000, 43.43% -> 4343
 *   - NEVER use floating-point formatting or decimal-rounding methods.
 *   - ALWAYS use true Unicode minus sign U+2212 ('\u2212') for negative values.
 */

export const MINUS = "\u2212";

function assertSafeInt(value, label = "value") {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new TypeError(`Expected safe integer for ${label}, got ${String(value)}`);
  }
}

function groupThousands(intStr) {
  let out = "";
  let count = 0;
  for (let i = intStr.length - 1; i >= 0; i -= 1) {
    if (count > 0 && count % 3 === 0) {
      out = "," + out;
    }
    out = intStr[i] + out;
    count += 1;
  }
  return out;
}

/**
 * Exact sum of integer cents values.
 * @param {...number} centsValues
 * @returns {number}
 */
export function sumCents(...centsValues) {
  let total = 0;
  for (let i = 0; i < centsValues.length; i += 1) {
    assertSafeInt(centsValues[i], `centsValues[${i}]`);
    total += centsValues[i];
    assertSafeInt(total, "running sum");
  }
  return total;
}

/**
 * Exact difference (a - b) in integer cents.
 * @param {number} aCents
 * @param {number} bCents
 * @returns {number}
 */
export function diffCents(aCents, bCents) {
  assertSafeInt(aCents, "aCents");
  assertSafeInt(bCents, "bCents");
  const d = aCents - bCents;
  assertSafeInt(d, "diff");
  return d;
}

/**
 * Format integer cents to USD string without float division or decimal rounding.
 * Negatives use U+2212 ('\u2212'), e.g. -46100 -> "\u2212$461.00".
 * @param {number} cents
 * @param {{ signed?: boolean }} [opts]
 * @returns {string}
 */
export function formatCents(cents, opts = {}) {
  assertSafeInt(cents, "cents");
  const signed = Boolean(opts && opts.signed);
  const abs = cents < 0 ? -cents : cents;
  const whole = Math.trunc(abs / 100);
  const frac = abs % 100;
  const fracStr = frac < 10 ? `0${frac}` : `${frac}`;
  const formatted = `$${groupThousands(String(whole))}.${fracStr}`;

  if (cents < 0) {
    return `${MINUS}${formatted}`;
  }
  if (signed && cents > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

/**
 * Format scaled integer decimal without floats or decimal rounding.
 * Example: formatScaledInt(71163, 4) -> "7.1163"
 * Example: formatScaledInt(-125, 4, { signed: true }) -> "\u22120.0125"
 * @param {number} rawInt
 * @param {number} scaleDigits
 * @param {{ signed?: boolean, suffix?: string }} [opts]
 * @returns {string}
 */
export function formatScaledInt(rawInt, scaleDigits, opts = {}) {
  assertSafeInt(rawInt, "rawInt");
  assertSafeInt(scaleDigits, "scaleDigits");
  if (scaleDigits < 0 || scaleDigits > 8) {
    throw new RangeError(`scaleDigits out of range: ${scaleDigits}`);
  }
  const signed = Boolean(opts && opts.signed);
  const suffix = opts && opts.suffix ? opts.suffix : "";
  const abs = rawInt < 0 ? -rawInt : rawInt;

  let base = 1;
  for (let i = 0; i < scaleDigits; i += 1) {
    base *= 10;
  }

  const whole = Math.trunc(abs / base);
  const frac = abs % base;
  const fracStr = scaleDigits > 0 ? `.${String(frac).padStart(scaleDigits, "0")}` : "";
  const body = `${groupThousands(String(whole))}${fracStr}${suffix}`;

  if (rawInt < 0) {
    return `${MINUS}${body}`;
  }
  if (signed && rawInt > 0) {
    return `+${body}`;
  }
  return body;
}

/**
 * Format APR stored in 1e-4 % integer units (e.g. 71163 -> "7.1163%").
 * @param {number} aprTenThousandths
 * @returns {string}
 */
export function formatApr(aprTenThousandths) {
  return formatScaledInt(aprTenThousandths, 4, { suffix: "%" });
}

/**
 * Format APR delta stored in 1e-4 % integer units (e.g. 125 -> "+0.0125 pp").
 * @param {number} deltaTenThousandths
 * @returns {string}
 */
export function formatAprDelta(deltaTenThousandths) {
  return formatScaledInt(deltaTenThousandths, 4, { signed: true, suffix: " pp" });
}

/**
 * Format DTI percentage stored in 1e-2 % integer units (e.g. 4343 -> "43.43%").
 * @param {number} dtiBps
 * @returns {string}
 */
export function formatDti(dtiBps) {
  return formatScaledInt(dtiBps, 2, { suffix: "%" });
}

/**
 * Format DTI delta stored in 1e-2 % integer units (e.g. 343 -> "+3.43 pp").
 * @param {number} deltaBps
 * @returns {string}
 */
export function formatDtiDelta(deltaBps) {
  return formatScaledInt(deltaBps, 2, { signed: true, suffix: " pp" });
}

/**
 * Compute deterministic cure equation string from Box A + 10% Bucket Excess in cents.
 * Always shows the computed sum, never typed text.
 * @param {number} boxACents
 * @param {number} bucketExcessCents
 * @returns {{ boxA: string, bucket: string, totalCents: number, total: string, equation: string }}
 */
export function computeCureBreakdown(boxACents, bucketExcessCents) {
  const totalCents = sumCents(boxACents, bucketExcessCents);
  const boxA = formatCents(boxACents);
  const bucket = formatCents(bucketExcessCents);
  const total = formatCents(totalCents);
  return {
    boxA,
    bucket,
    totalCents,
    total,
    equation: `${boxA} + ${bucket} = ${total}`,
  };
}

/**
 * Format short hash prefix with ellipsis.
 * @param {string} hash
 * @param {number} [len]
 * @returns {string}
 */
export function shortHash(hash, len = 14) {
  if (!hash || typeof hash !== "string") return "—";
  if (hash.length <= len) return hash;
  return `${hash.slice(0, len)}…`;
}
