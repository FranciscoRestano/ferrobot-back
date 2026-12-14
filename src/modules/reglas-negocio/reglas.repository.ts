import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

export type TipoReglaNegocio = "SINONIMO" | "JERGA" | "REGLA";

export interface ReglaNegocioRow extends RowDataPacket {
  id: number;
  tipo: TipoReglaNegocio;
  termino: string;
  correccion: string;
  activa: number;
  creado_en: Date | string;
}

export async function listarReglasRepo(filtros: {
  tipo?: TipoReglaNegocio;
  includeInactive: boolean;
}): Promise<ReglaNegocioRow[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (!filtros.includeInactive) {
    where.push("activa = 1");
  }
  if (filtros.tipo) {
    where.push("tipo = ?");
    params.push(filtros.tipo);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [rows] = await pool.query<ReglaNegocioRow[]>(
    `SELECT id, tipo, termino, correccion, activa, creado_en
     FROM reglas_de_negocio
     ${whereClause}
     ORDER BY tipo ASC, id ASC`,
    params
  );

  return rows;
}

export async function obtenerReglaPorIdRepo(
  id: number
): Promise<ReglaNegocioRow | null> {
  const [rows] = await pool.query<ReglaNegocioRow[]>(
    `SELECT id, tipo, termino, correccion, activa, creado_en
     FROM reglas_de_negocio
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function crearReglaRepo(input: {
  tipo: TipoReglaNegocio;
  termino: string;
  correccion: string;
}): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO reglas_de_negocio (tipo, termino, correccion, activa)
     VALUES (?, ?, ?, 1)`,
    [input.tipo, input.termino, input.correccion]
  );
  return result.insertId;
}

export async function actualizarReglaRepo(
  id: number,
  campos: {
    tipo?: TipoReglaNegocio;
    termino?: string;
    correccion?: string;
    activa?: boolean;
  }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.tipo !== undefined) {
    sets.push("tipo = ?");
    params.push(campos.tipo);
  }
  if (campos.termino !== undefined) {
    sets.push("termino = ?");
    params.push(campos.termino);
  }
  if (campos.correccion !== undefined) {
    sets.push("correccion = ?");
    params.push(campos.correccion);
  }
  if (campos.activa !== undefined) {
    sets.push("activa = ?");
    params.push(campos.activa ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE reglas_de_negocio SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}
