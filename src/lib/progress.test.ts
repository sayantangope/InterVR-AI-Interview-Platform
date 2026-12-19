import assert from "node:assert/strict";
import { test } from "node:test";
import { plotPoints, practiceHref } from "./progress";

const pad = { left: 10, right: 10, top: 10, bottom: 10 };
const pt = (score: number, i = 0) => ({ at: `2026-11-0${i + 1}T00:00:00Z`, score, reportId: `r${i}` });

test("points are spread evenly and 0-100 maps bottom to top", () => {
  const [a, b, c] = plotPoints([pt(0, 0), pt(50, 1), pt(100, 2)], 110, 110, pad);
  assert.deepEqual([a.x, b.x, c.x], [10, 55, 100]);
  assert.deepEqual([a.y, b.y, c.y], [100, 55, 10]);
});

test("a single point is centred and out-of-range scores are clamped", () => {
  const [only] = plotPoints([pt(150)], 110, 110, pad);
  assert.deepEqual([only.x, only.y], [55, 10]);
  assert.equal(plotPoints([pt(-5)], 110, 110, pad)[0].y, 100);
  assert.deepEqual(plotPoints([], 110, 110, pad), []);
});

test("practice link carries topics and difficulty, encoded", () => {
  const url = new URL(practiceHref({ topics: ["Next.js & React"], difficulty: "Medium (Junior/Mid)" }), "http://x");
  assert.equal(url.pathname, "/dashboard");
  assert.equal(url.searchParams.get("topics"), "Next.js & React");
  assert.equal(url.searchParams.get("difficulty"), "Medium (Junior/Mid)");
});
