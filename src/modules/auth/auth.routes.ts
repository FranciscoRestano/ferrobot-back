import { Router, type Response } from "express";
import { env } from "../../config/env";
import { extractToken, requireAuth, revokeToken } from "../../middlewares/auth";
import { authRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  changePasswordBodySchema,
  loginBodySchema,
  resetPasswordWithTokenBodySchema,
  type LoginBody,
} from "./auth.schemas";
import {
  cambiarPasswordPropia,
  loginUsuario,
  mapAuthUserDto,
  resetearPasswordConToken,
} from "./auth.service";

export const authRouter = Router();

function setSessionCookie(res: Response, token: string): void {
  res.cookie(env.jwt.cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: "/",
    maxAge: 8 * 60 * 60 * 1000,
  });
}

authRouter.post(
  "/api/auth/login",
  authRateLimiter,
  validateRequest({ body: loginBodySchema }),
  asyncHandler(async (req, res) => {
    const body = req.body as LoginBody;
    try {
      const result = await loginUsuario(body);
      void registrarAuditoria({
        usuarioId: result.user.id,
        username: result.user.username,
        rol: result.user.role,
        accion: "AUTH_LOGIN",
        entidad: "usuario",
        entidadId: result.user.id,
        resultado: "OK",
        ip: req.ip ?? null,
        detalle: "Inicio de sesión exitoso",
      });
      setSessionCookie(res, result.token);
      res.json(result);
    } catch (err) {
      void registrarAuditoria({
        username: body.identifier,
        accion: "AUTH_LOGIN_FALLIDO",
        entidad: "usuario",
        resultado: "DENEGADO",
        ip: req.ip ?? null,
        detalle: "Credenciales inválidas o usuario inactivo",
      });
      throw err;
    }
  })
);

authRouter.post("/api/auth/logout", (req, res) => {
  const extracted = extractToken(req);
  const revokedUser = extracted ? revokeToken(extracted.token) : null;
  if (revokedUser) {
    void registrarAuditoria({
      usuarioId: revokedUser.userId ?? null,
      username: revokedUser.username ?? null,
      rol: revokedUser.rol ?? null,
      accion: "AUTH_LOGOUT",
      entidad: "usuario",
      entidadId: revokedUser.userId ?? null,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: "Cierre de sesión",
    });
  }
  res.clearCookie(env.jwt.cookieName, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: "/",
  });
  res.json({ ok: true });
});

authRouter.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: mapAuthUserDto(req.user!) });
});

authRouter.post(
  "/api/auth/change-password",
  requireAuth,
  validateRequest({ body: changePasswordBodySchema }),
  asyncHandler(async (req, res) => {
    await cambiarPasswordPropia(req.user!, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "AUTH_CHANGE_PASSWORD",
      entidad: "usuario",
      entidadId: req.user!.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: "Cambio de contraseña propia",
    });
    res.json({ ok: true });
  })
);

authRouter.post(
  "/api/auth/reset-password",
  authRateLimiter,
  validateRequest({ body: resetPasswordWithTokenBodySchema }),
  asyncHandler(async (req, res) => {
    try {
      const result = await resetearPasswordConToken(req.body);
      void registrarAuditoria({
        usuarioId: result.userId,
        username: result.username,
        accion: "AUTH_RESET_PASSWORD_TOKEN",
        entidad: "usuario",
        entidadId: result.userId,
        resultado: "OK",
        ip: req.ip ?? null,
        detalle: "Contraseña actualizada con código de recuperación de un solo uso",
      });
      res.json({ ok: true });
    } catch (err) {
      void registrarAuditoria({
        accion: "AUTH_RESET_PASSWORD_TOKEN",
        entidad: "usuario",
        resultado: "DENEGADO",
        ip: req.ip ?? null,
        detalle: "Intento de recuperación con código inválido o vencido",
      });
      throw err;
    }
  })
);
