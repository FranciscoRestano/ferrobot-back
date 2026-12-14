import { z } from "zod";
import type { PaymentMethodDb } from "./ventas.types";

export const ventaIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de venta inválido."),
});

const paymentSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .pipe(z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA"]));

const saleItemsSchema = z
  .array(
    z.object({
      variantId: z.number().int().positive(),
      qty: z.number().int().positive().max(10000),
    })
  )
  .min(1, "La venta debe incluir al menos un ítem.")
  .max(100, "No podés superar los 100 ítems por venta.")
  .superRefine((items, ctx) => {
    const seen = new Set<number>();
    for (const [idx, item] of items.entries()) {
      if (seen.has(item.variantId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [idx, "variantId"],
          message: `La variante ${item.variantId} está repetida en la lista.`,
        });
      }
      seen.add(item.variantId);
    }
  });

const installmentsSchema = z
  .union([z.literal(1), z.literal(3), z.literal(6)])
  .default(1);

const amountReceivedSchema = z
  .number()
  .finite()
  .positive("El monto recibido debe ser mayor a cero.")
  .max(100000000)
  .optional();

export const cotizarVentaBodySchema = z.object({
  payment: paymentSchema,
  installments: installmentsSchema,
  amountReceived: amountReceivedSchema,
  items: saleItemsSchema,
});

export const crearVentaBodySchema = z.object({
  payment: paymentSchema,
  installments: installmentsSchema,
  amountReceived: amountReceivedSchema,
  items: saleItemsSchema,
  notes: z.string().trim().max(255).nullable().optional(),
});

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const listarVentasQuerySchema = z.object({
  from: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  to: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  estado: z.enum(["CONFIRMADA", "ANULADA"]).optional(),
  formaPago: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase() as PaymentMethodDb)
    .pipe(z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA"]))
    .optional(),
  usuarioId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const cierreCajaQuerySchema = z.object({
  date: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  from: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
  to: z.string().regex(dateRegex, "Formato de fecha inválido (YYYY-MM-DD).").optional(),
});

export type CotizarVentaBody = z.infer<typeof cotizarVentaBodySchema>;
export type CrearVentaBody = z.infer<typeof crearVentaBodySchema>;
export type ListarVentasQuery = z.infer<typeof listarVentasQuerySchema>;
export type CierreCajaQuery = z.infer<typeof cierreCajaQuerySchema>;
