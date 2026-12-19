import type { EmailMessage } from "./email";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "Your report is ready". No scores or answers go in an email: only a link. */
export function reportReadyEmail(input: {
  to: string;
  firstName?: string;
  topic: string;
  reportUrl: string;
}): EmailMessage {
  const greeting = input.firstName ? `Hi ${input.firstName},` : "Hi,";
  const topic = input.topic.length > 120 ? `${input.topic.slice(0, 117)}...` : input.topic;
  const text = `${greeting}\n\nYour InterVR report for "${topic}" is ready.\n\nView it here: ${input.reportUrl}\n\nGood luck with your preparation!\nThe InterVR team`;
  const html = `<p>${escapeHtml(greeting)}</p><p>Your InterVR report for &ldquo;${escapeHtml(topic)}&rdquo; is ready.</p><p><a href="${escapeHtml(input.reportUrl)}">View your report</a></p><p>Good luck with your preparation!<br>The InterVR team</p>`;
  return { to: input.to, subject: "Your InterVR report is ready", text, html };
}
