import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

export interface ProveedorRow extends RowDataPacket {
  id: number;
  razon_social: string;
  cuit: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  activo: number;
  creado_en: Date | string;
  actualizado_en: Date | string;
}

export async function listarProveedoresRepo(filtros: {
  includeInactive: boolean;
  q?: string;
}): Promise<ProveedorRow[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (!filtros.includeInactive) {
    where.push("activo = 1");
  }
  if (filtros.q) {
    const like = `%${filtros.q}%`;
    where.push("(razon_social LIKE ? OR cuit LIKE ? OR email LIKE ?)");
    params.push(like, like, like);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [rows] = await pool.query<ProveedorRow[]>(
    `SELECT id, razon_social, cuit, telefono, email, direccion, activo, creado_en, actualizado_en
     FROM proveedores
     ${whereClause}
     ORDER BY razon_social ASC`,
    params
  );

  return rows;
}

export async function obtenerProveedorPorIdRepo(
  id: number
): Promise<ProveedorRow | null> {
  const [rows] = await pool.query<ProveedorRow[]>(
    `SELECT id, razon_social, cuit, telefono, email, direccion, activo, creado_en, actualizado_en
     FROM proveedores
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function crearProveedorRepo(input: {
  razonSocial: string;
  cuit: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
}): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO proveedores (razon_social, cuit, telefono, email, direccion, activo)
     VALUES (?, ?, ?, ?, ?, 1)`,
    [input.razonSocial, input.cuit, input.telefono, input.email, input.direccion]
  );
  return result.insertId;
}

export async function actualizarProveedorRepo(
  id: number,
  campos: {
    razonSocial?: string;
    cuit?: string;
    telefono?: string | null;
    email?: string | null;
    direccion?: string | null;
    active?: boolean;
  }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.razonSocial !== undefined) {
    sets.push("razon_social = ?");
    params.push(campos.razonSocial);
  }
  if (campos.cuit !== undefined) {
    sets.push("cuit = ?");
    params.push(campos.cuit);
  }
  if (campos.telefono !== undefined) {
    sets.push("telefono = ?");
    params.push(campos.telefono);
  }
  if (campos.email !== undefined) {
    sets.push("email = ?");
    params.push(campos.email);
  }
  if (campos.direccion !== undefined) {
    sets.push("direccion = ?");
    params.push(campos.direccion);
  }
  if (campos.active !== undefined) {
    sets.push("activo = ?");
    params.push(campos.active ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE proveedores SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}
