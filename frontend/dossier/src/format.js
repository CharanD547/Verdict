/**
 * Integer-cents currency formatting (never toFixed, U+2212 for minus)
 */
export function formatCents(cents, { signed = false } = {}) {
  const n = Math.round(Number(cents) || 0);
  const neg = n < 0;
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracStr = frac < 10 ? `0${frac}` : String(frac);
  const sign = neg ? '\u2212' : signed && n > 0 ? '+' : '';
  return `${sign}$${wholeStr}.${fracStr}`;
}
