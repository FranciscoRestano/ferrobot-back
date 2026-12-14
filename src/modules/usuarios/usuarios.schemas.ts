import { z } from "zod";
import { passwordPolicySchema } from "../auth/auth.schemas";

export const usuarioIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de usuario inválido."),
});

export const listarUsuariosQuerySchema = z.object({
  rol: z.enum(["ADMIN", "VENDEDOR"]).optional(),
  activo: z.enum(["0", "1", "true", "false"]).optional(),
});

export const crearUsuarioBodySchema = z.object({
  nombre: z.string().trim().min(2).max(100),
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "El username solo puede contener letras, números, puntos, guiones y guiones bajos."
    ),
  email: z.string().trim().email("Email inválido.").max(120).toLowerCase(),
  password: passwordPolicySchema,
  rol: z.enum(["ADMIN", "VENDEDOR"]).default("VENDEDOR"),
});

export const actualizarUsuarioBodySchema = z
  .object({
    nombre: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email("Email inválido.").max(120).toLowerCase().optional(),
    rol: z.enum(["ADMIN", "VENDEDOR"]).optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export const resetPasswordBodySchema = z.object({
  newPassword: passwordPolicySchema,
});

export type ListarUsuariosQuery = z.infer<typeof listarUsuariosQuerySchema>;
export type CrearUsuarioBody = z.infer<typeof crearUsuarioBodySchema>;
export type ActualizarUsuarioBody = z.infer<typeof actualizarUsuarioBodySchema>;
