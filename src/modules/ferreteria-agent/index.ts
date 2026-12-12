import { pingDb, listarVariantes } from "./agent.repository";
import {
  cargarCacheVectores,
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
