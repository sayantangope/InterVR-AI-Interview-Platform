import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ForgotForm } from "./ForgotForm";
import { LoginForm } from "./LoginForm";
import { ResetForm } from "./ResetForm";
import { SignupForm } from "./SignupForm";
import { VerifyForm } from "./VerifyForm";

const labelled = (html: string, id: string) => new RegExp(`<label[^>]*for="${id}"`).test(html) && new RegExp(`<input[^>]*id="${id}"`).test(html);

test("login: labelled email and password with the right autocomplete hints, a forgot link and a notice", () => {
  const html = renderToStaticMarkup(<LoginForm next="/dashboard" initialEmail="a@x.com" notice="Email confirmed." />);
  assert.ok(labelled(html, "email") && labelled(html, "password"));
  assert.match(html, /autoComplete="email"|autocomplete="email"/i);
  assert.match(html, /autoComplete="current-password"|autocomplete="current-password"/i);
  assert.match(html, /href="\/forgot\?email=a%40x\.com"/);
  assert.match(html, /role="status"[^>]*>Email confirmed\./);
  assert.match(html, /value="a@x\.com"/);
});

test("signup: asks for a new password, states the rule, and never pre-fills a password", () => {
  const html = renderToStaticMarkup(<SignupForm />);
  assert.ok(labelled(html, "name") && labelled(html, "email") && labelled(html, "password"));
  assert.match(html, /autoComplete="new-password"|autocomplete="new-password"/i);
  assert.match(html, /8 characters/);
  const password = html.match(/<input[^>]*id="password"[^>]*>/)![0];
  assert.doesNotMatch(password, /value="[^"]/); // empty (controlled) is fine, a value is not
});

test("verify and reset: a numeric one-time-code field limited to 6 digits", () => {
  for (const html of [renderToStaticMarkup(<VerifyForm initialEmail="a@x.com" sent />), renderToStaticMarkup(<ResetForm initialEmail="a@x.com" sent />)]) {
    assert.ok(labelled(html, "code"));
    assert.match(html, /inputMode="numeric"|inputmode="numeric"/i);
    assert.match(html, /autoComplete="one-time-code"|autocomplete="one-time-code"/i);
    assert.match(html, /maxLength="6"|maxlength="6"/i);
  }
  assert.match(renderToStaticMarkup(<VerifyForm sent />), /We sent a 6-digit code/);
  assert.match(renderToStaticMarkup(<ResetForm />), /New password/);
});

test("forgot: one labelled email field and nothing else to fill in", () => {
  const html = renderToStaticMarkup(<ForgotForm />);
  assert.ok(labelled(html, "email"));
  assert.equal((html.match(/<input/g) ?? []).length, 1);
});

test("Continue with Google appears only when it is set up, as a plain link that carries the return path", () => {
  const on = renderToStaticMarkup(<LoginForm next="/progress" googleEnabled />);
  assert.match(on, /href="\/api\/v1\/auth\/google\?next=%2Fprogress"/);
  assert.match(on, /Continue with Google/);
  assert.match(renderToStaticMarkup(<SignupForm googleEnabled />), /Continue with Google/);
  assert.doesNotMatch(renderToStaticMarkup(<LoginForm next="/dashboard" />), /Google/);
  assert.doesNotMatch(renderToStaticMarkup(<SignupForm />), /Google/);
});

test("login shows a message handed over by the Google callback", () => {
  assert.match(renderToStaticMarkup(<LoginForm next="/dashboard" initialError="Google sign-in did not finish. Please try again." />), /role="alert"[^>]*>Google sign-in did not finish/);
});
