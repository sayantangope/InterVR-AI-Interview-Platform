import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { resetAnalyticsForTests, sanitizeProps, scoreBand, setAnalyticsSink, track, trackOnce } from "./analytics";

const sent: { event: string; props: Record<string, unknown> }[] = [];
beforeEach(() => {
  resetAnalyticsForTests();
  sent.length = 0;
});
const plug = () => setAnalyticsSink((event, props) => void sent.push({ event, props }));

test("without a sink nothing happens and nothing throws", () => {
  track("signup_completed");
  trackOnce("report_viewed", "r1", { scoreBand: "70-84" });
  assert.equal(sent.length, 0);
});

test("only the allowed properties of each event get through", () => {
  assert.deepEqual(
    sanitizeProps("interview_started", { difficulty: "Easy (Intern)", duration: "Short (15m)", email: "a@b.c", transcript: "my answer", topic: "React" }),
    { difficulty: "Easy (Intern)", duration: "Short (15m)" },
  );
  assert.deepEqual(sanitizeProps("signup_completed", { name: "Ada", email: "a@b.c" }), {});
  assert.deepEqual(sanitizeProps("interview_completed", { questionsAnswered: 5, answer: "x" }), { questionsAnswered: 5 });
});

test("values are short strings, finite numbers or booleans only", () => {
  assert.equal(sanitizeProps("report_viewed", { scoreBand: "x".repeat(500) }).scoreBand?.toString().length, 40);
  assert.deepEqual(sanitizeProps("interview_completed", { questionsAnswered: Number.NaN }), {});
  assert.deepEqual(sanitizeProps("interview_completed", { questionsAnswered: { nested: "obj" } }), {});
});

test("track sends the event with sanitized properties", () => {
  plug();
  track("interview_started", { difficulty: "Hard", resume: "private" });
  assert.deepEqual(sent, [{ event: "interview_started", props: { difficulty: "Hard" } }]);
});

test("trackOnce sends an event once per id, and a different id again", () => {
  plug();
  trackOnce("report_viewed", "r1", { scoreBand: "50-69" });
  trackOnce("report_viewed", "r1", { scoreBand: "50-69" });
  trackOnce("report_viewed", "r2", { scoreBand: "85-100" });
  assert.equal(sent.length, 2);
});

test("a sink that throws never breaks the caller", () => {
  setAnalyticsSink(() => {
    throw new Error("posthog down");
  });
  assert.doesNotThrow(() => track("signup_completed"));
});

test("scoreBand buckets a 0-100 score", () => {
  assert.deepEqual([0, 49, 50, 69, 70, 84, 85, 100].map(scoreBand), ["0-49", "0-49", "50-69", "50-69", "70-84", "70-84", "85-100", "85-100"]);
});
