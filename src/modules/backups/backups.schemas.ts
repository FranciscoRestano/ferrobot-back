import { z } from "zod";

export const crearBackupQuerySchema = z.object({
  format: z.enum(["json", "sql", "enc"]).default("json"),
});

export const backupFilenameParamSchema = z.object({
  filename: z
    .string()
    .trim()
    .regex(
      /^backup-[0-9TZ-]+\.(json|sql|enc)$/,
      "Nombre de archivo de backup inválido."
    ),
});

export const restaurarBackupBodySchema = z.object({
  confirm: z.literal("RESTAURAR", {
    errorMap: () => ({
      message: 'Debés confirmar la restauración enviando { "confirm": "RESTAURAR" }.',
    }),
  }),
});

export type CrearBackupQuery = z.infer<typeof crearBackupQuerySchema>;
export type RestaurarBackupBody = z.infer<typeof restaurarBackupBodySchema>;
