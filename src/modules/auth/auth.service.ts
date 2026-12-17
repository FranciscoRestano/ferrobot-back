import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { withTransaction } from "../../db/pool";
import { revokeUserTokens, type AuthUser, type UserRole } from "../../middlewares/auth";
import {
  BadRequestError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from "../../shared/errors";
import {
  actualizarPasswordHash,
  asegurarTablaPasswordReset,
  buscarUsuarioPorCredencial,
  buscarUsuarioPorIdConHash,
  consumirTokenResetPasswordTx,
  guardarTokenResetPasswordRepo,
} from "./auth.repository";
import type {
  ChangePasswordBody,
  LoginBody,
  ResetPasswordWithTokenBody,
} from "./auth.schemas";

const BCRYPT_ROUNDS = 10;
const RESET_TOKEN_TTL_MINUTES = 30;
// Hash válido precalculado para igualar tiempos de cómputo cuando el usuario no existe.
const DUMMY_BCRYPT_HASH =
  "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

interface FailedLoginState {
  count: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

const failedLoginAttempts = new Map<string, FailedLoginState>();

function pruneFailedLoginAttempts(nowMs = Date.now()): void {
  for (const [key, state] of failedLoginAttempts.entries()) {
    const expiredWindow = nowMs - state.windowStartMs > env.rateLimit.authWindowMs;
    const unlocked = state.lockedUntilMs <= nowMs;
    if (expiredWindow && unlocked) {
      failedLoginAttempts.delete(key);
    }
  }
}

const failedLoginCleanup = setInterval(() => {
  pruneFailedLoginAttempts();
}, 15 * 60 * 1000);
failedLoginCleanup.unref();

function assertAccountNotLocked(identifierKey: string): void {
  const state = failedLoginAttempts.get(identifierKey);
  if (!state) return;
  const now = Date.now();
  if (state.lockedUntilMs > now) {
    throw new TooManyRequestsError(
      "Demasiados intentos fallidos sobre esta cuenta. Esperá unos minutos antes de reintentar."
    );
  }
}

function recordFailedLoginAttempt(identifierKey: string): void {
  const now = Date.now();
  const prev = failedLoginAttempts.get(identifierKey);
  if (!prev || now - prev.windowStartMs > env.rateLimit.authWindowMs) {
    failedLoginAttempts.set(identifierKey, {
      count: 1,
      windowStartMs: now,
      lockedUntilMs: 0,
    });
    return;
  }

  const nextCount = prev.count + 1;
  failedLoginAttempts.set(identifierKey, {
    count: nextCount,
    windowStartMs: prev.windowStartMs,
    lockedUntilMs:
      nextCount >= env.rateLimit.authMax ? now + env.rateLimit.authWindowMs : 0,
  });
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export interface AuthUserDto {
  id: number;
  name: string;
  username: string;
  email: string;
  role: UserRole;
}

export interface LoginResult {
  token: string;
  expiresIn: string;
  user: AuthUserDto;
}

export function mapAuthUserDto(user: {
  id: number;
  nombre: string;
  username: string;
  email: string;
  rol: UserRole;
}): AuthUserDto {
  return {
    id: user.id,
    name: user.nombre,
    username: user.username,
    email: user.email,
    role: user.rol,
  };
}

function esHashBcryptValido(hash: string): boolean {
  return /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
}

export async function loginUsuario(input: LoginBody): Promise<LoginResult> {
  const identifierKey = input.identifier.trim().toLowerCase();
  assertAccountNotLocked(identifierKey);

  const usuario = await buscarUsuarioPorCredencial(input.identifier);
  const hashAComparar =
    usuario && esHashBcryptValido(usuario.password_hash)
      ? usuario.password_hash
      : DUMMY_BCRYPT_HASH;

  const passwordCoincide = await bcrypt.compare(input.password, hashAComparar);

  if (
    !usuario ||
    usuario.activo !== 1 ||
    !esHashBcryptValido(usuario.password_hash) ||
    !passwordCoincide
  ) {
    recordFailedLoginAttempt(identifierKey);
    throw new UnauthorizedError("Credenciales inválidas.");
  }

  failedLoginAttempts.delete(identifierKey);

  const signOptions: SignOptions = {
    algorithm: "HS256",
    expiresIn: env.jwt.expiresIn as SignOptions["expiresIn"],
    subject: String(usuario.id),
    jwtid: crypto.randomUUID(),
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
  };

  const token = jwt.sign(
    {
      username: usuario.username,
      rol: usuario.rol,
    },
    env.jwt.secret,
    signOptions
  );

  return {
    token,
    expiresIn: env.jwt.expiresIn,
    user: mapAuthUserDto(usuario),
  };
}

export async function cambiarPasswordPropia(
  authUser: AuthUser,
  input: ChangePasswordBody
): Promise<void> {
  if (input.currentPassword === input.newPassword) {
    throw new BadRequestError(
      "La nueva contraseña debe ser distinta a la actual."
    );
  }

  const usuario = await buscarUsuarioPorIdConHash(authUser.id);
  if (!usuario || usuario.activo !== 1) {
    throw new UnauthorizedError();
  }

  const coincide =
    esHashBcryptValido(usuario.password_hash) &&
    (await bcrypt.compare(input.currentPassword, usuario.password_hash));

  if (!coincide) {
    throw new UnauthorizedError("La contraseña actual es incorrecta.");
  }

  const nuevoHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  await actualizarPasswordHash(authUser.id, nuevoHash);
  revokeUserTokens(authUser.id);
}

export interface GeneratedResetTokenDto {
  userId: number;
  username: string;
  resetToken: string;
  expiresInMinutes: number;
  expiresAt: string;
}

export async function generarTokenResetPasswordUsuario(
  targetUserId: number,
  actor: AuthUser
): Promise<GeneratedResetTokenDto> {
  const target = await buscarUsuarioPorIdConHash(targetUserId);
  if (!target) {
    throw new NotFoundError("Usuario no encontrado.");
  }
  if (target.activo !== 1) {
    throw new BadRequestError(
      "No se puede generar un código de recuperación para un usuario inactivo."
    );
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = await guardarTokenResetPasswordRepo({
    usuarioId: target.id,
    tokenHash,
    creadoPor: actor.id,
    ttlMinutes: RESET_TOKEN_TTL_MINUTES,
  });

  revokeUserTokens(target.id);

  return {
    userId: target.id,
    username: target.username,
    resetToken: rawToken,
    expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function resetearPasswordConToken(
  input: ResetPasswordWithTokenBody
): Promise<{ userId: number; username: string }> {
  await asegurarTablaPasswordReset();

  const tokenHash = sha256Hex(input.token);
  const nuevoHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);

  const consumed = await withTransaction((conn) =>
    consumirTokenResetPasswordTx(conn, tokenHash, nuevoHash)
  );

  if (!consumed) {
    throw new BadRequestError(
      "El código de recuperación es inválido, expiró o ya fue utilizado.",
      "INVALID_RESET_TOKEN"
    );
  }

  revokeUserTokens(consumed.userId);
  failedLoginAttempts.delete(consumed.username.toLowerCase());
  return consumed;
}
