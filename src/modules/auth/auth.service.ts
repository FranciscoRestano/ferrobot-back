import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { revokeUserTokens, type AuthUser, type UserRole } from "../../middlewares/auth";
import { BadRequestError, UnauthorizedError } from "../../shared/errors";
import {
  actualizarPasswordHash,
  buscarUsuarioPorCredencial,
  buscarUsuarioPorIdConHash,
} from "./auth.repository";
import type { ChangePasswordBody, LoginBody } from "./auth.schemas";

const BCRYPT_ROUNDS = 10;
// Hash válido precalculado para igualar tiempos de cómputo cuando el usuario no existe.
const DUMMY_BCRYPT_HASH =
  "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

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
    throw new UnauthorizedError("Credenciales inválidas.");
  }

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
