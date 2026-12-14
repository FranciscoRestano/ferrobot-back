import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";
import type { UserRole } from "../../middlewares/auth";

export interface UsuarioRow extends RowDataPacket {
  id: number;
  nombre: string;
  username: string;
  email: string;
  rol: UserRole;
  activo: number;
  creado_en: Date | string;
  actualizado_en: Date | string;
}

export interface FiltrosUsuarios {
  rol?: UserRole;
  activo?: boolean;
}

export async function listarUsuariosRepo(
  filtros: FiltrosUsuarios
): Promise<UsuarioRow[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filtros.rol !== undefined) {
    where.push("rol = ?");
    params.push(filtros.rol);
  }
  if (filtros.activo !== undefined) {
    where.push("activo = ?");
    params.push(filtros.activo ? 1 : 0);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [rows] = await pool.query<UsuarioRow[]>(
    `SELECT id, nombre, username, email, rol, activo, creado_en, actualizado_en
     FROM usuarios
     ${whereClause}
     ORDER BY id ASC`,
    params
  );

  return rows;
}

export async function obtenerUsuarioPorIdRepo(
  id: number
): Promise<UsuarioRow | null> {
  const [rows] = await pool.query<UsuarioRow[]>(
    `SELECT id, nombre, username, email, rol, activo, creado_en, actualizado_en
     FROM usuarios
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function crearUsuarioRepo(input: {
  nombre: string;
  username: string;
  email: string;
  passwordHash: string;
  rol: UserRole;
}): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO usuarios (nombre, username, email, password_hash, rol, activo)
     VALUES (?, ?, ?, ?, ?, 1)`,
    [input.nombre, input.username, input.email, input.passwordHash, input.rol]
  );
  return result.insertId;
}

export async function actualizarUsuarioRepo(
  id: number,
  campos: {
    nombre?: string;
    email?: string;
    rol?: UserRole;
    activo?: boolean;
  }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.nombre !== undefined) {
    sets.push("nombre = ?");
    params.push(campos.nombre);
  }
  if (campos.email !== undefined) {
    sets.push("email = ?");
    params.push(campos.email);
  }
  if (campos.rol !== undefined) {
    sets.push("rol = ?");
    params.push(campos.rol);
  }
  if (campos.activo !== undefined) {
    sets.push("activo = ?");
    params.push(campos.activo ? 1 : 0);
  }

  if (sets.length === 0) return false;

  params.push(id);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE usuarios
     SET ${sets.join(", ")}
     WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}

export async function resetPasswordRepo(
  id: number,
  passwordHash: string
): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE usuarios
     SET password_hash = ?
     WHERE id = ?`,
    [passwordHash, id]
  );
  return result.affectedRows > 0;
}
