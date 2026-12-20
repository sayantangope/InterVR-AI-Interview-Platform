import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNext } from "./redirect";

test("a path on this site is kept, with its query", () => {
  assert.equal(safeNext("/interview/abc"), "/interview/abc");
  assert.equal(safeNext("/report/1?tab=skills"), "/report/1?tab=skills");
});

test("anything that could leave the site falls back to the dashboard", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "evil.example", "", "/ok\nSet-Cookie: x=1", null, undefined]) {
    assert.equal(safeNext(bad), "/dashboard", String(bad));
  }
  assert.equal(safeNext("//x", "/home"), "/home");
});
