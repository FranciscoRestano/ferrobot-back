import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import { generarTokenResetPasswordUsuario } from "../auth";
import {
  actualizarUsuarioBodySchema,
  crearUsuarioBodySchema,
  listarUsuariosQuerySchema,
  resetPasswordBodySchema,
  usuarioIdParamSchema,
} from "./usuarios.schemas";
import {
  actualizarUsuario,
  crearUsuario,
  listarUsuarios,
  resetearPasswordUsuario,
} from "./usuarios.service";

export const usuariosRouter = Router();

usuariosRouter.use("/api/usuarios", requireAuth, requireRole("ADMIN"));

usuariosRouter.get(
  "/api/usuarios",
  validateRequest({ query: listarUsuariosQuerySchema }),
  asyncHandler(async (req, res) => {
    const usuarios = await listarUsuarios(req.query as never);
    res.json(usuarios);
  })
);

usuariosRouter.post(
  "/api/usuarios",
  validateRequest({ body: crearUsuarioBodySchema }),
  asyncHandler(async (req, res) => {
    const usuario = await crearUsuario(req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "USUARIO_CREAR",
      entidad: "usuario",
      entidadId: usuario.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta usuario ${usuario.username} (${usuario.role})`,
    });
    res.status(201).json(usuario);
  })
);

usuariosRouter.patch(
  "/api/usuarios/:id",
  validateRequest({
    params: usuarioIdParamSchema,
    body: actualizarUsuarioBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const usuario = await actualizarUsuario(id, req.user!, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "USUARIO_EDITAR",
      entidad: "usuario",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición usuario ${usuario.username} (rol=${usuario.role}, activo=${usuario.active})`,
    });
    res.json(usuario);
  })
);

usuariosRouter.patch(
  "/api/usuarios/:id/password",
  validateRequest({
    params: usuarioIdParamSchema,
    body: resetPasswordBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const { newPassword } = req.body as { newPassword: string };
    await resetearPasswordUsuario(id, newPassword);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "USUARIO_RESET_PASSWORD",
      entidad: "usuario",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Reset de contraseña para usuario #${id}`,
    });
    res.json({ ok: true });
  })
);

usuariosRouter.post(
  "/api/usuarios/:id/reset-token",
  validateRequest({ params: usuarioIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const generated = await generarTokenResetPasswordUsuario(id, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "USUARIO_GENERAR_RESET_TOKEN",
      entidad: "usuario",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Código de recuperación de un solo uso generado para ${generated.username} (vence en ${generated.expiresInMinutes} min)`,
    });
    res.status(201).json(generated);
  })
);
