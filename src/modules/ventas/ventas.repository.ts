import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";
import type { PaymentMethodDb, VentaEstado } from "./ventas.types";

export interface VarianteBloqueadaRow extends RowDataPacket {
  variante_id: number;
  producto_id: number;
  sku: string;
  codigo_base: string;
  producto_nombre: string;
  marca_nombre: string;
  atributo: string;
  precio_venta: string | number;
  stock_actual: number;
  stock_minimo: number;
  variante_activa: number;
  producto_activo: number;
  marca_activo: number;
  categoria_activo: number;
}

export interface VentaCabeceraRow extends RowDataPacket {
  id: number;
  numero_remito: string;
  fecha: Date | string;
  usuario_id: number;
  vendedor_nombre: string;
  forma_pago: PaymentMethodDb;
  total: string | number;
  estado: VentaEstado;
  observaciones: string | null;
}

export interface DetalleVentaRow extends RowDataPacket {
  id: number;
  venta_id: number;
  variante_id: number;
  producto_id: number;
  sku: string;
  codigo_base: string;
  producto_nombre: string;
  marca_nombre: string;
  atributo: string;
  cantidad: number;
  precio_unitario: string | number;
  subtotal: string | number;
}

export interface ArqueoFormaPagoRow extends RowDataPacket {
  forma_pago: PaymentMethodDb;
  estado: VentaEstado;
  cantidad: number;
  total: string | number;
}

export interface ArqueoVendedorRow extends RowDataPacket {
  usuario_id: number;
  vendedor_nombre: string;
  cantidad: number;
  total: string | number;
}

export async function obtenerVariantesParaCotizacionRepo(
  variantIds: number[]
): Promise<VarianteBloqueadaRow[]> {
  if (variantIds.length === 0) return [];
  const sortedIds = [...variantIds].sort((a, b) => a - b);
  const placeholders = sortedIds.map(() => "?").join(",");

  const [rows] = await pool.query<VarianteBloqueadaRow[]>(
    `SELECT
       v.id AS variante_id,
       p.id AS producto_id,
       v.sku,
       p.codigo_base,
       p.nombre AS producto_nombre,
       m.nombre AS marca_nombre,
       v.atributo,
       v.precio_venta,
       v.stock_actual,
       v.stock_minimo,
       v.activo AS variante_activa,
       p.activo AS producto_activo,
       m.activo AS marca_activo,
       c.activo AS categoria_activo
     FROM variantes v
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN categorias c ON c.id = p.categoria_id
     WHERE v.id IN (${placeholders})
     ORDER BY v.id ASC`,
    sortedIds
  );

  return rows;
}

export async function obtenerArqueoCajaRepo(filtros: {
  from: string;
  to: string;
  usuarioId?: number;
}): Promise<{
  porFormaPago: ArqueoFormaPagoRow[];
  porVendedor: ArqueoVendedorRow[];
}> {
  const where: string[] = ["v.fecha >= ?", "v.fecha <= ?"];
  const params: unknown[] = [`${filtros.from} 00:00:00`, `${filtros.to} 23:59:59`];

  if (filtros.usuarioId !== undefined) {
    where.push("v.usuario_id = ?");
    params.push(filtros.usuarioId);
  }

  const whereClause = `WHERE ${where.join(" AND ")}`;

  const [porFormaPago] = await pool.query<ArqueoFormaPagoRow[]>(
    `SELECT
       v.forma_pago,
       v.estado,
       COUNT(*) AS cantidad,
       COALESCE(SUM(v.total), 0) AS total
     FROM ventas v
     ${whereClause}
     GROUP BY v.forma_pago, v.estado`,
    params
  );

  const [porVendedor] = await pool.query<ArqueoVendedorRow[]>(
    `SELECT
       v.usuario_id,
       u.nombre AS vendedor_nombre,
       COUNT(*) AS cantidad,
       COALESCE(SUM(v.total), 0) AS total
     FROM ventas v
     INNER JOIN usuarios u ON u.id = v.usuario_id
     ${whereClause} AND v.estado = 'CONFIRMADA'
     GROUP BY v.usuario_id, u.nombre
     ORDER BY total DESC, u.nombre ASC`,
    params
  );

  return { porFormaPago, porVendedor };
}

export async function bloquearVariantesParaVentaTx(
  conn: PoolConnection,
  variantIds: number[]
): Promise<VarianteBloqueadaRow[]> {
  if (variantIds.length === 0) return [];
  const sortedIds = [...variantIds].sort((a, b) => a - b);
  const placeholders = sortedIds.map(() => "?").join(",");

  const [rows] = await conn.query<VarianteBloqueadaRow[]>(
    `SELECT
       v.id AS variante_id,
       p.id AS producto_id,
       v.sku,
       p.codigo_base,
       p.nombre AS producto_nombre,
       m.nombre AS marca_nombre,
       v.atributo,
       v.precio_venta,
       v.stock_actual,
       v.stock_minimo,
       v.activo AS variante_activa,
       p.activo AS producto_activo,
       m.activo AS marca_activo,
       c.activo AS categoria_activo
     FROM variantes v
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN categorias c ON c.id = p.categoria_id
     WHERE v.id IN (${placeholders})
     ORDER BY v.id ASC
     FOR UPDATE`,
    sortedIds
  );

  return rows;
}

