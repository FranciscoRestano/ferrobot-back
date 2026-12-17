import { z } from "zod";
import type { PaymentMethodDb } from "../ventas/ventas.types";

const formatSchema = z.enum(["json", "csv", "xls"]).default("json");

export const reporteVentasQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).")
    .optional(),
  formaPago: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase() as PaymentMethodDb)
    .pipe(z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA"]))
    .optional(),
  format: formatSchema,
});

export const reporteReposicionQuerySchema = z.object({
  proveedorId: z.coerce.number().int().positive().optional(),
  format: formatSchema,
});

export const reporteInventarioQuerySchema = z.object({
  categoriaId: z.coerce.number().int().positive().optional(),
  format: formatSchema,
});

export type ReporteVentasQuery = z.infer<typeof reporteVentasQuerySchema>;
export type ReporteReposicionQuery = z.infer<typeof reporteReposicionQuerySchema>;
export type ReporteInventarioQuery = z.infer<typeof reporteInventarioQuerySchema>;
