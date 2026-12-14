import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";
import type { PaymentMethodDb } from "../ventas/ventas.types";

export interface DashboardKpiRow extends RowDataPacket {
  ventas_hoy: number;
  recaudacion_hoy: string | number;
  ventas_mes: number;
  recaudacion_mes: string | number;
  alertas_pendientes: number;
  variantes_sin_stock: number;
  variantes_bajo_minimo: number;
  valor_inventario_costo: string | number;
  valor_inventario_venta: string | number;
}

export interface ReporteVentaRow extends RowDataPacket {
  id: number;
  numero_remito: string;
  fecha: Date | string;
  forma_pago: PaymentMethodDb;
  vendedor: string;
  total: string | number;
  cantidad_items: number;
}

export interface ReporteReposicionRow extends RowDataPacket {
  variante_id: number;
  sku: string;
  producto: string;
  marca: string;
  atributo: string;
  proveedor_id: number;
  proveedor: string;
  proveedor_telefono: string | null;
  proveedor_email: string | null;
  stock_actual: number;
  stock_minimo: number;
  sugerido_reponer: number;
  costo_unitario: string | number;
  costo_estimado_reposicion: string | number;
}

export interface ReporteInventarioRow extends RowDataPacket {
  variante_id: number;
  sku: string;
  categoria: string;
  producto: string;
  marca: string;
  atributo: string;
  stock_actual: number;
  costo: string | number;
  precio_venta: string | number;
  valor_costo: string | number;
  valor_venta: string | number;
  margen_estimado: string | number;
}

export async function obtenerDashboardKpisRepo(): Promise<DashboardKpiRow> {
  const [rows] = await pool.query<DashboardKpiRow[]>(
    `SELECT
       (SELECT COUNT(*) FROM ventas WHERE estado = 'CONFIRMADA' AND DATE(fecha) = CURDATE()) AS ventas_hoy,
       (SELECT COALESCE(SUM(total), 0) FROM ventas WHERE estado = 'CONFIRMADA' AND DATE(fecha) = CURDATE()) AS recaudacion_hoy,
       (SELECT COUNT(*) FROM ventas WHERE estado = 'CONFIRMADA' AND YEAR(fecha) = YEAR(CURDATE()) AND MONTH(fecha) = MONTH(CURDATE())) AS ventas_mes,
       (SELECT COALESCE(SUM(total), 0) FROM ventas WHERE estado = 'CONFIRMADA' AND YEAR(fecha) = YEAR(CURDATE()) AND MONTH(fecha) = MONTH(CURDATE())) AS recaudacion_mes,
       (SELECT COUNT(*) FROM alertas_stock WHERE estado = 'PENDIENTE') AS alertas_pendientes,
       (SELECT COUNT(*) FROM variantes v INNER JOIN productos p ON p.id = v.producto_id WHERE v.activo = 1 AND p.activo = 1 AND v.stock_actual <= 0) AS variantes_sin_stock,
       (SELECT COUNT(*) FROM variantes v INNER JOIN productos p ON p.id = v.producto_id WHERE v.activo = 1 AND p.activo = 1 AND v.stock_actual > 0 AND v.stock_actual <= v.stock_minimo) AS variantes_bajo_minimo,
       (SELECT COALESCE(SUM(v.stock_actual * v.costo), 0) FROM variantes v INNER JOIN productos p ON p.id = v.producto_id WHERE v.activo = 1 AND p.activo = 1) AS valor_inventario_costo,
       (SELECT COALESCE(SUM(v.stock_actual * v.precio_venta), 0) FROM variantes v INNER JOIN productos p ON p.id = v.producto_id WHERE v.activo = 1 AND p.activo = 1) AS valor_inventario_venta`
  );
  return rows[0]!;
}

