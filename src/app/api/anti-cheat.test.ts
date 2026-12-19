import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { IntegrityEvent } from "@/models";
import { jsonRequest, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const browser = async (body: object) => (await import("./browser-anti-cheat/route")).POST(jsonRequest("/api/browser-anti-cheat", body));
const video = async (body: object) => (await import("./video-anti-cheat/route")).POST(jsonRequest("/api/video-anti-cheat", body));
const now = Date.now();

test("browser-anti-cheat: auth and ownership are enforced (P17)", async () => {
  const mine = await seedSession("user_a");
  const theirs = await seedSession("user_b");
  const ev = [{ type: "tab_hidden", timestamp: now }];
  env.signInAs(null);
  assert.equal((await browser({ sessionId: String(mine._id), newEvents: ev })).status, 401);
  env.signInAs("user_a");
  assert.equal((await browser({ sessionId: String(theirs._id), newEvents: ev })).status, 403);
  assert.equal(await IntegrityEvent.countDocuments({}), 0);
});

test("browser-anti-cheat: stores validated events, ignores the client's totals, rejects unknown types and floods", async () => {
  const s = await seedSession("user_a");
  const id = String(s._id);
  const res = await browser({
    sessionId: id,
    newEvents: [
      { type: "tab_hidden", timestamp: now },
      { type: "paste", timestamp: now + 1, detail: "x".repeat(150).slice(0, 150) },
    ],
    summary: { tabSwitchCount: 0, isFlagged: false },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).stored, 2);
  const stored = await IntegrityEvent.find({ sessionId: s._id }).lean();
  assert.deepEqual(stored.map((e) => e.type).sort(), ["paste", "tab_hidden"]);
  assert.equal(stored.every((e) => e.userId === "user_a" && e.serverTs), true);
  assert.ok((stored.find((e) => e.type === "paste")!.payload as { detail: string }).detail.length <= 40);

  assert.equal((await browser({ sessionId: id, newEvents: [{ type: "mouse_move", timestamp: now }] })).status, 400);
  const flood = Array.from({ length: 201 }, () => ({ type: "paste", timestamp: now }));
  assert.equal((await browser({ sessionId: id, newEvents: flood })).status, 400);
  assert.equal(await IntegrityEvent.countDocuments({}), 2);
});

test("browser-anti-cheat: a batch with the client's 'came back' events is accepted and only scoring events are stored", async () => {
  const s = await seedSession("user_a");
  const res = await browser({
    sessionId: String(s._id),
    newEvents: [
      { type: "tab_hidden", timestamp: now },
      { type: "tab_visible", timestamp: now + 1 },
      { type: "window_blur", timestamp: now + 2 },
      { type: "window_focus", timestamp: now + 3 },
    ],
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).stored, 2);
  const stored = await IntegrityEvent.find({ sessionId: s._id }).lean();
  assert.deepEqual(stored.map((e) => e.type).sort(), ["tab_hidden", "window_blur"]);
});

test("video-anti-cheat: re-checks thresholds server-side and persists only real flags (P13)", async () => {
  const s = await seedSession("user_a");
  const id = String(s._id);
  const base = { sessionId: id, timestamp: now, gazeX: 0.5, gazeY: 0.5 };

  env.signInAs(null);
  assert.equal((await video({ ...base, yaw: 40, pitch: 0 })).status, 401);
  env.signInAs("user_a");

  // The client claims it is flagged; the numbers say otherwise.
  const calm = await video({ ...base, yaw: 1, pitch: 1, isFlagged: true });
  assert.equal((await calm.json()).serverValidation.isFlagged, false);
  assert.equal(await IntegrityEvent.countDocuments({}), 0);

  const away = await video({ ...base, yaw: 40, pitch: 0 });
  assert.equal((await away.json()).serverValidation.isLookingAway, true);
  await video({ ...base, yaw: 0, pitch: 0, gazeX: 0.01 });
  const types = (await IntegrityEvent.find({}).lean()).map((e) => e.type).sort();
  assert.deepEqual(types, ["gaze_away", "gaze_off_center"]);
  assert.equal((await video({ ...base, yaw: "NaN", pitch: 0 })).status, 400);
});
