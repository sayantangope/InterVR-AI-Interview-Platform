import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportProgress } from "./StatusScreens";

test("shows nothing until the server reports a step", () => {
  assert.equal(renderToStaticMarkup(<ReportProgress step="" />), "");
});

test("marks finished steps, the current one (aria-current) and the rest", () => {
  const html = renderToStaticMarkup(<ReportProgress step="writing" />);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.match(html, /Writing your feedback/);
  assert.equal((html.match(/\(done\)/g) ?? []).length, 2);
  assert.match(html, /aria-label="Report progress"/);
});
