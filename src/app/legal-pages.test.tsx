import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CONSENT_VERSIONS } from "@/modules/consent/schemas";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";

for (const [name, Page] of [["privacy", PrivacyPage], ["terms", TermsPage]] as const) {
  test(`${name} page is written for an independent project: shows the consent version, no company, address or placeholders`, () => {
    const html = renderToStaticMarkup(<Page />);
    assert.match(html, /independent project/);
    assert.ok(html.includes(`Version ${CONSENT_VERSIONS.terms}`));
    assert.match(html, /<h1[^>]*>/);
    const text = html.replace(/<[^>]*>/g, " "); // visible text only: class names contain brackets
    assert.doesNotMatch(text, /Draft, pending review|Company legal name|registered address|postal address|grievance officer|\[[^\]]*\]/i);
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
