import assert from "node:assert/strict";
import { test } from "node:test";
import { scrubBreadcrumb, scrubEvent, stripQuery } from "./sentry-scrub";

test("stripQuery drops the query string and fragment", () => {
  assert.equal(stripQuery("https://app.test/report/1?token=abc#x"), "https://app.test/report/1");
  assert.equal(stripQuery("/api/v1/me"), "/api/v1/me");
});

test("an event keeps method and path but loses body, headers, cookies, query and extra data", () => {
  const input = {
    message: "boom",
    request: {
      method: "POST",
      url: "https://app.test/api/v1/sessions/1/turns?answer=secret",
      data: { answer: "my private answer" },
      headers: { cookie: "__session=abc", authorization: "Bearer t" },
      cookies: { __session: "abc" },
      query_string: "answer=secret",
    },
    extra: { transcript: "my private answer" },
  };
  const event = scrubEvent(input);
  assert.deepEqual(event.request, { method: "POST", url: "https://app.test/api/v1/sessions/1/turns" });
  assert.equal("extra" in event, false);
  assert.ok(!JSON.stringify(event).includes("private"));
  assert.equal(event.message, "boom");
});

test("the user is reduced to the Clerk id", () => {
  const full = { user: { id: "user_123", email: "a@b.c", username: "ada", ip_address: "1.2.3.4" } };
  assert.deepEqual(scrubEvent(full).user, { id: "user_123" });
  const noId = { user: { email: "a@b.c" } as { id?: string } };
  assert.equal(scrubEvent(noId).user, undefined);
});

test("console breadcrumbs are dropped and fetch breadcrumbs keep only method, status and path", () => {
  assert.equal(scrubBreadcrumb({ category: "console", message: "transcript: hello" }), null);
  const fetched = scrubBreadcrumb({
    category: "fetch",
    data: { method: "POST", status_code: 500, url: "/api/v1/x?q=secret", request_body: "private", response: "private" },
  });
  assert.deepEqual(fetched?.data, { method: "POST", status_code: 500, url: "/api/v1/x" });
});

test("an event's breadcrumbs go through the same scrubbing", () => {
  const event = scrubEvent({
    breadcrumbs: [{ category: "console", message: "private" }, { category: "navigation", data: { url: "/a?x=1" } }],
  });
  assert.deepEqual(event.breadcrumbs, [{ category: "navigation", data: { url: "/a" } }]);
});

test("an event without these parts passes through untouched", () => {
  const plain = { message: "x" };
  assert.deepEqual(scrubEvent(plain), { message: "x" });
});
