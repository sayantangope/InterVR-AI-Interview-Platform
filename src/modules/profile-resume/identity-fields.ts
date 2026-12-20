/** Fields we copy from the sign-in provider (Amazon Cognito) into our profile. Undefined keys are omitted. */
export interface IdentityFields {
  email?: string;
  name?: string;
  imageUrl?: string;
}

/** What Cognito's GetUser gives us. There is no profile photo: imageUrl stays unset. */
export function fieldsFromCognitoUser(u: { email?: string; name?: string }): IdentityFields {
  const out: IdentityFields = {};
  if (u.email) out.email = u.email;
  if (u.name?.trim()) out.name = u.name.trim();
  return out;
}
