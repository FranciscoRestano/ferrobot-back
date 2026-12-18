import { z } from "zod";

export const notificacionIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de notificación inválido."),
});

export const crearNotificacionBodySchema = z.object({
  titulo: z.string().trim().min(3, "El título debe tener al menos 3 caracteres.").max(120),
  mensaje: z.string().trim().min(3, "El mensaje debe tener al menos 3 caracteres.").max(1000),
  prioridad: z.enum(["INFO", "AVISO", "URGENTE"]).default("INFO"),
  destinatarioId: z.number().int().positive().nullable().optional(),
  expiraEn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
    .nullable()
    .optional(),
});

export const listarMiasQuerySchema = z.object({
  soloNoLeidas: z.enum(["0", "1", "true", "false"]).optional(),
});

export const correoIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de correo inválido."),
});

export const enviarCorreoBodySchema = z
  .object({
    asunto: z
      .string()
      .trim()
      .min(3, "El asunto debe tener al menos 3 caracteres.")
      .max(150),
    mensaje: z
      .string()
      .trim()
      .min(3, "El mensaje debe tener al menos 3 caracteres.")
      .max(2000),
    prioridad: z.enum(["INFO", "AVISO", "URGENTE"]).default("INFO"),
    alcance: z.enum(["TODOS", "VENDEDORES", "INDIVIDUAL"]).default("TODOS"),
    destinatarioId: z.number().int().positive().nullable().optional(),
    publicarEnBandeja: z.boolean().default(true),
    expiraEn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
      .nullable()
      .optional(),
  })
  .refine(
    (data) => data.alcance !== "INDIVIDUAL" || typeof data.destinatarioId === "number",
    {
      message: "Debés seleccionar un empleado destinatario para el envío individual.",
      path: ["destinatarioId"],
    }
  );

export type CrearNotificacionBody = z.infer<typeof crearNotificacionBodySchema>;
export type ListarMiasQuery = z.infer<typeof listarMiasQuerySchema>;
export type EnviarCorreoBody = z.infer<typeof enviarCorreoBodySchema>;
