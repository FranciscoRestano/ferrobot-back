import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

export type TipoMovimientoStock = "INGRESO" | "EGRESO" | "AJUSTE";

export interface MovimientoStockRow extends RowDataPacket {
  id: number;
  variante_id: number;
  sku: string;
  producto_nombre: string;
  atributo: string;
  usuario_id: number;
  usuario_nombre: string;
  tipo: TipoMovimientoStock;
  cantidad: number;
  stock_anterior: number;
  stock_posterior: number;
  motivo: string;
  venta_id: number | null;
  fecha: Date | string;
}

export interface VarianteStockLockRow extends RowDataPacket {
  id: number;
  sku: string;
  stock_actual: number;
  stock_minimo: number;
  activo: number;
}

export async function listarMovimientosRepo(filtros: {
  varianteId?: number;
  tipo?: TipoMovimientoStock;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}): Promise<{ rows: MovimientoStockRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filtros.varianteId !== undefined) {
    where.push("ms.variante_id = ?");
    params.push(filtros.varianteId);
  }
  if (filtros.tipo) {
    where.push("ms.tipo = ?");
    params.push(filtros.tipo);
  }
  if (filtros.from) {
    where.push("ms.fecha >= ?");
    params.push(`${filtros.from} 00:00:00`);
  }
  if (filtros.to) {
    where.push("ms.fecha <= ?");
    params.push(`${filtros.to} 23:59:59`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM movimientos_stock ms ${whereClause}`,
    params
  );

  const [rows] = await pool.query<MovimientoStockRow[]>(
    `SELECT
       ms.id,
       ms.variante_id,
       va.sku,
       p.nombre AS producto_nombre,
       va.atributo,
       ms.usuario_id,
       u.nombre AS usuario_nombre,
       ms.tipo,
       ms.cantidad,
       ms.stock_anterior,
       ms.stock_posterior,
       ms.motivo,
       ms.venta_id,
       ms.fecha
     FROM movimientos_stock ms
     INNER JOIN variantes va ON va.id = ms.variante_id
     INNER JOIN productos p ON p.id = va.producto_id
     INNER JOIN usuarios u ON u.id = ms.usuario_id
     ${whereClause}
     ORDER BY ms.fecha DESC, ms.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filtros.limit, filtros.offset]
  );

  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function obtenerMovimientoPorIdRepo(
  id: number
): Promise<MovimientoStockRow | null> {
  const [rows] = await pool.query<MovimientoStockRow[]>(
    `SELECT
       ms.id,
       ms.variante_id,
       va.sku,
       p.nombre AS producto_nombre,
       va.atributo,
       ms.usuario_id,
       u.nombre AS usuario_nombre,
       ms.tipo,
       ms.cantidad,
       ms.stock_anterior,
       ms.stock_posterior,
       ms.motivo,
       ms.venta_id,
       ms.fecha
     FROM movimientos_stock ms
     INNER JOIN variantes va ON va.id = ms.variante_id
     INNER JOIN productos p ON p.id = va.producto_id
     INNER JOIN usuarios u ON u.id = ms.usuario_id
     WHERE ms.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function bloquearVarianteParaStockTx(
  conn: PoolConnection,
  varianteId: number
): Promise<VarianteStockLockRow | null> {
  const [rows] = await conn.query<VarianteStockLockRow[]>(
    `SELECT id, sku, stock_actual, stock_minimo, activo
     FROM variantes
     WHERE id = ?
     LIMIT 1
     FOR UPDATE`,
    [varianteId]
  );
  return rows[0] ?? null;
}

export async function actualizarStockYRegistrarMovimientoTx(
  conn: PoolConnection,
  input: {
    varianteId: number;
    usuarioId: number;
    tipo: TipoMovimientoStock;
    cantidad: number;
    stockAnterior: number;
    stockPosterior: number;
    motivo: string;
  }
): Promise<number> {
  await conn.query(
    `UPDATE variantes SET stock_actual = ? WHERE id = ?`,
    [input.stockPosterior, input.varianteId]
  );

  const [result] = await conn.query<ResultSetHeader>(
    `INSERT INTO movimientos_stock
       (variante_id, usuario_id, tipo, cantidad, stock_anterior, stock_posterior, motivo, venta_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      input.varianteId,
      input.usuarioId,
      input.tipo,
      input.cantidad,
      input.stockAnterior,
      input.stockPosterior,
      input.motivo,
    ]
  );

  return result.insertId;
}
