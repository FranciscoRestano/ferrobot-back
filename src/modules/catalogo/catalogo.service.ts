import { withTransaction } from "../../db/pool";
import { NotFoundError } from "../../shared/errors";
import {
  invalidarCacheAgente,
  sincronizarEmbeddingVariante,
} from "../ferreteria-agent";
import {
  actualizarCategoriaRepo,
  actualizarMarcaRepo,
  actualizarProductoRepo,
  actualizarVarianteTx,
  crearCategoriaRepo,
  crearMarcaRepo,
  insertarProductoTx,
  insertarVarianteTx,
  listarCategoriasRepo,
  listarMarcasRepo,
  listarProductosRepo,
  listarVariantesRepo,
  obtenerCategoriaPorIdRepo,
  obtenerMarcaPorIdRepo,
  obtenerProductoPorIdRepo,
  obtenerVariantePorIdRepo,
  registrarMovimientoInicialTx,
  sincronizarAlertaStockTx,
  type CategoriaRow,
  type MarcaRow,
  type ProductoRow,
  type VarianteRow,
} from "./catalogo.repository";
import type {
  ActualizarCategoriaBody,
  ActualizarMarcaBody,
  ActualizarProductoBody,
  ActualizarVarianteBody,
  CatalogoQuery,
  CrearCategoriaBody,
  CrearMarcaBody,
  CrearProductoBody,
  CrearVarianteBody,
} from "./catalogo.schemas";
import type {
  BrandDto,
  CatalogResponseDto,
  CategoryDto,
  ProductDto,
  StockState,
  VariantDto,
} from "./catalogo.types";

function parseBoolFlag(raw?: string): boolean {
  return raw === "1" || raw === "true";
}

export function calcularEstadoStock(
  stockActual: number,
  stockMinimo: number
): StockState {
  if (stockActual <= 0) return "out";
  if (stockActual <= stockMinimo) return "low";
  return "ok";
}

function mapCategoria(row: CategoriaRow): CategoryDto {
  return {
    id: row.id,
    name: row.nombre,
    description: row.descripcion,
    active: row.activo === 1,
  };
}

function mapMarca(row: MarcaRow): BrandDto {
  return {
    id: row.id,
    name: row.nombre,
    active: row.activo === 1,
  };
}

function mapVariante(row: VarianteRow, includeCost: boolean): VariantDto {
  const stockState = calcularEstadoStock(row.stock_actual, row.stock_minimo);
  const dto: VariantDto = {
    id: row.id,
    productId: row.producto_id,
    sku: row.sku,
    label: row.atributo,
    order: Number(row.orden),
    price: Number(row.precio_venta),
    stock: row.stock_actual,
    minStock: row.stock_minimo,
    stockState,
    location: row.ubicacion,
    tagsExtra: row.tags_extra,
    active: row.activo === 1,
  };

  if (includeCost && row.costo !== undefined) {
    dto.cost = Number(row.costo);
  }

  return dto;
}

function mapProducto(
  row: ProductoRow,
  variants: VariantDto[],
  includeProvider: boolean
): ProductDto {
  return {
    id: row.id,
    code: row.codigo_base,
    name: row.nombre,
    brand: row.marca_nombre,
    brandId: row.marca_id,
    categoryId: row.categoria_id,
    category: row.categoria_nombre,
    providerId: row.proveedor_id,
    ...(includeProvider ? { provider: row.proveedor_razon_social } : {}),
    kind: row.tipo_variante,
    description: row.descripcion ?? "",
    aiDescription: row.descripcion_ia,
    tags: row.tags,
    ...(row.imagen ? { image: row.imagen } : {}),
    active: row.activo === 1,
    variants,
  };
}

