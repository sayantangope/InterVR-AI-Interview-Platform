import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CONSENT_VERSIONS } from "@/modules/consent/schemas";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";

for (const [name, Page] of [["privacy", PrivacyPage], ["terms", TermsPage]] as const) {
  test(`${name} page is a marked draft that shows the consent version and keeps placeholders for the owner`, () => {
    const html = renderToStaticMarkup(<Page />);
    assert.match(html, /Draft, pending review/);
    assert.ok(html.includes(`Version ${CONSENT_VERSIONS.terms}`));
    assert.match(html, /\[Company legal name\]/);
    assert.match(html, /<h1[^>]*>/);
  });
}

test("the privacy policy names every provider that receives personal data and the user's rights", () => {
  const html = renderToStaticMarkup(<PrivacyPage />);
  for (const provider of ["Amazon Cognito", "MongoDB Atlas", "Gemini", "AssemblyAI", "Unreal Speech", "Upstash", "Sentry", "PostHog"]) {
    assert.ok(html.includes(provider), provider);
  }
  assert.match(html, /Download my data/);
  assert.match(html, /Delete account/);
  assert.match(html, /DPDP/);
});

test("each page links to the other", () => {
  assert.match(renderToStaticMarkup(<PrivacyPage />), /href="\/terms"/);
  assert.match(renderToStaticMarkup(<TermsPage />), /href="\/privacy"/);
});
