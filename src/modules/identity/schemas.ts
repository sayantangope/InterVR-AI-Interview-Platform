import { z } from "zod";

/** PATCH /me/account body. */
export const accountUpdateSchema = z
  .strictObject({
    name: z.string().trim().min(2, "Name is required").max(200).optional(),
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{4,64}$/, "Username must be 4-64 letters, numbers, _ or -")
      .optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
  })
  .refine((v) => v.name !== undefined || v.username !== undefined || v.newPassword !== undefined, {
    message: "Nothing to update",
  });
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;

/** DELETE /me body: typing the word is the "are you sure" (and an accidental-call guard). */
export const deleteAccountSchema = z.strictObject({
  confirm: z.literal("DELETE"),
});
