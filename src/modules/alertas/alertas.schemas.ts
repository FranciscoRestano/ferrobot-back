import { z } from "zod";

export const alertaIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de alerta inválido."),
});

export const listarAlertasQuerySchema = z.object({
  estado: z.enum(["PENDIENTE", "ATENDIDA"]).optional(),
});

export type ListarAlertasQuery = z.infer<typeof listarAlertasQuerySchema>;
