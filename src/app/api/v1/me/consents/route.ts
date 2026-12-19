import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { recordConsentSchema } from "@/modules/consent/schemas";
import { getConsentStatus, recordConsent } from "@/modules/consent/service";

/** Where the caller stands on each consent (camera/mic, terms), against the current versions. */
export const GET = withRoute("me.consents.get", async () => {
  const { userId } = await requireUser();
  return ok({ consents: await getConsentStatus(userId) }, { headers: { "Cache-Control": "no-store" } });
});

/** Record that the caller accepted the current text of one consent. The server chooses the version. */
export const POST = withRoute("me.consents.record", async (req) => {
  const { userId } = await requireUser();
  const { kind } = recordConsentSchema.parse(await readJson(req));
  return ok({ consent: await recordConsent(userId, kind) }, { status: 201 });
});
