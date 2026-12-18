import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server";
import { jsonRequest } from "@/test/fixtures";
import { startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

// P4: the AI-provider proxies must not be usable without signing in.
const env = mockRouteEnv();
before(async () => {
  await startTestDb();
  env.signInAs(null);
});
after(stopTestDb);

test("stt, tts (GET and POST) and livekit-token answer 401 when signed out", async () => {
  const stt = await import("./interview/stt/route");
  const tts = await import("./interview/tts/route");
  const livekit = await import("./livekit-token/route");

  const form = new FormData();
  form.set("audio", new File([new Uint8Array([1, 2, 3])], "a.webm", { type: "audio/webm" }));
  assert.equal((await stt.POST(new NextRequest("http://localhost/api/interview/stt", { method: "POST", body: form }))).status, 401);
  assert.equal((await tts.GET()).status, 401);
  assert.equal((await tts.POST(jsonRequest("/api/interview/tts", { text: "hello" }))).status, 401);
  assert.equal((await livekit.POST(jsonRequest("/api/livekit-token", { sessionId: "s", userId: "someone-else" }))).status, 401);
});
