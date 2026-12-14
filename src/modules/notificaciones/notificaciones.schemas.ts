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

export type CrearNotificacionBody = z.infer<typeof crearNotificacionBodySchema>;
export type ListarMiasQuery = z.infer<typeof listarMiasQuerySchema>;
