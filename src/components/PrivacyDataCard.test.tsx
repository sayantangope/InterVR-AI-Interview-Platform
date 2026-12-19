import assert from "node:assert/strict";
import { mock, test } from "node:test";

// Clerk's hook needs a provider; the first render only needs the shape.
mock.module("@clerk/nextjs", { exports: { useClerk: () => ({ signOut: async () => {} }) } } as unknown as Parameters<typeof mock.module>[1]);

test("offers the download and keeps delete behind a confirmation step", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { PrivacyDataCard } = await import("./PrivacyDataCard");
  const html = renderToStaticMarkup(<PrivacyDataCard />);
  assert.match(html, /Download my data/);
  assert.match(html, /Delete account…/);
  assert.match(html, /href="\/privacy"/);
  // The destructive confirm button and the type-to-confirm field are not shown until the user opts in.
  assert.doesNotMatch(html, /Permanently delete my account/);
  assert.doesNotMatch(html, /Type DELETE to confirm/);
});
