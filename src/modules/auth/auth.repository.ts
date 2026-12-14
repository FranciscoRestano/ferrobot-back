import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";
import type { UserRole } from "../../middlewares/auth";

export interface UsuarioConHashRow extends RowDataPacket {
  id: number;
  nombre: string;
  username: string;
  email: string;
  password_hash: string;
  rol: UserRole;
  activo: number;
}

export async function buscarUsuarioPorCredencial(
  identifier: string
): Promise<UsuarioConHashRow | null> {
  const [rows] = await pool.query<UsuarioConHashRow[]>(
    `SELECT id, nombre, username, email, password_hash, rol, activo
     FROM usuarios
     WHERE username = ? OR email = ?
     LIMIT 1`,
    [identifier, identifier]
  );
  return rows[0] ?? null;
}

export async function buscarUsuarioPorIdConHash(
  userId: number
): Promise<UsuarioConHashRow | null> {
  const [rows] = await pool.query<UsuarioConHashRow[]>(
    `SELECT id, nombre, username, email, password_hash, rol, activo
     FROM usuarios
     WHERE id = ?
     LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

export async function actualizarPasswordHash(
  userId: number,
  passwordHash: string
): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE usuarios
     SET password_hash = ?
     WHERE id = ?`,
    [passwordHash, userId]
  );
  return result.affectedRows > 0;
}
