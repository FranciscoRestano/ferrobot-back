import bcrypt from "bcryptjs";
import { revokeUserTokens, type AuthUser, type UserRole } from "../../middlewares/auth";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import {
  actualizarUsuarioRepo,
  crearUsuarioRepo,
  listarUsuariosRepo,
  obtenerUsuarioPorIdRepo,
  resetPasswordRepo,
  type UsuarioRow,
} from "./usuarios.repository";
import type {
  ActualizarUsuarioBody,
  CrearUsuarioBody,
  ListarUsuariosQuery,
} from "./usuarios.schemas";

const BCRYPT_ROUNDS = 10;

export interface UsuarioDto {
  id: number;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function mapUsuario(row: UsuarioRow): UsuarioDto {
  return {
    id: row.id,
    name: row.nombre,
    username: row.username,
    email: row.email,
    role: row.rol,
    active: row.activo === 1,
    createdAt: row.creado_en,
    updatedAt: row.actualizado_en,
  };
}

export async function listarUsuarios(
  query: ListarUsuariosQuery
): Promise<UsuarioDto[]> {
  const activo =
    query.activo === undefined
      ? undefined
      : query.activo === "1" || query.activo === "true";

  const rows = await listarUsuariosRepo({
    ...(query.rol ? { rol: query.rol } : {}),
    ...(activo !== undefined ? { activo } : {}),
  });
  return rows.map(mapUsuario);
}

export async function crearUsuario(
  input: CrearUsuarioBody
): Promise<UsuarioDto> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const newId = await crearUsuarioRepo({
    nombre: input.nombre,
    username: input.username,
    email: input.email,
    passwordHash,
    rol: input.rol,
  });

  const created = await obtenerUsuarioPorIdRepo(newId);
  if (!created) {
    throw new NotFoundError("No se pudo recuperar el usuario recién creado.");
  }
  return mapUsuario(created);
}

export async function actualizarUsuario(
  targetId: number,
  actor: AuthUser,
  input: ActualizarUsuarioBody
): Promise<UsuarioDto> {
  if (targetId === actor.id) {
    if (input.activo === false) {
      throw new BadRequestError("No podés desactivar tu propia cuenta.");
    }
    if (input.rol && input.rol !== "ADMIN") {
      throw new BadRequestError("No podés quitarte tu propio rol ADMIN.");
    }
  }

  const existente = await obtenerUsuarioPorIdRepo(targetId);
  if (!existente) {
    throw new NotFoundError("Usuario no encontrado.");
  }

  await actualizarUsuarioRepo(targetId, input);
  if (
    input.activo === false ||
    (input.rol !== undefined && input.rol !== existente.rol)
  ) {
    revokeUserTokens(targetId);
  }
  const actualizado = await obtenerUsuarioPorIdRepo(targetId);
  if (!actualizado) {
    throw new NotFoundError("Usuario no encontrado.");
  }
  return mapUsuario(actualizado);
}

export async function resetearPasswordUsuario(
  targetId: number,
  newPassword: string
): Promise<void> {
  const existente = await obtenerUsuarioPorIdRepo(targetId);
  if (!existente) {
    throw new NotFoundError("Usuario no encontrado.");
  }

  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await resetPasswordRepo(targetId, hash);
  revokeUserTokens(targetId);
}
