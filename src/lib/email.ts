import "server-only";
import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { awsClientConfig } from "./aws-config";
import { getEnv } from "./env";
import { log } from "./logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** "sayantan@gmail.com" -> "s***@gmail.com". Addresses never appear in full in logs. */
export function maskEmail(address: string): string {
  const at = address.lastIndexOf("@");
  if (at < 1) return "***";
  return `${address[0]}***${address.slice(at)}`;
}

let ses: SESv2Client | null = null;

/** Test hook: replace the SES client. */
export function setSesClientForTests(client: Pick<SESv2Client, "send"> | null) {
  ses = client as SESv2Client | null;
}

/**
 * Sends one transactional email. EMAIL_DRIVER=console prints it to the terminal
 * (local dev); EMAIL_DRIVER=ses sends through Amazon SES from SES_FROM_EMAIL.
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  const env = getEnv();
  if (env.EMAIL_DRIVER === "ses") {
    ses ??= new SESv2Client(awsClientConfig(env));
    await ses.send(
      new SendEmailCommand({
        FromEmailAddress: env.SES_FROM_EMAIL,
        Destination: { ToAddresses: [message.to] },
        Content: {
          Simple: {
            Subject: { Data: message.subject, Charset: "UTF-8" },
            Body: {
              Text: { Data: message.text, Charset: "UTF-8" },
              Html: { Data: message.html, Charset: "UTF-8" },
            },
          },
        },
      }),
    );
    log().info({ driver: "ses" }, "email sent");
    return;
  }
  // The console driver is for local development only: it prints the whole message.
  console.info(`\n--- email (console driver) ---\nTo: ${maskEmail(message.to)}\nSubject: ${message.subject}\n\n${message.text}\n------------------------------\n`);
}
