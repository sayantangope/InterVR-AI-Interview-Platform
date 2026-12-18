import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Types } from "mongoose";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { insertEvents, summarize } from "./repo";

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("summary is built from stored events and scoped to the owner (P18)", async () => {
  const sid = String(new Types.ObjectId());
  await insertEvents("u1", sid, [
    { type: "tab_hidden" },
    { type: "tab_hidden" },
    { type: "window_blur" },
    { type: "paste" },
  ]);
  await insertEvents("u2", sid, [{ type: "tab_hidden" }]);
  const s = await summarize("u1", sid);
  assert.deepEqual(s, { tabSwitches: 2, blurs: 1, pastes: 1, gazeFlags: 0, flagged: true });
});

test("a clean session is not flagged", async () => {
  const sid = String(new Types.ObjectId());
  await insertEvents("u1", sid, [{ type: "window_blur" }]);
  assert.equal((await summarize("u1", sid)).flagged, false);
});