export async function obtenerCatalogoCompleto(
  query: CatalogoQuery,
  isAdmin: boolean
): Promise<CatalogResponseDto> {
  const includeInactive = isAdmin && parseBoolFlag(query.includeInactive);

  const [catRows, brandRows, prodRows] = await Promise.all([
    listarCategoriasRepo(includeInactive),
    listarMarcasRepo(includeInactive),
    listarProductosRepo({
      includeInactive,
      ...(query.categoryId !== undefined ? { categoryId: query.categoryId } : {}),
      ...(query.brandId !== undefined ? { brandId: query.brandId } : {}),
      ...(query.q ? { q: query.q } : {}),
    }),
  ]);

  const productIds = prodRows.map((p) => p.id);
  const variantRows = await listarVariantesRepo({
    includeInactive,
    includeCost: isAdmin,
    productoIds: productIds,
  });

  const variantsByProduct = new Map<number, VariantDto[]>();
  for (const row of variantRows) {
    const mapped = mapVariante(row, isAdmin);
    if (query.stockState && mapped.stockState !== query.stockState) {
      continue;
    }
    const list = variantsByProduct.get(row.producto_id) ?? [];
    list.push(mapped);
    variantsByProduct.set(row.producto_id, list);
  }

  const products: ProductDto[] = [];
  for (const prod of prodRows) {
    const vars = variantsByProduct.get(prod.id) ?? [];
    if (query.stockState && vars.length === 0) {
      continue;
    }
    products.push(mapProducto(prod, vars, isAdmin));
  }

  return {
    categories: catRows.map(mapCategoria),
    brands: brandRows.map(mapMarca),
    products,
  };
}

export async function listarCategorias(
  includeInactive: boolean,
  isAdmin: boolean
): Promise<CategoryDto[]> {
  const rows = await listarCategoriasRepo(isAdmin && includeInactive);
  return rows.map(mapCategoria);
}

export async function crearCategoria(
  input: CrearCategoriaBody
): Promise<CategoryDto> {
  const id = await crearCategoriaRepo({
    name: input.name,
    description: input.description ?? null,
  });
  const created = await obtenerCategoriaPorIdRepo(id);
  if (!created) throw new NotFoundError("Categoría no encontrada.");
  return mapCategoria(created);
}

export async function actualizarCategoria(
  id: number,
  input: ActualizarCategoriaBody
): Promise<CategoryDto> {
  const exists = await obtenerCategoriaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Categoría no encontrada.");

  await actualizarCategoriaRepo(id, input);
  invalidarCacheAgente();

  const updated = await obtenerCategoriaPorIdRepo(id);
  if (!updated) throw new NotFoundError("Categoría no encontrada.");
  return mapCategoria(updated);
}

export async function eliminarCategoria(id: number): Promise<void> {
  const exists = await obtenerCategoriaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Categoría no encontrada.");
  await actualizarCategoriaRepo(id, { active: false });
  invalidarCacheAgente();
}

export async function listarMarcas(
  includeInactive: boolean,
  isAdmin: boolean
): Promise<BrandDto[]> {
  const rows = await listarMarcasRepo(isAdmin && includeInactive);
  return rows.map(mapMarca);
}

export async function crearMarca(input: CrearMarcaBody): Promise<BrandDto> {
  const id = await crearMarcaRepo(input.name);
  const created = await obtenerMarcaPorIdRepo(id);
  if (!created) throw new NotFoundError("Marca no encontrada.");
  return mapMarca(created);
}

export async function actualizarMarca(
  id: number,
  input: ActualizarMarcaBody
): Promise<BrandDto> {
  const exists = await obtenerMarcaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Marca no encontrada.");

  await actualizarMarcaRepo(id, input);
  invalidarCacheAgente();

  const updated = await obtenerMarcaPorIdRepo(id);
  if (!updated) throw new NotFoundError("Marca no encontrada.");
  return mapMarca(updated);
}

export async function eliminarMarca(id: number): Promise<void> {
  const exists = await obtenerMarcaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Marca no encontrada.");
  await actualizarMarcaRepo(id, { active: false });
  invalidarCacheAgente();
}

export async function listarProductos(
  query: CatalogoQuery,
  isAdmin: boolean
): Promise<ProductDto[]> {
  const { products } = await obtenerCatalogoCompleto(query, isAdmin);
  return products;
}

export async function obtenerProductoPorId(
  id: number,
  isAdmin: boolean
): Promise<ProductDto> {
  const prod = await obtenerProductoPorIdRepo(id);
  if (!prod || (!isAdmin && prod.activo !== 1)) {
    throw new NotFoundError("Producto no encontrado.");
  }

  const varRows = await listarVariantesRepo({
    includeInactive: isAdmin,
    includeCost: isAdmin,
    productoId: id,
  });

  return mapProducto(
    prod,
    varRows.map((row) => mapVariante(row, isAdmin)),
    isAdmin
  );
}

