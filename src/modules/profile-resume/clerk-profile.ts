/** Fields we mirror from a Clerk user into our profile. Undefined keys are omitted. */
export interface ClerkProfileFields {
  email?: string;
  name?: string;
  imageUrl?: string;
}

function clean(fields: ClerkProfileFields): ClerkProfileFields {
  const out: ClerkProfileFields = {};
  if (fields.email) out.email = fields.email;
  if (fields.name) out.name = fields.name;
  if (fields.imageUrl) out.imageUrl = fields.imageUrl;
  return out;
}

function displayName(first?: string | null, last?: string | null, username?: string | null) {
  return [first, last].filter(Boolean).join(" ").trim() || username || undefined;
}

/** Webhook payload (snake_case, UserJSON). */
export function fieldsFromWebhookUser(u: {
  email_addresses?: { id: string; email_address: string }[];
  primary_email_address_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  image_url?: string | null;
}): ClerkProfileFields {
  const emails = u.email_addresses ?? [];
  const primary = emails.find((e) => e.id === u.primary_email_address_id) ?? emails[0];
  return clean({
    email: primary?.email_address,
    name: displayName(u.first_name, u.last_name, u.username),
    imageUrl: u.image_url ?? undefined,
  });
}

/** Backend SDK user returned by currentUser() (camelCase). */
export function fieldsFromClerkUser(u: {
  emailAddresses?: { id: string; emailAddress: string }[];
  primaryEmailAddressId?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  imageUrl?: string | null;
}): ClerkProfileFields {
  const emails = u.emailAddresses ?? [];
  const primary = emails.find((e) => e.id === u.primaryEmailAddressId) ?? emails[0];
  return clean({
    email: primary?.emailAddress,
    name: displayName(u.firstName, u.lastName, u.username),
    imageUrl: u.imageUrl ?? undefined,
  });
}
