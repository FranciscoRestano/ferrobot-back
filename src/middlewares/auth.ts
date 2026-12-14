import type { Request, RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { RowDataPacket } from "mysql2/promise";
import { env } from "../config/env";
import { pool } from "../db/pool";
import { registrarAuditoria } from "../modules/auditoria/auditoria.service";
import { ForbiddenError, UnauthorizedError } from "../shared/errors";

export type UserRole = "ADMIN" | "VENDEDOR";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  nombre: string;
  rol: UserRole;
}

export interface ExtractedToken {
  token: string;
  source: "bearer" | "cookie";
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface UsuarioAuthRow extends RowDataPacket {
  id: number;
  nombre: string;
  username: string;
  email: string;
  rol: UserRole;
  activo: number;
}

// ---------------------------------------------------------------------------
// Revocación en memoria de JWT (jti en logout y corte por usuario)
// ---------------------------------------------------------------------------

const revokedJtis = new Map<string, number>();
const userRevokedBefore = new Map<number, number>();
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function pruneExpiredRevocations(nowMs = Date.now()): void {
  for (const [jti, expMs] of revokedJtis.entries()) {
    if (expMs <= nowMs) {
      revokedJtis.delete(jti);
    }
  }
}

const cleanupTimer = setInterval(() => {
  pruneExpiredRevocations();
}, 15 * 60 * 1000);
cleanupTimer.unref();

export function revokeToken(token: string): {
  userId?: number;
  username?: string;
  rol?: string;
} | null {
  try {
    const verified = jwt.verify(token, env.jwt.secret, {
      algorithms: ["HS256"],
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    });
    if (typeof verified === "string" || !verified) return null;
    if (typeof verified.jti === "string" && verified.jti.length > 0) {
      const expMs =
        typeof verified.exp === "number"
          ? verified.exp * 1000
          : Date.now() + 8 * 60 * 60 * 1000;
      revokedJtis.set(verified.jti, expMs);
      pruneExpiredRevocations();
    }
    const subId = Number(verified.sub);
    return {
      ...(Number.isInteger(subId) && subId > 0 ? { userId: subId } : {}),
      ...(typeof verified.username === "string"
        ? { username: verified.username }
        : {}),
      ...(typeof verified.rol === "string" ? { rol: verified.rol } : {}),
    };
  } catch {
    return null;
  }
}

export function revokeUserTokens(userId: number): void {
  userRevokedBefore.set(userId, Math.floor(Date.now() / 1000));
}

export function parseCookies(
  cookieHeader: string | undefined
): Record<string, string> {
  if (!cookieHeader) return {};

  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function extractToken(req: Request): ExtractedToken | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return { token: match[1].trim(), source: "bearer" };
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[env.jwt.cookieName];
  if (cookieToken && cookieToken.length > 0) {
    return { token: cookieToken, source: "cookie" };
  }

  return null;
}

function resolveRequestOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.trim()) {
    return origin.trim();
  }
  const referer = req.headers.referer;
  if (typeof referer === "string" && referer.trim()) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const extracted = extractToken(req);
  if (!extracted) {
    next(new UnauthorizedError("Se requiere autenticación."));
    return;
  }

  // Protección CSRF cuando el cliente autentica vía cookie HttpOnly en mutaciones.
  if (
    extracted.source === "cookie" &&
    STATE_CHANGING_METHODS.has(req.method.toUpperCase())
  ) {
    const reqOrigin = resolveRequestOrigin(req);
    if (!reqOrigin || !env.corsOrigins.includes(reqOrigin)) {
      next(
        new ForbiddenError("Solicitud rechazada por validación de origen (CSRF).")
      );
      return;
    }
  }

  let decoded: JwtPayload;
  try {
    const verified = jwt.verify(extracted.token, env.jwt.secret, {
      algorithms: ["HS256"],
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    });
    if (typeof verified === "string" || !verified) {
      next(new UnauthorizedError());
      return;
    }
    decoded = verified;
  } catch {
    next(new UnauthorizedError());
    return;
  }

  if (typeof decoded.jti === "string" && revokedJtis.has(decoded.jti)) {
    const expMs = revokedJtis.get(decoded.jti) ?? 0;
    if (expMs > Date.now()) {
      next(new UnauthorizedError("La sesión fue cerrada. Iniciá sesión nuevamente."));
      return;
    }
    revokedJtis.delete(decoded.jti);
  }

  const userId = Number(decoded.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    next(new UnauthorizedError());
    return;
  }

  const revokedBeforeSec = userRevokedBefore.get(userId);
  if (
    revokedBeforeSec !== undefined &&
    (typeof decoded.iat !== "number" || decoded.iat <= revokedBeforeSec)
  ) {
    next(new UnauthorizedError("La sesión fue revocada. Iniciá sesión nuevamente."));
    return;
  }

  pool
    .query<UsuarioAuthRow[]>(
      `SELECT id, nombre, username, email, rol, activo
       FROM usuarios
       WHERE id = ?
       LIMIT 1`,
      [userId]
    )
    .then(([rows]) => {
      const user = rows[0];
      if (!user || user.activo !== 1) {
        next(new UnauthorizedError("Usuario inactivo o sesión inválida."));
        return;
      }

      req.user = {
        id: user.id,
        nombre: user.nombre,
        username: user.username,
        email: user.email,
        rol: user.rol,
      };
      next();
    })
    .catch(next);
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new UnauthorizedError("Se requiere autenticación."));
      return;
    }

    if (!roles.includes(req.user.rol)) {
      const ruta = (req.originalUrl || req.url).split("?")[0] ?? "/";
      void registrarAuditoria({
        usuarioId: req.user.id,
        username: req.user.username,
        rol: req.user.rol,
        accion: "ACCESO_DENEGADO",
        entidad: "ruta",
        entidadId: ruta,
        resultado: "DENEGADO",
        ip: req.ip ?? null,
        detalle: `${req.method} ${ruta} requiere ${roles.join("/")}`,
      });
      next(new ForbiddenError("No tenés permisos para realizar esta acción."));
      return;
    }

    next();
  };
}
