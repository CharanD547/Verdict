// Clipboard helper: success only after an accepted write; fallback without false success.
import assert from "node:assert/strict";
import test from "node:test";
import { copyText } from "../../frontend/workspace/js/clipboard.js";

const PAYLOADS = {
  short: "invite_AbC123",
  longAgentResponse: "Finding: the closing disclosure differs from the estimate.\n".repeat(220),
  terminal: "$ node --test\nok 1 - engine\n  stdout: line\twith tab\n\n# tests 44\n# pass 44\n",
  codeBlock: "```js\nconst cfg = { url: `http://127.0.0.1:4612/mcp`, ok: true };\n```",
  structuredReport: JSON.stringify({ service: "verdict", findings: [{ id: "f-1", cents: 61500 }], nested: { note: "—" } }, null, 2),
};

async function withGlobals({ secure = true, clipboard, exec }, run) {
  const prev = {};
  const define = (key, value) => {
    prev[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  };
  const area = { value: "", style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, remove() {} };
  define("window", { isSecureContext: secure });
  define("navigator", clipboard === undefined ? {} : { clipboard });
  define("document", {
    activeElement: null,
    body: { append() {} },
    createElement: () => area,
    execCommand: () => (exec ? exec() : false),
  });
  try { await run(area); } finally {
    for (const [k, d] of Object.entries(prev)) {
      if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
    }
  }
}

test("copyText awaits native writes for all payload shapes", async () => {
  for (const [name, text] of Object.entries(PAYLOADS)) {
    let written = null;
    await withGlobals({ clipboard: { writeText: async (value) => { written = value; } } }, async () => {
      assert.equal(await copyText(text), true, name);
      assert.equal(written, text, name);
    });
  }
});

test("copyText reports failure when native write and legacy copy both fail", async () => {
  await withGlobals({ clipboard: { writeText: async () => { throw new Error("NotAllowedError"); } }, exec: () => false }, async (area) => {
    assert.equal(await copyText(PAYLOADS.short), false);
    assert.equal(area.value, PAYLOADS.short);
  });
});

test("copyText falls back to execCommand on rejection or missing API, and rejects insecure writes", async () => {
  let copied = null;
  await withGlobals({ clipboard: { writeText: async () => { throw new Error("denied"); } }, exec: () => { copied = true; return true; } }, async (area) => {
    assert.equal(await copyText(PAYLOADS.structuredReport), true);
    assert.equal(copied, true);
    assert.equal(area.value, PAYLOADS.structuredReport);
  });
  await withGlobals({ secure: false, clipboard: { writeText: async () => { throw new Error("must not run"); } }, exec: () => true }, async () => {
    assert.equal(await copyText(PAYLOADS.codeBlock), true);
  });
  await withGlobals({ clipboard: undefined, exec: () => { throw new Error("blocked"); } }, async () => {
    assert.equal(await copyText(PAYLOADS.terminal), false);
  });
  const input = { value: "invite_AbC123", selected: false, focused: false, style: {}, setAttribute() {}, focus() { this.focused = true; }, select() { this.selected = true; } };
  await withGlobals({ clipboard: { writeText: async () => { throw new Error("denied"); } }, exec: () => true }, async () => {
    assert.equal(await copyText(input.value, input), true);
    assert.equal(input.focused && input.selected, true);
  });
});