export async function crearProducto(
  input: CrearProductoBody,
  actorUserId: number
): Promise<ProductDto> {
  const productoId = await withTransaction(async (conn) => {
    const newId = await insertarProductoTx(conn, {
      code: input.code,
      name: input.name,
      categoryId: input.categoryId,
      brandId: input.brandId,
      providerId: input.providerId,
      kind: input.kind,
      description: input.description ?? null,
      aiDescription: input.aiDescription ?? null,
      tags: input.tags,
      image: input.image ?? null,
    });

    for (const v of input.variants ?? []) {
      const varId = await insertarVarianteTx(conn, newId, v);
      if (v.stock > 0) {
        await registrarMovimientoInicialTx(conn, {
          varianteId: varId,
          usuarioId: actorUserId,
          cantidad: v.stock,
          motivo: `Stock inicial alta de producto (${v.sku})`,
        });
      }
      await sincronizarAlertaStockTx(
        conn,
        varId,
        v.stock,
        v.minStock,
        actorUserId
      );
    }

    return newId;
  });

  invalidarCacheAgente();
  const created = await obtenerProductoPorId(productoId, true);
  for (const variant of created.variants) {
    void sincronizarEmbeddingVariante(variant.id);
  }
  return created;
}

export async function actualizarProducto(
  id: number,
  input: ActualizarProductoBody
): Promise<ProductDto> {
  const exists = await obtenerProductoPorIdRepo(id);
  if (!exists) throw new NotFoundError("Producto no encontrado.");

  await actualizarProductoRepo(id, input);
  invalidarCacheAgente();

  const updated = await obtenerProductoPorId(id, true);
  for (const variant of updated.variants) {
    void sincronizarEmbeddingVariante(variant.id);
  }
  return updated;
}

export async function eliminarProducto(id: number): Promise<void> {
  const exists = await obtenerProductoPorIdRepo(id);
  if (!exists) throw new NotFoundError("Producto no encontrado.");

  await actualizarProductoRepo(id, { active: false });
  invalidarCacheAgente();
}

export async function obtenerVariantePorId(
  id: number,
  isAdmin: boolean
): Promise<VariantDto> {
  const row = await obtenerVariantePorIdRepo(id, isAdmin);
  const activoCompleto =
    row &&
    row.activo === 1 &&
    row.producto_activo === 1 &&
    row.categoria_activo === 1 &&
    row.marca_activo === 1;
  if (!row || (!isAdmin && !activoCompleto)) {
    throw new NotFoundError("Variante no encontrada.");
  }
  return mapVariante(row, isAdmin);
}

export async function crearVariante(
  productoId: number,
  input: CrearVarianteBody,
  actorUserId: number
): Promise<VariantDto> {
  const varianteId = await withTransaction(async (conn) => {
    const producto = await obtenerProductoPorIdRepo(productoId, conn);
    if (!producto) {
      throw new NotFoundError("Producto padre no encontrado.");
    }

    const newVarId = await insertarVarianteTx(conn, productoId, input);
    if (input.stock > 0) {
      await registrarMovimientoInicialTx(conn, {
        varianteId: newVarId,
        usuarioId: actorUserId,
        cantidad: input.stock,
        motivo: `Stock inicial alta de variante (${input.sku})`,
      });
    }
    await sincronizarAlertaStockTx(
      conn,
      newVarId,
      input.stock,
      input.minStock,
      actorUserId
    );
    return newVarId;
  });

  invalidarCacheAgente();
  void sincronizarEmbeddingVariante(varianteId);
  return obtenerVariantePorId(varianteId, true);
}

export async function actualizarVariante(
  id: number,
  input: ActualizarVarianteBody,
  actorUserId: number
): Promise<VariantDto> {
  await withTransaction(async (conn) => {
    const current = await obtenerVariantePorIdRepo(id, true, conn);
    if (!current) {
      throw new NotFoundError("Variante no encontrada.");
    }

    await actualizarVarianteTx(conn, id, input);

    if (input.minStock !== undefined) {
      await sincronizarAlertaStockTx(
        conn,
        id,
        current.stock_actual,
        input.minStock,
        actorUserId
      );
    }
  });

  invalidarCacheAgente();
  void sincronizarEmbeddingVariante(id);
  return obtenerVariantePorId(id, true);
}

export async function eliminarVariante(id: number): Promise<void> {
  await withTransaction(async (conn) => {
    const current = await obtenerVariantePorIdRepo(id, true, conn);
    if (!current) {
      throw new NotFoundError("Variante no encontrada.");
    }
    await actualizarVarianteTx(conn, id, { active: false });
  });
  invalidarCacheAgente();
}
