import assert from "node:assert/strict";
import { test } from "node:test";
import { filenameFromDisposition } from "./download";

test("reads the quoted file name", () => {
  assert.equal(filenameFromDisposition('attachment; filename="intervr-export-2026-12-19.json"', "x.json"), "intervr-export-2026-12-19.json");
});

test("falls back when the header is missing or has no safe name", () => {
  assert.equal(filenameFromDisposition(null, "x.json"), "x.json");
  assert.equal(filenameFromDisposition("attachment", "x.json"), "x.json");
  assert.equal(filenameFromDisposition('attachment; filename="../../etc/passwd"', "x.json"), "x.json");
});
