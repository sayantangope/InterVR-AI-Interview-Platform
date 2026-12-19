import assert from "node:assert/strict";
import { test } from "node:test";
import { api, apiRaw, ApiError, readApiError } from "./api-client";

function stubFetch(t: { mock: { method: (o: object, n: string, f: (...a: never[]) => unknown) => { mock: { calls: { arguments: unknown[] }[] } } } }, res: Response) {
  return t.mock.method(globalThis, "fetch", async () => res);
}

test("api unwraps { data } and prefixes /api/v1", async (t) => {
  const fetch = stubFetch(t, Response.json({ data: { sessions: [1] } }));
  assert.deepEqual(await api("/sessions"), { sessions: [1] });
  assert.equal(fetch.mock.calls[0].arguments[0], "/api/v1/sessions");
});

test("json option sends a JSON body with the content type", async (t) => {
  const fetch = stubFetch(t, Response.json({ data: {} }));
  await api("/me/profile", { method: "PATCH", json: { cgpa: 8 } });
  const init = fetch.mock.calls[0].arguments[1] as RequestInit;
  assert.equal(init.method, "PATCH");
  assert.equal(init.body, '{"cgpa":8}');
  assert.deepEqual(init.headers, { "Content-Type": "application/json" });
});

test("FormData bodies are passed through untouched", async (t) => {
  const fetch = stubFetch(t, Response.json({ data: {} }));
  const form = new FormData();
  await api("/sessions/x/stt", { method: "POST", body: form });
  const init = fetch.mock.calls[0].arguments[1] as RequestInit;
  assert.equal(init.body, form);
  assert.equal(init.headers, undefined);
});

test("an error envelope becomes an ApiError with the server's friendly message", async (t) => {
  stubFetch(t, Response.json({ error: { code: "conflict", message: "Already generated.", retryable: false } }, { status: 409 }));
  await assert.rejects(api("/sessions/x/questions", { method: "POST" }), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 409);
    assert.equal(err.code, "conflict");
    assert.equal(err.message, "Already generated.");
    assert.equal(err.retryable, false);
    return true;
  });
});

test("a failure without an envelope uses the fallback message", async (t) => {
  stubFetch(t, new Response("<html>bad gateway</html>", { status: 502 }));
  await assert.rejects(api("/x", { fallback: "Could not load." }), (err) => err instanceof ApiError && err.message === "Could not load." && err.status === 502);
});

test("204 resolves to undefined and apiRaw returns the stream response", async (t) => {
  stubFetch(t, new Response(null, { status: 204 }));
  assert.equal(await api("/x", { method: "DELETE" }), undefined);
  const audio = new Response("mp3", { headers: { "Content-Type": "audio/mpeg" } });
  stubFetch(t, audio);
  assert.equal(await apiRaw("/speech/tts", { method: "POST", json: { text: "hi" } }), audio);
});

test("readApiError reads the envelope from any response", async () => {
  const err = await readApiError(Response.json({ error: { code: "too_large", message: "5 MB max.", retryable: false } }, { status: 413 }));
  assert.equal(err.message, "5 MB max.");
  assert.equal(err.code, "too_large");
});
