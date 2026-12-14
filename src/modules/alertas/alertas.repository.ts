import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

export type AlertaEstado = "PENDIENTE" | "ATENDIDA";

export interface AlertaStockRow extends RowDataPacket {
  id: number;
  variante_id: number;
  sku: string;
  producto_id: number;
  producto_nombre: string;
  marca_nombre: string;
  atributo: string;
  proveedor_id: number;
  proveedor_razon_social: string;
  stock_actual: number;
  stock_minimo: number;
  stock_al_disparar: number;
  stock_minimo_ref: number;
  estado: AlertaEstado;
  fecha_creacion: Date | string;
  fecha_resolucion: Date | string | null;
  atendida_por: number | null;
  atendida_por_nombre: string | null;
}

export async function listarAlertasRepo(
  estado?: AlertaEstado
): Promise<AlertaStockRow[]> {
  const whereClause = estado ? "WHERE a.estado = ?" : "";
  const params = estado ? [estado] : [];

  const [rows] = await pool.query<AlertaStockRow[]>(
    `SELECT
       a.id,
       a.variante_id,
       v.sku,
       p.id AS producto_id,
       p.nombre AS producto_nombre,
       m.nombre AS marca_nombre,
       v.atributo,
       p.proveedor_id,
       pr.razon_social AS proveedor_razon_social,
       v.stock_actual,
       v.stock_minimo,
       a.stock_al_disparar,
       a.stock_minimo_ref,
       a.estado,
       a.fecha_creacion,
       a.fecha_resolucion,
       a.atendida_por,
       u.nombre AS atendida_por_nombre
     FROM alertas_stock a
     INNER JOIN variantes v ON v.id = a.variante_id
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN proveedores pr ON pr.id = p.proveedor_id
     LEFT JOIN usuarios u ON u.id = a.atendida_por
     ${whereClause}
     ORDER BY FIELD(a.estado, 'PENDIENTE', 'ATENDIDA'), a.fecha_creacion DESC, a.id DESC`,
    params
  );
  return rows;
}

export async function obtenerAlertaPorIdRepo(
  id: number
): Promise<AlertaStockRow | null> {
  const [rows] = await pool.query<AlertaStockRow[]>(
    `SELECT
       a.id,
       a.variante_id,
       v.sku,
       p.id AS producto_id,
       p.nombre AS producto_nombre,
       m.nombre AS marca_nombre,
       v.atributo,
       p.proveedor_id,
       pr.razon_social AS proveedor_razon_social,
       v.stock_actual,
       v.stock_minimo,
       a.stock_al_disparar,
       a.stock_minimo_ref,
       a.estado,
       a.fecha_creacion,
       a.fecha_resolucion,
       a.atendida_por,
       u.nombre AS atendida_por_nombre
     FROM alertas_stock a
     INNER JOIN variantes v ON v.id = a.variante_id
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN proveedores pr ON pr.id = p.proveedor_id
     LEFT JOIN usuarios u ON u.id = a.atendida_por
     WHERE a.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function marcarAlertaAtendidaRepo(
  id: number,
  usuarioId: number
): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE alertas_stock
     SET estado = 'ATENDIDA',
         fecha_resolucion = NOW(),
         atendida_por = ?
     WHERE id = ? AND estado = 'PENDIENTE'`,
    [usuarioId, id]
  );
  return result.affectedRows > 0;
}
