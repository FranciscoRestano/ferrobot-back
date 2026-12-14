import { z } from "zod";

export const reglaIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de regla inválido."),
});

export const listarReglasQuerySchema = z.object({
  tipo: z.enum(["SINONIMO", "JERGA", "REGLA"]).optional(),
  includeInactive: z.enum(["0", "1", "true", "false"]).optional(),
});

export const crearReglaBodySchema = z.object({
  tipo: z.enum(["SINONIMO", "JERGA", "REGLA"]).default("SINONIMO"),
  termino: z.string().trim().min(2).max(80),
  correccion: z.string().trim().min(2).max(255),
});

export const actualizarReglaBodySchema = z
  .object({
    tipo: z.enum(["SINONIMO", "JERGA", "REGLA"]).optional(),
    termino: z.string().trim().min(2).max(80).optional(),
    correccion: z.string().trim().min(2).max(255).optional(),
    activa: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export type ListarReglasQuery = z.infer<typeof listarReglasQuerySchema>;
export type CrearReglaBody = z.infer<typeof crearReglaBodySchema>;
export type ActualizarReglaBody = z.infer<typeof actualizarReglaBodySchema>;
