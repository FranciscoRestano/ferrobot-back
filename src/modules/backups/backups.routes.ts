import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  backupFilenameParamSchema,
  crearBackupQuerySchema,
  restaurarBackupBodySchema,
} from "./backups.schemas";
import {
  crearBackup,
  eliminarBackup,
  listarBackups,
  obtenerRutaBackupParaDescarga,
  restaurarBackup,
} from "./backups.service";

export const backupsRouter = Router();

backupsRouter.use("/api/backups", requireAuth, requireRole("ADMIN"));

backupsRouter.get(
  "/api/backups",
  asyncHandler(async (_req, res) => {
    res.json(await listarBackups());
  })
);

backupsRouter.post(
  "/api/backups",
  validateRequest({ query: crearBackupQuerySchema }),
  asyncHandler(async (req, res) => {
    const { format } = req.query as unknown as {
      format: "json" | "sql" | "enc";
    };
    const created = await crearBackup(format);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "BACKUP_CREAR",
      entidad: "backup",
      entidadId: created.filename,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Formato ${created.format} (${created.sizeBytes} bytes)`,
    });
    res.status(201).json(created);
  })
);

backupsRouter.get(
  "/api/backups/:filename/download",
  validateRequest({ params: backupFilenameParamSchema }),
  asyncHandler(async (req, res) => {
    const { filename } = req.params as unknown as { filename: string };
    const fullPath = await obtenerRutaBackupParaDescarga(filename);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "BACKUP_DESCARGAR",
      entidad: "backup",
      entidadId: filename,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Descarga de ${filename}`,
    });
    res.download(fullPath, filename);
  })
);

backupsRouter.post(
  "/api/backups/:filename/restore",
  validateRequest({
    params: backupFilenameParamSchema,
    body: restaurarBackupBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { filename } = req.params as unknown as { filename: string };
    const result = await restaurarBackup(filename);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "BACKUP_RESTAURAR",
      entidad: "backup",
      entidadId: filename,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Restauración completa desde ${filename}`,
    });
    res.json(result);
  })
);

backupsRouter.delete(
  "/api/backups/:filename",
  validateRequest({ params: backupFilenameParamSchema }),
  asyncHandler(async (req, res) => {
    const { filename } = req.params as unknown as { filename: string };
    await eliminarBackup(filename);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "BACKUP_ELIMINAR",
      entidad: "backup",
      entidadId: filename,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Eliminación de ${filename}`,
    });
    res.json({ ok: true });
  })
);