export async function obtenerReporteVentasRepo(filtros: {
  from?: string;
  to?: string;
  formaPago?: PaymentMethodDb;
}): Promise<ReporteVentaRow[]> {
  const where: string[] = ["v.estado = 'CONFIRMADA'"];
  const params: unknown[] = [];

  if (filtros.from) {
    where.push("v.fecha >= ?");
    params.push(`${filtros.from} 00:00:00`);
  }
  if (filtros.to) {
    where.push("v.fecha <= ?");
    params.push(`${filtros.to} 23:59:59`);
  }
  if (filtros.formaPago) {
    where.push("v.forma_pago = ?");
    params.push(filtros.formaPago);
  }

  const [rows] = await pool.query<ReporteVentaRow[]>(
    `SELECT
       v.id,
       v.numero_remito,
       v.fecha,
       v.forma_pago,
       u.nombre AS vendedor,
       v.total,
       COALESCE(SUM(dv.cantidad), 0) AS cantidad_items
     FROM ventas v
     INNER JOIN usuarios u ON u.id = v.usuario_id
     LEFT JOIN detalle_venta dv ON dv.venta_id = v.id
     WHERE ${where.join(" AND ")}
     GROUP BY v.id, v.numero_remito, v.fecha, v.forma_pago, u.nombre, v.total
     ORDER BY v.fecha DESC, v.id DESC`,
    params
  );

  return rows;
}

export async function obtenerReporteReposicionRepo(filtros: {
  proveedorId?: number;
}): Promise<ReporteReposicionRow[]> {
  const where: string[] = [
    "v.activo = 1",
    "p.activo = 1",
    "c.activo = 1",
    "m.activo = 1",
    "v.stock_actual <= v.stock_minimo",
  ];
  const params: unknown[] = [];

  if (filtros.proveedorId !== undefined) {
    where.push("p.proveedor_id = ?");
    params.push(filtros.proveedorId);
  }

  const [rows] = await pool.query<ReporteReposicionRow[]>(
    `SELECT
       v.id AS variante_id,
       v.sku,
       p.nombre AS producto,
       m.nombre AS marca,
       v.atributo,
       pr.id AS proveedor_id,
       pr.razon_social AS proveedor,
       pr.telefono AS proveedor_telefono,
       pr.email AS proveedor_email,
       v.stock_actual,
       v.stock_minimo,
       GREATEST((v.stock_minimo * 2) - v.stock_actual, 1) AS sugerido_reponer,
       v.costo AS costo_unitario,
       (GREATEST((v.stock_minimo * 2) - v.stock_actual, 1) * v.costo) AS costo_estimado_reposicion
     FROM variantes v
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN categorias c ON c.id = p.categoria_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN proveedores pr ON pr.id = p.proveedor_id
     WHERE ${where.join(" AND ")}
     ORDER BY pr.razon_social ASC, v.stock_actual ASC, p.nombre ASC`,
    params
  );

  return rows;
}

export async function obtenerReporteInventarioValoradoRepo(filtros: {
  categoriaId?: number;
}): Promise<ReporteInventarioRow[]> {
  const where: string[] = [
    "v.activo = 1",
    "p.activo = 1",
    "c.activo = 1",
    "m.activo = 1",
  ];
  const params: unknown[] = [];

  if (filtros.categoriaId !== undefined) {
    where.push("p.categoria_id = ?");
    params.push(filtros.categoriaId);
  }

  const [rows] = await pool.query<ReporteInventarioRow[]>(
    `SELECT
       v.id AS variante_id,
       v.sku,
       c.nombre AS categoria,
       p.nombre AS producto,
       m.nombre AS marca,
       v.atributo,
       v.stock_actual,
       v.costo,
       v.precio_venta,
       (v.stock_actual * v.costo) AS valor_costo,
       (v.stock_actual * v.precio_venta) AS valor_venta,
       (v.stock_actual * (v.precio_venta - v.costo)) AS margen_estimado
     FROM variantes v
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN categorias c ON c.id = p.categoria_id
     INNER JOIN marcas m ON m.id = p.marca_id
     WHERE ${where.join(" AND ")}
     ORDER BY c.nombre ASC, p.nombre ASC, v.orden ASC`,
    params
  );

  return rows;
}
