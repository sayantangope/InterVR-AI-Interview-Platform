import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePrefill } from "./prefill";

const available = ["Next.js & React", "PostgreSQL", "System Design"];
const parse = (q: string) => parsePrefill(new URLSearchParams(q), available);

test("keeps known topics and difficulty", () => {
  assert.deepEqual(parse("topics=PostgreSQL,System%20Design&difficulty=Hard%20(Senior)"), {
    topics: ["PostgreSQL", "System Design"],
    difficulty: "Hard (Senior)",
  });
});

test("drops unknown topics, trims, and removes duplicates", () => {
  assert.deepEqual(parse("topics=%20PostgreSQL%20,PostgreSQL,Cooking,<script>"), { topics: ["PostgreSQL"] });
});

test("rejects an unknown difficulty and returns nothing for an empty or missing query", () => {
  assert.deepEqual(parse("difficulty=Expert&topics=Cooking"), {});
  assert.deepEqual(parse(""), {});
  assert.deepEqual(parse("topics="), {});
});
