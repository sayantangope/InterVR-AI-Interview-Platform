import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(8).max(128);
const code = z.string().trim().regex(/^\d{6}$/);

export const signUpSchema = z.strictObject({
  email,
  password,
  name: z.string().trim().min(1).max(100).optional(),
});
export const confirmSchema = z.strictObject({ email, code });
export const emailOnlySchema = z.strictObject({ email });
export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(256) });
export const resetSchema = z.strictObject({ email, code, newPassword: password });

export type SignUpInput = z.infer<typeof signUpSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
