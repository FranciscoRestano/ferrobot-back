import { z } from "zod";

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive("ID inválido."),
});

export const catalogoQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  brandId: z.coerce.number().int().positive().optional(),
  stockState: z.enum(["ok", "low", "out"]).optional(),
  includeInactive: z.enum(["0", "1", "true", "false"]).optional(),
});

export const simpleListQuerySchema = z.object({
  includeInactive: z.enum(["0", "1", "true", "false"]).optional(),
});

export const crearCategoriaBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(255).nullable().optional(),
});

export const actualizarCategoriaBodySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(255).nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export const crearMarcaBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export const actualizarMarcaBodySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export const crearVarianteBodySchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((v) => v.toUpperCase()),
  label: z.string().trim().min(1).max(80),
  order: z.number().finite().min(0).max(99999999).default(0),
  price: z.number().finite().min(0),
  cost: z.number().finite().min(0),
  stock: z.number().int().min(0).default(0),
  minStock: z.number().int().min(0).default(0),
  location: z.string().trim().min(1).max(80).default("Sin asignar"),
  tagsExtra: z.string().trim().max(200).default(""),
});

export const actualizarVarianteBodySchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .transform((v) => v.toUpperCase())
      .optional(),
    label: z.string().trim().min(1).max(80).optional(),
    order: z.number().finite().min(0).max(99999999).optional(),
    price: z.number().finite().min(0).optional(),
    cost: z.number().finite().min(0).optional(),
    minStock: z.number().int().min(0).optional(),
    location: z.string().trim().min(1).max(80).optional(),
    tagsExtra: z.string().trim().max(200).optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

const localImageSchema = z
  .string()
  .trim()
  .max(255)
  .refine(
    (val) => !val.includes("..") && /^\/?[a-zA-Z0-9/_-]+\.(png|jpe?g|webp)$/i.test(val),
    "La ruta de imagen debe ser local y relativa (.png, .jpg, .jpeg, .webp)."
  );

export const crearProductoBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(150),
  categoryId: z.number().int().positive(),
  brandId: z.number().int().positive(),
  providerId: z.number().int().positive(),
  kind: z.enum(["measure", "option"]).default("measure"),
  description: z.string().trim().max(2000).nullable().optional(),
  aiDescription: z.string().trim().max(2000).nullable().optional(),
  tags: z.string().trim().max(300).default(""),
  image: localImageSchema.nullable().optional(),
  variants: z.array(crearVarianteBodySchema).max(50).optional(),
});

export const actualizarProductoBodySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .transform((v) => v.toUpperCase())
      .optional(),
    name: z.string().trim().min(2).max(150).optional(),
    categoryId: z.number().int().positive().optional(),
    brandId: z.number().int().positive().optional(),
    providerId: z.number().int().positive().optional(),
    kind: z.enum(["measure", "option"]).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    aiDescription: z.string().trim().max(2000).nullable().optional(),
    tags: z.string().trim().max(300).optional(),
    image: localImageSchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debés enviar al menos un campo para actualizar.",
  });

export type CatalogoQuery = z.infer<typeof catalogoQuerySchema>;
export type CrearCategoriaBody = z.infer<typeof crearCategoriaBodySchema>;
export type ActualizarCategoriaBody = z.infer<typeof actualizarCategoriaBodySchema>;
export type CrearMarcaBody = z.infer<typeof crearMarcaBodySchema>;
export type ActualizarMarcaBody = z.infer<typeof actualizarMarcaBodySchema>;
export type CrearVarianteBody = z.infer<typeof crearVarianteBodySchema>;
export type ActualizarVarianteBody = z.infer<typeof actualizarVarianteBodySchema>;
export type CrearProductoBody = z.infer<typeof crearProductoBodySchema>;
export type ActualizarProductoBody = z.infer<typeof actualizarProductoBodySchema>;
