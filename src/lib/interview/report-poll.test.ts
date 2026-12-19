import assert from "node:assert/strict";
import { test } from "node:test";
import { waitForReport, type ReportStatus } from "./report-poll";

const noSleep = async () => {};
const sequence = (...steps: (ReportStatus | Error)[]) => {
  let i = 0;
  return async () => {
    const step = steps[Math.min(i++, steps.length - 1)];
    if (step instanceof Error) throw step;
    return step;
  };
};

test("resolves with the report id once the session is completed", async () => {
  const id = await waitForReport("s", {
    fetchStatus: sequence({ status: "grading", reportId: null }, { status: "completed", reportId: "r1" }),
    sleep: noSleep,
  });
  assert.equal(id, "r1");
});

test("a failed report throws a friendly error", async () => {
  await assert.rejects(
    waitForReport("s", { fetchStatus: sequence({ status: "report_failed", reportId: null }), sleep: noSleep }),
    /couldn't generate your report/,
  );
});

test("gives up after the timeout", async () => {
  await assert.rejects(
    waitForReport("s", {
      fetchStatus: sequence({ status: "grading", reportId: null }),
      sleep: noSleep,
      intervalMs: 1000,
      timeoutMs: 3000,
    }),
    /taking longer than usual/,
  );
});

test("tolerates two transient errors but not three in a row", async () => {
  const flaky = new Error("network");
  const ok = await waitForReport("s", {
    fetchStatus: sequence(flaky, flaky, { status: "completed", reportId: "r2" }),
    sleep: noSleep,
  });
  assert.equal(ok, "r2");
  await assert.rejects(
    waitForReport("s", { fetchStatus: sequence(flaky, flaky, flaky), sleep: noSleep }),
    /network/,
  );
});

test("stops when aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    waitForReport("s", { signal: controller.signal, fetchStatus: sequence({ status: "grading", reportId: null }) }),
    { name: "AbortError" },
  );
});

test("reports each new pipeline step once", async () => {
  const seen: string[] = [];
  await waitForReport("s", {
    fetchStatus: sequence(
      { status: "grading", reportId: null, step: "scoring" },
      { status: "grading", reportId: null, step: "scoring" },
      { status: "grading", reportId: null, step: "writing" },
      { status: "completed", reportId: "r1", step: null },
    ),
    sleep: noSleep,
    onProgress: (s) => seen.push(s),
  });
  assert.deepEqual(seen, ["scoring", "writing"]);
});
