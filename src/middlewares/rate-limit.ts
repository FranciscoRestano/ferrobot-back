import rateLimit from "express-rate-limit";
import { env } from "../config/env";

function rateLimitPayload(message: string) {
  return {
    error: message,
    code: "RATE_LIMIT_EXCEEDED",
  };
}

export const globalRateLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.max,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: rateLimitPayload(
    "Demasiadas solicitudes desde esta IP. Intentá nuevamente más tarde."
  ),
});

export const authRateLimiter = rateLimit({
  windowMs: env.rateLimit.authWindowMs,
  max: env.rateLimit.authMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: rateLimitPayload(
    "Demasiados intentos de inicio de sesión. Esperá unos minutos antes de reintentar."
  ),
});

export const aiRateLimiter = rateLimit({
  windowMs: env.rateLimit.aiWindowMs,
  max: env.rateLimit.aiMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.user ? `user:${req.user.id}` : `ip:${req.ip || "unknown"}`,
  message: rateLimitPayload(
    "Alcanzaste el límite de consultas por minuto al asistente. Esperá unos segundos."
  ),
});
