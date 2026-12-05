// The Verdict dossier is the only introduction path; every workspace replay control points at it.
//
// Run: node --test tests/js/intro_routes.test.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url);
const readText = (rel) => readFile(new URL(rel, ROOT), "utf8");

test("every workspace introduction control opens the Verdict dossier with a return path", async () => {
  const files = [
    "frontend/workspace/js/app.js",
    "frontend/workspace/js/views/start.js",
    "frontend/workspace/js/views/dashboard.js",
  ];
  const texts = Object.fromEntries(await Promise.all(files.map(async (f) => [f, await readText(f)])));
  for (const [f, src] of Object.entries(texts)) {
    assert.equal(src.includes("/v3-performance/"), false, `${f} must not open the legacy film`);
  }
  // app.js and the start screen build the replay URL; the dashboard reuses the same helper.
  for (const f of ["frontend/workspace/js/app.js", "frontend/workspace/js/views/start.js"]) {
    assert.match(texts[f], /\/dossier\/\?next=\$\{encodeURIComponent\(next\)\}/, `${f} must hand the page back to the dossier`);
  }
  assert.match(texts["frontend/workspace/js/app.js"], /id: "replay-intro", href: "\/dossier\/"/);
  assert.match(texts["frontend/workspace/js/views/dashboard.js"], /href: "\/dossier\/", onclick: replayIntro/);
  assert.match(texts["frontend/workspace/js/views/start.js"], /"Watch the Verdict intro"/);
});

test("the dossier returns only to a workspace path, never to a foreign origin", async () => {
  const src = await readText("frontend/dossier/src/main.js");
  assert.match(src, /const next = params\.get\('next'\) \|\| '';/);
  const guard = src.split("\n").find((line) => line.includes("const returnTo =")).split(" = ")[1].replace(/;$/, "");
  const allows = new Function("next", `return ${guard}`);
  for (const valid of ["/workspace/#/start", "/workspace/?source=review#/loans/example/evidence"]) assert.equal(allows(valid), true);
  for (const invalid of ["//elsewhere.test/workspace/#/start", "https://elsewhere.test/workspace/#/start",
    "/workspace/../#/start", "/workspace/#/bad\\route", "/workspace/?bad=\n#/start"]) assert.equal(allows(invalid), false);
  assert.match(src, /querySelectorAll\('a\[href="\/workspace\/"\]'\)/);
});
