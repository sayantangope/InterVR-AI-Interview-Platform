import { z } from "zod";

/** PATCH /me/account body. */
export const accountUpdateSchema = z
  .strictObject({
    name: z.string().trim().min(2, "Name is required").max(200).optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
  })
  .refine((v) => v.name !== undefined || v.newPassword !== undefined, { message: "Nothing to update" })
  .refine((v) => v.newPassword === undefined || Boolean(v.currentPassword), {
    message: "Enter your current password",
    path: ["currentPassword"],
  });
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;

/** DELETE /me body: typing the word is the "are you sure" (and an accidental-call guard). */
export const deleteAccountSchema = z.strictObject({
  confirm: z.literal("DELETE"),
});
