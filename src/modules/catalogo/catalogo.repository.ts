import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";
import type { VariantKind } from "./catalogo.types";

export interface CategoriaRow extends RowDataPacket {
  id: number;
  nombre: string;
  descripcion: string | null;
  activo: number;
}

export interface MarcaRow extends RowDataPacket {
  id: number;
  nombre: string;
  activo: number;
}

export interface ProductoRow extends RowDataPacket {
  id: number;
  codigo_base: string;
  nombre: string;
  categoria_id: number;
  categoria_nombre: string;
  marca_id: number;
  marca_nombre: string;
  proveedor_id: number;
  proveedor_razon_social: string;
  tipo_variante: VariantKind;
  descripcion: string | null;
  descripcion_ia: string | null;
  tags: string;
  imagen: string | null;
  activo: number;
}

export interface VarianteRow extends RowDataPacket {
  id: number;
  producto_id: number;
  sku: string;
  atributo: string;
  orden: string | number;
  precio_venta: string | number;
  costo?: string | number;
  stock_actual: number;
  stock_minimo: number;
  ubicacion: string;
  tags_extra: string;
  activo: number;
  producto_activo?: number;
  categoria_activo?: number;
  marca_activo?: number;
}

export async function listarCategoriasRepo(
  includeInactive: boolean
): Promise<CategoriaRow[]> {
  const whereClause = includeInactive ? "" : "WHERE activo = 1";
  const [rows] = await pool.query<CategoriaRow[]>(
    `SELECT id, nombre, descripcion, activo
     FROM categorias
     ${whereClause}
     ORDER BY nombre ASC`
  );
  return rows;
}

export async function obtenerCategoriaPorIdRepo(
  id: number
): Promise<CategoriaRow | null> {
  const [rows] = await pool.query<CategoriaRow[]>(
    `SELECT id, nombre, descripcion, activo FROM categorias WHERE id = ? LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function crearCategoriaRepo(input: {
  name: string;
  description: string | null;
}): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO categorias (nombre, descripcion, activo) VALUES (?, ?, 1)`,
    [input.name, input.description]
  );
  return result.insertId;
}