export async function insertarVentaTx(
  conn: PoolConnection,
  input: {
    tempRemito: string;
    usuarioId: number;
    formaPago: PaymentMethodDb;
    total: number;
    observaciones: string | null;
  }
): Promise<number> {
  const [result] = await conn.query<ResultSetHeader>(
    `INSERT INTO ventas (numero_remito, usuario_id, forma_pago, total, estado, observaciones)
     VALUES (?, ?, ?, ?, 'CONFIRMADA', ?)`,
    [
      input.tempRemito,
      input.usuarioId,
      input.formaPago,
      input.total,
      input.observaciones,
    ]
  );
  return result.insertId;
}

export async function actualizarRemitoVentaTx(
  conn: PoolConnection,
  ventaId: number,
  numeroRemito: string
): Promise<void> {
  await conn.query(
    `UPDATE ventas SET numero_remito = ? WHERE id = ?`,
    [numeroRemito, ventaId]
  );
}

export async function insertarDetalleVentaTx(
  conn: PoolConnection,
  input: {
    ventaId: number;
    varianteId: number;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO detalle_venta (venta_id, variante_id, cantidad, precio_unitario, subtotal)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.ventaId,
      input.varianteId,
      input.cantidad,
      input.precioUnitario,
      input.subtotal,
    ]
  );
}

export async function actualizarStockVarianteTx(
  conn: PoolConnection,
  varianteId: number,
  nuevoStock: number
): Promise<void> {
  await conn.query(
    `UPDATE variantes SET stock_actual = ? WHERE id = ?`,
    [nuevoStock, varianteId]
  );
}

export async function insertarMovimientoVentaTx(
  conn: PoolConnection,
  input: {
    varianteId: number;
    usuarioId: number;
    tipo: "INGRESO" | "EGRESO";
    cantidad: number;
    stockAnterior: number;
    stockPosterior: number;
    motivo: string;
    ventaId: number;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO movimientos_stock
       (variante_id, usuario_id, tipo, cantidad, stock_anterior, stock_posterior, motivo, venta_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.varianteId,
      input.usuarioId,
      input.tipo,
      input.cantidad,
      input.stockAnterior,
      input.stockPosterior,
      input.motivo,
      input.ventaId,
    ]
  );
}

export async function listarVentasRepo(filtros: {
  from?: string;
  to?: string;
  estado?: VentaEstado;
  formaPago?: PaymentMethodDb;
  usuarioId?: number;
  limit: number;
  offset: number;
}): Promise<{ rows: VentaCabeceraRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filtros.from) {
    where.push("v.fecha >= ?");
    params.push(`${filtros.from} 00:00:00`);
  }
  if (filtros.to) {
    where.push("v.fecha <= ?");
    params.push(`${filtros.to} 23:59:59`);
  }
  if (filtros.estado) {
    where.push("v.estado = ?");
    params.push(filtros.estado);
  }
  if (filtros.formaPago) {
    where.push("v.forma_pago = ?");
    params.push(filtros.formaPago);
  }
  if (filtros.usuarioId !== undefined) {
    where.push("v.usuario_id = ?");
    params.push(filtros.usuarioId);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM ventas v ${whereClause}`,
    params
  );

  const [rows] = await pool.query<VentaCabeceraRow[]>(
    `SELECT
       v.id,
       v.numero_remito,
       v.fecha,
       v.usuario_id,
       u.nombre AS vendedor_nombre,
       v.forma_pago,
       v.total,
       v.estado,
       v.observaciones
     FROM ventas v
     INNER JOIN usuarios u ON u.id = v.usuario_id
     ${whereClause}
     ORDER BY v.fecha DESC, v.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filtros.limit, filtros.offset]
  );

  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function obtenerVentaCabeceraRepo(
  ventaId: number,
  conn?: PoolConnection,
  forUpdate = false
): Promise<VentaCabeceraRow | null> {
  const executor = conn ?? pool;
  const lockClause = forUpdate ? "FOR UPDATE" : "";
  const [rows] = await executor.query<VentaCabeceraRow[]>(
    `SELECT
       v.id,
       v.numero_remito,
       v.fecha,
       v.usuario_id,
       u.nombre AS vendedor_nombre,
       v.forma_pago,
       v.total,
       v.estado,
       v.observaciones
     FROM ventas v
     INNER JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.id = ?
     LIMIT 1
     ${lockClause}`,
    [ventaId]
  );
  return rows[0] ?? null;
}

export async function obtenerDetallesVentaRepo(
  ventaId: number,
  conn?: PoolConnection
): Promise<DetalleVentaRow[]> {
  const executor = conn ?? pool;
  const [rows] = await executor.query<DetalleVentaRow[]>(
    `SELECT
       dv.id,
       dv.venta_id,
       dv.variante_id,
       p.id AS producto_id,
       va.sku,
       p.codigo_base,
       p.nombre AS producto_nombre,
       m.nombre AS marca_nombre,
       va.atributo,
       dv.cantidad,
       dv.precio_unitario,
       dv.subtotal
     FROM detalle_venta dv
     INNER JOIN variantes va ON va.id = dv.variante_id
     INNER JOIN productos p ON p.id = va.producto_id
     INNER JOIN marcas m ON m.id = p.marca_id
     WHERE dv.venta_id = ?
     ORDER BY dv.id ASC`,
    [ventaId]
  );
  return rows;
}

export async function marcarVentaAnuladaTx(
  conn: PoolConnection,
  ventaId: number
): Promise<void> {
  await conn.query(
    `UPDATE ventas SET estado = 'ANULADA' WHERE id = ?`,
    [ventaId]
  );
}
