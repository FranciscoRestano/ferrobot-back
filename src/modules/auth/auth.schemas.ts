import { z } from "zod";

export const loginBodySchema = z
  .object({
    identifier: z.string().trim().min(1).max(120).optional(),
    username: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().min(1).max(120).optional(),
    password: z.string().min(1, "La contraseña es requerida.").max(128),
  })
  .transform((data, ctx) => {
    const identifier = data.identifier ?? data.username ?? data.email;
    if (!identifier || !identifier.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "Ingresá tu usuario o email.",
      });
      return z.NEVER;
    }
    return {
      identifier: identifier.trim(),
      password: data.password,
    };
  });

export const passwordPolicySchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres.")
  .max(128, "La contraseña no puede superar los 128 caracteres.")
  .regex(/[A-Za-z]/, "La contraseña debe contener al menos una letra.")
  .regex(/\d/, "La contraseña debe contener al menos un número.");

export const changePasswordBodySchema = z.object({
  currentPassword: z
    .string()
    .min(1, "Ingresá tu contraseña actual.")
    .max(128),
  newPassword: passwordPolicySchema,
});

export const resetPasswordWithTokenBodySchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, "El código de recuperación es inválido.")
    .max(256),
  newPassword: passwordPolicySchema,
});

export type LoginBody = z.infer<typeof loginBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
export type ResetPasswordWithTokenBody = z.infer<
  typeof resetPasswordWithTokenBodySchema
>;
