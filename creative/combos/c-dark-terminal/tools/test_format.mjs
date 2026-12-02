import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MINUS,
  sumCents,
  diffCents,
  formatCents,
  formatApr,
  formatAprDelta,
  formatDti,
  formatDtiDelta,
  computeCureBreakdown,
} from "../workspace/js/format.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

// Verify zero toFixed anywhere in JS codebase
function walkJs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "vendor" || entry.name === "evidence") continue;
      walkJs(p);
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      if (p.endsWith("test_format.mjs")) continue;
      const src = fs.readFileSync(p, "utf8");
      assert.equal(src.includes("toFixed"), false, `Forbidden toFixed found in ${p}`);
    }
  }
}
walkJs(root);

// Exact integer cents arithmetic
assert.equal(sumCents(49500, 12000), 61500);
assert.equal(formatCents(49500), "$495.00");
assert.equal(formatCents(12000), "$120.00");
assert.equal(formatCents(sumCents(49500, 12000)), "$615.00");
assert.equal(computeCureBreakdown(49500, 12000).equation, "$495.00 + $120.00 = $615.00");

// True Unicode minus U+2212
assert.equal(diffCents(80000, 126100), -46100);
assert.equal(formatCents(-46100), `${MINUS}$461.00`);
assert.equal(formatCents(-46100).startsWith("\u2212"), true);
assert.equal(formatCents(126100), "$1,261.00");

// APR / DTI precision without floats
assert.equal(formatApr(71163), "7.1163%");
assert.equal(formatApr(71288), "7.1288%");
assert.equal(formatAprDelta(125), "+0.0125 pp");
assert.equal(formatDti(4000), "40.00%");
assert.equal(formatDti(4343), "43.43%");
assert.equal(formatDtiDelta(343), "+3.43 pp");

// Float inputs rejected
assert.throws(() => formatCents(495.05), TypeError);
assert.throws(() => sumCents(0.1, 0.2), TypeError);

console.log("test_format.mjs PASSED: 0 toFixed calls, exact integer cents + U+2212 verified.");
