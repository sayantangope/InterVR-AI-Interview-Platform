import assert from "node:assert/strict";
import { test } from "node:test";
import { toHistoryRows } from "./history";

test("rows carry the report score and link, and show Pending without a report", () => {
  const rows = toHistoryRows([
    { id: "s1", topic: "React", tone: "Strict", status: "completed", created_at: "2026-11-02T10:00:00.000Z", reports: [{ id: "r1", overall_score: 82 }] },
    { id: "s2", topic: "SQL", tone: "Casual", status: "ready", created_at: "2026-11-03T10:00:00.000Z", reports: [] },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.reportId, r.score, r.rawScore, r.status, r.type, r.persona]), [
    ["s1", "r1", "82%", 82, "completed", "React", "Strict"],
    ["s2", null, "Pending", 0, "ready", "SQL", "Casual"],
  ]);
  assert.match(rows[0].date, /Nov \d+, 2026/);
});
