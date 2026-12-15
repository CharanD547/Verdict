import assert from "node:assert/strict";
import test from "node:test";

// Screen modules read document at import time in the browser; the existing JS
// suite stubs the same surface before importing.
globalThis.document = { addEventListener() {}, querySelector: () => null, documentElement: { dataset: {} } };
const { receiptMarkup } = await import("../../frontend/shared/ws/presentation.js");

const submission = {
  submission_id: "sub-0123456789abcdef",
  state: "VALIDATED",
  receipt_source: "SERVER_RECORD",
  received_at: "2026-12-15T14:30:00Z",
  fields: { coverage_amount_minor: 1250000, binder_status: "BOUND" },
};

// The visible receipt text as a reader (or an acceptance driver using inner_text)
// sees it: a collapsed <details> body is not part of that text.
const visible = (html) => html
  .replace(/<details[\s\S]*?<\/details>/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .trim();

test("a receipt shows its submission id in the visible text", () => {
  for (const detail of [true, false]) {
    const text = visible(receiptMarkup([submission], { detail }));
    assert.match(
      text,
      new RegExp(submission.submission_id),
      `submission id must be visible when detail=${detail}, got: ${text}`,
    );
  }
});

test("the receipt id stays visible alongside the full submission record", () => {
  const html = receiptMarkup([submission]);
  // Full detail must still be offered, but must not be the only place the id lives.
  assert.match(html, /Full submission receipt/);
  assert.match(visible(html), new RegExp(submission.submission_id));
});
