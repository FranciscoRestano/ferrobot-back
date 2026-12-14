import { config } from "./agent.config";
import { generarEmbedding } from "./agent.llm";
import { cargarFilasVectoriales } from "./agent.repository";
import type {
  CandidatoConDistancia,
  VectorCacheItem,
} from "./agent.types";

// ---------------------------------------------------------------------------
// Vectores
// ---------------------------------------------------------------------------

export function parseVectorString(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw.map(Number);
  }
  if (typeof raw === "string") {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("El vector devuelto por MySQL no es un arreglo.");
    }
    return parsed.map(Number);
  }
  throw new Error("Formato de vector no soportado.");
}

export function cosineDistance(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecA.length !== vecB.length) {
    throw new Error(
      `Dimensiones incompatibles entre vectores (${vecA.length} vs ${vecB.length}).`
    );
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i]!;
    const b = vecB[i]!;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) {
    return 1;
  }

  const similarity = dotProduct / denominator;
  return 1 - similarity;
}

// ---------------------------------------------------------------------------
// Caché vectorial en memoria (singleton del proceso)
// ---------------------------------------------------------------------------

let vectorCache: VectorCacheItem[] = [];
let vectorCacheUpdatedAt = 0;
let vectorCacheLoading: Promise<VectorCacheItem[]> | null = null;

export function obtenerCantidadCache(): number {
  return vectorCache.length;
}

export function invalidarCacheVectores(): void {
  vectorCache = [];
  vectorCacheUpdatedAt = 0;
}

export async function cargarCacheVectores(
  force = false
): Promise<VectorCacheItem[]> {
  const ahora = Date.now();
  if (
    !force &&
    vectorCache.length > 0 &&
    ahora - vectorCacheUpdatedAt < config.vectorCacheTtlMs
  ) {
    return vectorCache;
  }

  if (vectorCacheLoading) {
    return vectorCacheLoading;
  }

  vectorCacheLoading = (async () => {
    const rawRows = await cargarFilasVectoriales();

    const parsed: VectorCacheItem[] = rawRows.map((row) => ({
      variante_id: row.variante_id,
      producto_id: row.producto_id,
      sku: row.sku,
      nombre_producto: row.nombre_producto,
      atributo: row.atributo,
      marca: row.marca,
      categoria: row.categoria,
      precio_venta: row.precio_venta,
      stock_actual: row.stock_actual,
      stock_minimo: row.stock_minimo,
      estado_stock: row.estado_stock,
      ubicacion: row.ubicacion,
      tags_busqueda: row.tags_busqueda,
      texto_contexto: row.texto_contexto,
      vector: parseVectorString(row.embedding_str),
    }));

    vectorCache = parsed;
    vectorCacheUpdatedAt = Date.now();
    console.log(`[VectorCache] Cargados ${vectorCache.length} vectores en memoria.`);
    return vectorCache;
  })();

  try {
    return await vectorCacheLoading;
  } finally {
    vectorCacheLoading = null;
  }
}

// ---------------------------------------------------------------------------
// Búsqueda vectorial
// ---------------------------------------------------------------------------

export interface CandidatosParams {
  items: VectorCacheItem[];
  queryVector: number[];
  topK: number;
}

export function recuperarCandidatos({
  items,
  queryVector,
  topK,
}: CandidatosParams): CandidatoConDistancia[] {
  return items
    .map(({ vector, ...rest }) => ({
      ...rest,
      distancia_coseno: cosineDistance(queryVector, vector),
    }))
    .filter((item) => item.distancia_coseno <= config.maxCosineDistance)
    .sort((a, b) => a.distancia_coseno - b.distancia_coseno)
    .slice(0, topK);
}

// Reexport para consumidores que necesiten vectorizar una consulta.
export { generarEmbedding };
