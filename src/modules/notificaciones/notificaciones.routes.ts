import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  correoIdParamSchema,
  crearNotificacionBodySchema,
  enviarCorreoBodySchema,
  listarMiasQuerySchema,
  notificacionIdParamSchema,
} from "./notificaciones.schemas";
import {
  crearNotificacion,
  eliminarNotificacion,
  enviarCorreoPersonal,
  listarCorreosEnviados,
  listarMisNotificaciones,
  listarNotificacionesEnviadas,
  marcarNotificacionComoLeida,
  obtenerArchivoEmlCorreo,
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

notificacionesRouter.get(
  "/api/notificaciones/correos",
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json(await listarCorreosEnviados());
  })
);

notificacionesRouter.post(
  "/api/notificaciones/correo",
  requireRole("ADMIN"),
  validateRequest({ body: enviarCorreoBodySchema }),
  asyncHandler(async (req, res) => {
    const created = await enviarCorreoPersonal(req.body, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "CORREO_ENVIAR",
      entidad: "correo",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `[${created.prioridad}/${created.canal}] ${created.alcance} (${created.cantidadDestinatarios} dest.): ${created.asunto}`,
    });
    res.status(201).json(created);
  })
);

notificacionesRouter.get(
  "/api/notificaciones/correos/:id/eml",
  requireRole("ADMIN"),
  validateRequest({ params: correoIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const eml = await obtenerArchivoEmlCorreo(id);
    res.setHeader("Content-Type", "message/rfc822; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${eml.filename}"`
    );
    res.send(eml.content);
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
