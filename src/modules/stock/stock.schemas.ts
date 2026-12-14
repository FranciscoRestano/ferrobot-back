import { z } from "zod";

export const listarMovimientosQuerySchema = z.object({
  varianteId: z.coerce.number().int().positive().optional(),
  tipo: z.enum(["INGRESO", "EGRESO", "AJUSTE"]).optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const crearMovimientoBodySchema = z
  .object({
    variantId: z.number().int().positive(),
    type: z.enum(["INGRESO", "EGRESO", "AJUSTE"]),
    qty: z.number().int().positive().max(100000).optional(),
    newStock: z.number().int().min(0).max(1000000).optional(),
    reason: z.string().trim().min(3).max(200),
  })
  .superRefine((data, ctx) => {
    if (data.type === "AJUSTE") {
      if (data.newStock === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newStock"],
          message: "Para un AJUSTE debés indicar 'newStock' (stock contado).",
        });
      }
      return;
    }

    if (data.qty === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qty"],
        message: "Para INGRESO o EGRESO debés indicar 'qty' positivo.",
      });
    }
  });

export type ListarMovimientosQuery = z.infer<typeof listarMovimientosQuerySchema>;
export type CrearMovimientoBody = z.infer<typeof crearMovimientoBodySchema>;
