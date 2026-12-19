import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { IntegrityEvent } from "@/models";
import { idParams, jsonRequest, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const send = async (sessionId: string, body: object) =>
  (await import("./route")).POST(jsonRequest(`/api/v1/sessions/${sessionId}/integrity-events`, body), idParams(sessionId));
const now = Date.now();
const gaze = (over: object = {}) => ({ type: "gaze", timestamp: now, yaw: 0, pitch: 0, gazeX: 0.5, gazeY: 0.5, ...over });

test("auth and ownership are enforced (P17)", async () => {
  const mine = await seedSession("user_a");
  const theirs = await seedSession("user_b");
  const events = [{ type: "tab_hidden", timestamp: now }];
  env.signInAs(null);
  assert.equal((await send(String(mine._id), { events })).status, 401);
  env.signInAs("user_a");
  assert.equal((await send(String(theirs._id), { events })).status, 403);
  assert.equal((await send("507f1f77bcf86cd799439011", { events })).status, 404);
  assert.equal(await IntegrityEvent.countDocuments({}), 0);
});

test("stores validated browser events, ignores the client's totals, rejects unknown types and floods", async () => {
  const s = await seedSession("user_a");
  const id = String(s._id);
  const res = await send(id, {
    events: [
      { type: "tab_hidden", timestamp: now },
      { type: "paste", timestamp: now + 1, detail: "x".repeat(150) },
    ],
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.stored, 2);
  const stored = await IntegrityEvent.find({ sessionId: s._id }).lean();
  assert.deepEqual(stored.map((e) => e.type).sort(), ["paste", "tab_hidden"]);
  assert.equal(stored.every((e) => e.userId === "user_a" && e.serverTs), true);
  assert.ok((stored.find((e) => e.type === "paste")!.payload as { detail: string }).detail.length <= 40);

  // Totals the client computed are not accepted at all.
  assert.equal((await send(id, { events: [], summary: { tabSwitchCount: 0, isFlagged: false } })).status, 400);
  assert.equal((await send(id, { events: [{ type: "mouse_move", timestamp: now }] })).status, 400);
  const flood = Array.from({ length: 201 }, () => ({ type: "paste", timestamp: now }));
  assert.equal((await send(id, { events: flood })).status, 400);
  assert.equal(await IntegrityEvent.countDocuments({}), 2);
});

test("the client's 'came back' events are accepted but only scoring events are stored", async () => {
  const s = await seedSession("user_a");
  const res = await send(String(s._id), {
    events: [
      { type: "tab_hidden", timestamp: now },
      { type: "tab_visible", timestamp: now + 1 },
      { type: "window_blur", timestamp: now + 2 },
      { type: "window_focus", timestamp: now + 3 },
    ],
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.stored, 2);
  const stored = await IntegrityEvent.find({ sessionId: s._id }).lean();
  assert.deepEqual(stored.map((e) => e.type).sort(), ["tab_hidden", "window_blur"]);
});

test("gaze snapshots: thresholds are re-checked server-side and only real flags are stored (P13)", async () => {
  const s = await seedSession("user_a");
  const id = String(s._id);

  // The client claims it is flagged; the numbers say otherwise.
  const calm = await send(id, { events: [gaze({ yaw: 1, pitch: 1, isFlagged: true })] });
  assert.equal(calm.status, 200);
  assert.equal((await calm.json()).data.stored, 0);
  assert.equal(await IntegrityEvent.countDocuments({}), 0);

  await send(id, { events: [gaze({ yaw: 40 }), gaze({ gazeX: 0.01 })] });
  const types = (await IntegrityEvent.find({}).lean()).map((e) => e.type).sort();
  assert.deepEqual(types, ["gaze_away", "gaze_off_center"]);
  assert.equal((await send(id, { events: [gaze({ yaw: "NaN" })] })).status, 400);
});

test("browser and gaze events can share one batch", async () => {
  const s = await seedSession("user_a");
  const res = await send(String(s._id), { events: [{ type: "paste", timestamp: now }, gaze({ pitch: 30 })] });
  assert.equal((await res.json()).data.stored, 2);
});
