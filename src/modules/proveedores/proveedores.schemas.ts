import { z } from "zod";

export const proveedorIdParamSchema = z.object({
  id: z.coerce.number().int().positive("ID de proveedor inválido."),
});

export const listarProveedoresQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  includeInactive: z.enum(["0", "1", "true", "false"]).optional(),
});

const cuitSchema = z
  .string()
  .trim()
  .regex(/^(\d{2}-\d{8}-\d|\d{11})$/, "El CUIT debe tener formato XX-XXXXXXXX-X o 11 dígitos.");

export const crearProveedorBodySchema = z.object({
  razonSocial: z.string().trim().min(2).max(120),
  cuit: cuitSchema,
  telefono: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email("Email inválido.").max(120).nullable().optional(),
  direccion: z.string().trim().max(180).nullable().optional(),
});

export const actualizarProveedorBodySchema = z
  .object({
    razonSocial: z.string().trim().min(2).max(120).optional(),
    cuit: cuitSchema.optional(),
    telefono: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().email("Email inválido.").max(120).nullable().optional(),
    direccion: z.string().trim().max(180).nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export type ListarProveedoresQuery = z.infer<typeof listarProveedoresQuerySchema>;
export type CrearProveedorBody = z.infer<typeof crearProveedorBodySchema>;
export type ActualizarProveedorBody = z.infer<typeof actualizarProveedorBodySchema>;
