import { config } from "./agent.config";
import {
  guardarEmbedding,
  listarVariantes,
  obtenerVarianteParaConocimientoPorId,
  pingDb,
} from "./agent.repository";
import {
  generarEmbedding,
  obtenerEstadoProveedorIA,
  type EstadoProveedorIA,
} from "./agent.llm";
import {
  cargarCacheVectores,
  invalidarCacheVectores,
  obtenerCantidadCache,
} from "./agent.retriever";
import type { VarianteAgente } from "./agent.types";

export {
  consultarAgente,
  ConsultaInvalidaError,
  SinEmbeddingsError,
} from "./agent.service";

export type {
  CandidatoConDistancia,
  ConsultaAgenteInput,
  GuardrailAgente,
  ModoAgente,
  ProductoAgente,
  RespuestaAgente,
  VarianteAgente,
} from "./agent.types";

export type { EstadoProveedorIA };

/**
 * Invalida la caché vectorial tras mutaciones de inventario/ventas.
 */
export function invalidarCacheAgente(): void {
  invalidarCacheVectores();
}

/**
 * Genera y persiste el embedding actualizado de una variante activa en segundo plano
 * para que los productos nuevos o editados sean visibles inmediatamente para Ferrobot.
 */
export async function sincronizarEmbeddingVariante(
  varianteId: number
): Promise<void> {
  invalidarCacheVectores();

  try {
    const item = await obtenerVarianteParaConocimientoPorId(varianteId);
    if (!item) {
      return;
    }

    const textoContexto = [
      `${item.sku} | ${item.nombre_producto} — ${item.atributo}`,
      `Marca: ${item.marca}`,
      `Categoría: ${item.categoria}`,
      `Ubicación: ${item.ubicacion}`,
      `Palabras clave: ${item.tags_busqueda}`,
      `Descripción: ${item.descripcion_ia || item.descripcion || ""}`,
    ].join(" | ");

    const vector = await generarEmbedding(textoContexto);
    await guardarEmbedding(
      item.variante_id,
      textoContexto,
      JSON.stringify(vector),
      config.ollama.embedModel
    );
    invalidarCacheVectores();
  } catch (err) {
    console.warn(
      `[VectorSync] No se pudo sincronizar el embedding de la variante #${varianteId}:`,
      err instanceof Error ? err.message : String(err)
    );
  }
}

/**
 * Fuerza la recarga de la caché vectorial y devuelve la cantidad de vectores.
 */
export async function refrescarCacheAgente(): Promise<number> {
  const items = await cargarCacheVectores(true);
  return items.length;
}

/**
 * Devuelve las variantes activas del catálogo de mostrador.
 */
export async function obtenerVariantesAgente(): Promise<VarianteAgente[]> {
  return listarVariantes();
}

/**
 * Verifica conectividad con MySQL y devuelve la cantidad de vectores cacheados.
 */
export async function verificarSaludAgente(): Promise<{
  cachedVectors: number;
}> {
  await pingDb();
  return { cachedVectors: obtenerCantidadCache() };
}

/**
 * Devuelve el estado actual de los proveedores de IA (Groq / Ollama / offline).
 */
export async function obtenerEstadoAsistente(): Promise<
  EstadoProveedorIA & { cachedVectors: number }
> {
  const estado = await obtenerEstadoProveedorIA();
  return {
    ...estado,
    cachedVectors: obtenerCantidadCache(),
  };
}
