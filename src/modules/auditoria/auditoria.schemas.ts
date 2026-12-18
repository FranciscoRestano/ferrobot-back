import { z } from "zod";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const listarAuditoriaQuerySchema = z.object({
  accion: z.string().trim().max(60).optional(),
  entidad: z.string().trim().max(50).optional(),
  resultado: z.enum(["OK", "ERROR", "DENEGADO"]).optional(),
  usuarioId: z.coerce.number().int().positive().optional(),
  from: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  to: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  soloAccesos: z.enum(["0", "1", "true", "false"]).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  format: z.enum(["json", "csv"]).default("json"),
});

export type ListarAuditoriaQuery = z.infer<typeof listarAuditoriaQuerySchema>;
