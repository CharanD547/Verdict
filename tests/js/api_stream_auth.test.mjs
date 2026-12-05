// The events stream over fetch (EventSource cannot send headers). A cookie
// session has no bearer token, so the request must carry the cookie and no
// Authorization header at all — `Bearer null` is a header the server can parse.
//
// Run: node --test tests/js/

import assert from "node:assert/strict";
import test from "node:test";

import { Api } from "../../frontend/workspace/js/api.js";

async function streamRequest(token, base = "") {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return { ok: false, status: 401, body: null, headers: new Headers() };
  };
  try {
    const api = new Api({ base, token: () => token });
    await assert.rejects(() => api.stream("loan-1", { onEvent: () => {} }));
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(calls.length, 1);
  return calls[0].init;
}

test("a cookie session streams with credentials and no Authorization header", async () => {
  const init = await streamRequest(null);
  assert.equal(init.headers.Authorization, undefined);
  assert.equal(init.credentials, "same-origin");
  assert.equal(init.headers.Accept, "text/event-stream");
});

test("a bearer session streams with its token and no cookie", async () => {
  const init = await streamRequest("tok-123", "http://127.0.0.1:1");
  assert.equal(init.headers.Authorization, "Bearer tok-123");
  assert.equal(init.credentials, "omit");
});
