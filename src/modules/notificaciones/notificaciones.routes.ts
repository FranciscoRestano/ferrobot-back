import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  crearNotificacionBodySchema,
  listarMiasQuerySchema,
  notificacionIdParamSchema,
} from "./notificaciones.schemas";
import {
  crearNotificacion,
  eliminarNotificacion,
  listarMisNotificaciones,
  listarNotificacionesEnviadas,
  marcarNotificacionComoLeida,
} from "./notificaciones.service";

export const notificacionesRouter = Router();

notificacionesRouter.use("/api/notificaciones", requireAuth);

notificacionesRouter.get(
  "/api/notificaciones/mias",
  validateRequest({ query: listarMiasQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarMisNotificaciones(req.user!, req.query as never));
  })
);

notificacionesRouter.get(
  "/api/notificaciones/enviadas",
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json(await listarNotificacionesEnviadas());
  })
);

notificacionesRouter.post(
  "/api/notificaciones",
  requireRole("ADMIN"),
  validateRequest({ body: crearNotificacionBodySchema }),
  asyncHandler(async (req, res) => {
    const created = await crearNotificacion(req.body, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "NOTIFICACION_CREAR",
      entidad: "notificacion",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `[${created.prioridad}] ${created.alcance}: ${created.titulo}`,
    });
    res.status(201).json(created);
  })
);

notificacionesRouter.post(
  "/api/notificaciones/:id/leer",
  validateRequest({ params: notificacionIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await marcarNotificacionComoLeida(id, req.user!));
  })
);

notificacionesRouter.delete(
  "/api/notificaciones/:id",
  requireRole("ADMIN"),
  validateRequest({ params: notificacionIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarNotificacion(id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "NOTIFICACION_ELIMINAR",
      entidad: "notificacion",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja de comunicado #${id}`,
    });
    res.json({ ok: true });
  })
);
