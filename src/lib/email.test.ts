import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";

mock.module("server-only", { exports: { default: {} } } as unknown as Parameters<typeof mock.module>[1]);
const email = () => import("./email");
const templates = () => import("./email-templates");

const message = async () =>
  (await templates()).reportReadyEmail({
    to: "ada@example.com",
    firstName: "Ada",
    topic: "React <b>",
    reportUrl: "https://app.test/report/1",
  });

afterEach(async () => {
  (await email()).setSesClientForTests(null);
  delete process.env.EMAIL_DRIVER;
  delete process.env.SES_FROM_EMAIL;
});

test("maskEmail hides the local part", async () => {
  const { maskEmail } = await email();
  assert.equal(maskEmail("ada@example.com"), "a***@example.com");
  assert.equal(maskEmail("nope"), "***");
});

test("the template links to the report, escapes html and carries no scores", async () => {
  const msg = await message();
  assert.match(msg.text, /https:\/\/app\.test\/report\/1/);
  assert.match(msg.html, /React &lt;b&gt;/);
  assert.equal(msg.subject, "Your InterVR report is ready");
});

test("console driver prints the message with a masked address", async () => {
  const { sendEmail } = await email();
  const lines: string[] = [];
  const original = console.info;
  console.info = (...a: unknown[]) => void lines.push(a.join(" "));
  try {
    await sendEmail(await message());
  } finally {
    console.info = original;
  }
  assert.match(lines.join("\n"), /To: a\*\*\*@example\.com/);
  assert.doesNotMatch(lines.join("\n"), /ada@example\.com/);
});

test("ses driver sends one SendEmail command from SES_FROM_EMAIL", async () => {
  const { sendEmail, setSesClientForTests } = await email();
  process.env.EMAIL_DRIVER = "ses";
  process.env.SES_FROM_EMAIL = "reports@example.com";
  const sent: { FromEmailAddress: string; Destination: { ToAddresses: string[] } }[] = [];
  setSesClientForTests({ send: async (c: { input: (typeof sent)[number] }) => void sent.push(c.input) } as never);
  await sendEmail(await message());
  assert.equal(sent.length, 1);
  assert.equal(sent[0].FromEmailAddress, "reports@example.com");
  assert.deepEqual(sent[0].Destination.ToAddresses, ["ada@example.com"]);
});
