import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CameraMicConsent } from "./CameraMicConsent";

test("explains camera and microphone use, links the policy and offers agree and not now", () => {
  const html = renderToStaticMarkup(<CameraMicConsent onAccept={() => {}} onDecline={() => {}} />);
  assert.match(html, /aria-labelledby="camera-mic-consent-title"/);
  assert.match(html, /Microphone:/);
  assert.match(html, /Camera:/);
  assert.match(html, /href="\/privacy"/);
  assert.match(html, />I agree</);
  assert.match(html, />Not now</);
});

test("hides 'Not now' when there is no decline action, and disables the buttons while saving", () => {
  const html = renderToStaticMarkup(<CameraMicConsent onAccept={() => {}} pending />);
  assert.doesNotMatch(html, /Not now/);
  assert.match(html, /Saving…/);
  assert.match(html, /disabled/);
});

test("shows a save error as an alert", () => {
  const html = renderToStaticMarkup(<CameraMicConsent onAccept={() => {}} error="Could not save your choice." />);
  assert.match(html, /role="alert"[^>]*>Could not save your choice\./);
});