export async function actualizarCategoriaRepo(
  id: number,
  campos: { name?: string; description?: string | null; active?: boolean }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.name !== undefined) {
    sets.push("nombre = ?");
    params.push(campos.name);
  }
  if (campos.description !== undefined) {
    sets.push("descripcion = ?");
    params.push(campos.description);
  }
  if (campos.active !== undefined) {
    sets.push("activo = ?");
    params.push(campos.active ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE categorias SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}

export async function listarMarcasRepo(
  includeInactive: boolean
): Promise<MarcaRow[]> {
  const whereClause = includeInactive ? "" : "WHERE activo = 1";
  const [rows] = await pool.query<MarcaRow[]>(
    `SELECT id, nombre, activo
     FROM marcas
     ${whereClause}
     ORDER BY nombre ASC`
  );
  return rows;
}

export async function obtenerMarcaPorIdRepo(
  id: number
): Promise<MarcaRow | null> {
  const [rows] = await pool.query<MarcaRow[]>(
    `SELECT id, nombre, activo FROM marcas WHERE id = ? LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function crearMarcaRepo(name: string): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO marcas (nombre, activo) VALUES (?, 1)`,
    [name]
  );
  return result.insertId;
}

export async function actualizarMarcaRepo(
  id: number,
  campos: { name?: string; active?: boolean }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.name !== undefined) {
    sets.push("nombre = ?");
    params.push(campos.name);
  }
  if (campos.active !== undefined) {
    sets.push("activo = ?");
    params.push(campos.active ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE marcas SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}

export async function listarProductosRepo(filtros: {
  includeInactive: boolean;
  categoryId?: number;
  brandId?: number;
  q?: string;
}): Promise<ProductoRow[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (!filtros.includeInactive) {
    where.push("p.activo = 1 AND c.activo = 1 AND m.activo = 1");
  }
  if (filtros.categoryId !== undefined) {
    where.push("p.categoria_id = ?");
    params.push(filtros.categoryId);
  }
  if (filtros.brandId !== undefined) {
    where.push("p.marca_id = ?");
    params.push(filtros.brandId);
  }
  if (filtros.q) {
    const like = `%${filtros.q}%`;
    where.push(
      `(p.nombre LIKE ? OR p.codigo_base LIKE ? OR p.tags LIKE ? OR m.nombre LIKE ? OR c.nombre LIKE ? OR EXISTS (SELECT 1 FROM variantes vx WHERE vx.producto_id = p.id AND (vx.sku LIKE ? OR vx.atributo LIKE ?)))`
    );
    params.push(like, like, like, like, like, like, like);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [rows] = await pool.query<ProductoRow[]>(
    `SELECT
       p.id,
       p.codigo_base,
       p.nombre,
       p.categoria_id,
       c.nombre AS categoria_nombre,
       p.marca_id,
       m.nombre AS marca_nombre,
       p.proveedor_id,
       pr.razon_social AS proveedor_razon_social,
       p.tipo_variante,
       p.descripcion,
       p.descripcion_ia,
       p.tags,
       p.imagen,
       p.activo
     FROM productos p
     INNER JOIN categorias c ON c.id = p.categoria_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN proveedores pr ON pr.id = p.proveedor_id
     ${whereClause}
     ORDER BY p.nombre ASC, p.id ASC`,
    params
  );

  return rows;
}

export async function obtenerProductoPorIdRepo(
  id: number,
  conn?: PoolConnection
): Promise<ProductoRow | null> {
  const executor = conn ?? pool;
  const [rows] = await executor.query<ProductoRow[]>(
    `SELECT
       p.id,
       p.codigo_base,
       p.nombre,
       p.categoria_id,
       c.nombre AS categoria_nombre,
       p.marca_id,
       m.nombre AS marca_nombre,
       p.proveedor_id,
       pr.razon_social AS proveedor_razon_social,
       p.tipo_variante,
       p.descripcion,
       p.descripcion_ia,
       p.tags,
       p.imagen,
       p.activo
     FROM productos p
     INNER JOIN categorias c ON c.id = p.categoria_id
     INNER JOIN marcas m ON m.id = p.marca_id
     INNER JOIN proveedores pr ON pr.id = p.proveedor_id
     WHERE p.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function listarVariantesRepo(filtros: {
  includeInactive: boolean;
  includeCost: boolean;
  productoIds?: number[];
  productoId?: number;
}): Promise<VarianteRow[]> {
  if (filtros.productoIds && filtros.productoIds.length === 0) {
    return [];
  }

  const where: string[] = [];
  const params: unknown[] = [];

  if (!filtros.includeInactive) {
    where.push("v.activo = 1");
  }
  if (filtros.productoId !== undefined) {
    where.push("v.producto_id = ?");
    params.push(filtros.productoId);
  }
  if (filtros.productoIds && filtros.productoIds.length > 0) {
    const placeholders = filtros.productoIds.map(() => "?").join(",");
    where.push(`v.producto_id IN (${placeholders})`);
    params.push(...filtros.productoIds);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const costColumn = filtros.includeCost ? ", v.costo" : "";

  const [rows] = await pool.query<VarianteRow[]>(
    `SELECT
       v.id,
       v.producto_id,
       v.sku,
       v.atributo,
       v.orden,
       v.precio_venta${costColumn},
       v.stock_actual,
       v.stock_minimo,
       v.ubicacion,
       v.tags_extra,
       v.activo
     FROM variantes v
     ${whereClause}
     ORDER BY v.orden ASC, v.id ASC`,
    params
  );

  return rows;
}

export async function obtenerVariantePorIdRepo(
  id: number,
  includeCost: boolean,
  conn?: PoolConnection
): Promise<VarianteRow | null> {
  const executor = conn ?? pool;
  const costColumn = includeCost ? ", v.costo" : "";
  const [rows] = await executor.query<VarianteRow[]>(
    `SELECT
       v.id,
       v.producto_id,
       v.sku,
       v.atributo,
       v.orden,
       v.precio_venta${costColumn},
       v.stock_actual,
       v.stock_minimo,
       v.ubicacion,
       v.tags_extra,
       v.activo,
       p.activo AS producto_activo,
       c.activo AS categoria_activo,
       m.activo AS marca_activo
     FROM variantes v
     INNER JOIN productos p ON p.id = v.producto_id
     INNER JOIN categorias c ON c.id = p.categoria_id
     INNER JOIN marcas m ON m.id = p.marca_id
     WHERE v.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function insertarProductoTx(
  conn: PoolConnection,
  input: {
    code: string;
    name: string;
    categoryId: number;
    brandId: number;
    providerId: number;
    kind: VariantKind;
    description: string | null;
    aiDescription: string | null;
    tags: string;
    image: string | null;
  }
): Promise<number> {
  const [result] = await conn.query<ResultSetHeader>(
    `INSERT INTO productos
       (codigo_base, nombre, categoria_id, marca_id, proveedor_id, tipo_variante, descripcion, descripcion_ia, tags, imagen, activo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      input.code,
      input.name,
      input.categoryId,
      input.brandId,
      input.providerId,
      input.kind,
      input.description,
      input.aiDescription,
      input.tags,
      input.image,
    ]
  );
  return result.insertId;
}

export async function actualizarProductoRepo(
  id: number,
  campos: {
    code?: string;
    name?: string;
    categoryId?: number;
    brandId?: number;
    providerId?: number;
    kind?: VariantKind;
    description?: string | null;
    aiDescription?: string | null;
    tags?: string;
    image?: string | null;
    active?: boolean;
  }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.code !== undefined) {
    sets.push("codigo_base = ?");
    params.push(campos.code);
  }
  if (campos.name !== undefined) {
    sets.push("nombre = ?");
    params.push(campos.name);
  }
  if (campos.categoryId !== undefined) {
    sets.push("categoria_id = ?");
    params.push(campos.categoryId);
  }
  if (campos.brandId !== undefined) {
    sets.push("marca_id = ?");
    params.push(campos.brandId);
  }
  if (campos.providerId !== undefined) {
    sets.push("proveedor_id = ?");
    params.push(campos.providerId);
  }
  if (campos.kind !== undefined) {
    sets.push("tipo_variante = ?");
    params.push(campos.kind);
  }
  if (campos.description !== undefined) {
    sets.push("descripcion = ?");
    params.push(campos.description);
  }
  if (campos.aiDescription !== undefined) {
    sets.push("descripcion_ia = ?");
    params.push(campos.aiDescription);
  }
  if (campos.tags !== undefined) {
    sets.push("tags = ?");
    params.push(campos.tags);
  }
  if (campos.image !== undefined) {
    sets.push("imagen = ?");
    params.push(campos.image);
  }
  if (campos.active !== undefined) {
    sets.push("activo = ?");
    params.push(campos.active ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE productos SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}

export async function insertarVarianteTx(
  conn: PoolConnection,
  productoId: number,
  input: {
    sku: string;
    label: string;
    order: number;
    price: number;
    cost: number;
    stock: number;
    minStock: number;
    location: string;
    tagsExtra: string;
  }
): Promise<number> {
  const [result] = await conn.query<ResultSetHeader>(
    `INSERT INTO variantes
       (producto_id, sku, atributo, orden, precio_venta, costo, stock_actual, stock_minimo, ubicacion, tags_extra, activo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      productoId,
      input.sku,
      input.label,
      input.order,
      input.price,
      input.cost,
      input.stock,
      input.minStock,
      input.location,
      input.tagsExtra,
    ]
  );
  return result.insertId;
}

export async function actualizarVarianteTx(
  conn: PoolConnection,
  id: number,
  campos: {
    sku?: string;
    label?: string;
    order?: number;
    price?: number;
    cost?: number;
    minStock?: number;
    location?: string;
    tagsExtra?: string;
    active?: boolean;
  }
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (campos.sku !== undefined) {
    sets.push("sku = ?");
    params.push(campos.sku);
  }
  if (campos.label !== undefined) {
    sets.push("atributo = ?");
    params.push(campos.label);
  }
  if (campos.order !== undefined) {
    sets.push("orden = ?");
    params.push(campos.order);
  }
  if (campos.price !== undefined) {
    sets.push("precio_venta = ?");
    params.push(campos.price);
  }
  if (campos.cost !== undefined) {
    sets.push("costo = ?");
    params.push(campos.cost);
  }
  if (campos.minStock !== undefined) {
    sets.push("stock_minimo = ?");
    params.push(campos.minStock);
  }
  if (campos.location !== undefined) {
    sets.push("ubicacion = ?");
    params.push(campos.location);
  }
  if (campos.tagsExtra !== undefined) {
    sets.push("tags_extra = ?");
    params.push(campos.tagsExtra);
  }
  if (campos.active !== undefined) {
    sets.push("activo = ?");
    params.push(campos.active ? 1 : 0);
  }

  if (sets.length === 0) return false;
  params.push(id);

  const [result] = await conn.query<ResultSetHeader>(
    `UPDATE variantes SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
  return result.affectedRows > 0;
}

export async function registrarMovimientoInicialTx(
  conn: PoolConnection,
  params: {
    varianteId: number;
    usuarioId: number;
    cantidad: number;
    motivo: string;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO movimientos_stock
       (variante_id, usuario_id, tipo, cantidad, stock_anterior, stock_posterior, motivo, venta_id)
     VALUES (?, ?, 'INGRESO', ?, 0, ?, ?, NULL)`,
    [params.varianteId, params.usuarioId, params.cantidad, params.cantidad, params.motivo]
  );
}

export async function sincronizarAlertaStockTx(
  conn: PoolConnection,
  varianteId: number,
  stockActual: number,
  stockMinimo: number,
  usuarioId: number
): Promise<void> {
  if (stockActual <= stockMinimo) {
    const [existing] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM alertas_stock WHERE variante_id = ? AND estado = 'PENDIENTE' LIMIT 1`,
      [varianteId]
    );
    if (existing.length === 0) {
      await conn.query(
        `INSERT INTO alertas_stock (variante_id, stock_al_disparar, stock_minimo_ref, estado)
         VALUES (?, ?, ?, 'PENDIENTE')`,
        [varianteId, stockActual, stockMinimo]
      );
    }
    return;
  }

  await conn.query(
    `UPDATE alertas_stock
     SET estado = 'ATENDIDA', fecha_resolucion = NOW(), atendida_por = ?
     WHERE variante_id = ? AND estado = 'PENDIENTE'`,
    [usuarioId, varianteId]
  );
}
