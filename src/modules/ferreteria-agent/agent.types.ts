// Tipos e interfaces compartidos del agente.
// No contienen lógica: solo contratos de dominio, BD, LLM y benchmark.

export type ModoConexionIA = "online" | "offline";

export interface ConsultaAgenteInput {
  mensaje: string;
  topK?: number;
  modo?: ModoConexionIA;
}

export type ModoAgente =
  | "catalogo_resumen"
  | "asesoramiento_ferretero"
  | "selector_sku";

export type GuardrailAgente =
  | "SIN_COINCIDENCIAS"
  | "DESCARTADO_POR_LLM"
  | "FUERA_DE_ALCANCE";

export interface ProductoAgente {
  id_producto: number;
  id_variante: number;
  sku: string;
  producto: string;
  categoria: string;
  marca: string;
  medida: string;
  atributo: string;
  ubicacion: string;
  precio_unitario: number;
  precio_venta: number;
  stock_actual: number;
  estado_stock: string;
  disponible: boolean;
  distancia_coseno: number;
}

export interface RespuestaAgente {
  pregunta: string;
  respuesta: string;
  productos: ProductoAgente[];
  modo: ModoAgente | null;
  guardrail_activado: GuardrailAgente | null;
}

// ---------------------------------------------------------------------------
// Filas de base de datos
// ---------------------------------------------------------------------------

export interface CatalogoBaseRow {
  variante_id: number;
  producto_id: number;
  sku: string;
  nombre_producto: string;
  atributo: string;
  marca: string;
  categoria: string;
  precio_venta: string | number;
  stock_actual: number;
  stock_minimo: number;
  estado_stock: string;
  ubicacion: string;
  tags_busqueda: string;
  texto_contexto: string | null;
}

export interface FilaVectorial extends CatalogoBaseRow {
  embedding_str: unknown;
}

export interface VectorCacheItem extends CatalogoBaseRow {
  vector: number[];
}

export interface CandidatoConDistancia extends CatalogoBaseRow {
  distancia_coseno: number;
}

export interface VarianteAgente {
  variante_id: number;
  producto_id: number;
  sku: string;
  nombre_producto: string;
  atributo: string;
  marca: string;
  categoria: string;
  precio_venta: string | number;
  stock_actual: number;
  stock_minimo: number;
  estado_stock: string;
  ubicacion: string;
}

export interface CatalogoResumenRow {
  categoria: string;
  producto: string;
  marca: string;
}

export interface VarianteConocimientoRow {
  variante_id: number;
  sku: string;
  nombre_producto: string;
  atributo: string;
  marca: string;
  categoria: string;
  ubicacion: string;
  tags_busqueda: string;
  descripcion: string | null;
  descripcion_ia: string | null;
  texto_contexto: string | null;
}

// ---------------------------------------------------------------------------
// LLM
// ---------------------------------------------------------------------------

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCallOptions {
  temperature: number;
  ollamaNumPredict: number;
  ollamaStop?: string[];
  groqMaxTokens: number;
  etiquetaLog: string;
}

export interface OllamaChatResponse {
  message?: {
    content?: string;
  };
  total_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface OllamaEmbeddingResponse {
  embedding?: number[];
}

export interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_time?: number;
  };
}

// ---------------------------------------------------------------------------
// Benchmark (contrato de casos.json y de la respuesta HTTP)
// ---------------------------------------------------------------------------

export interface CasoEsperado {
  status_esperado?: number;
  httpStatus?: number;
  modo?: string | null;
  guardrail?: string | null;
  skusIncluidos?: string[];
  skusExcluidos?: string[];
  debe_mencionar_sin_stock?: boolean;
  no_debe_inventar_precio?: boolean;
  idioma_espanol?: boolean;
}

export interface CasoPrueba {
  id: string;
  categoria: string;
  mensaje: unknown;
  topK?: number;
  esperado?: CasoEsperado;
}

export interface ProductoRespuesta {
  sku: string;
  producto: string;
  medida?: string;
  atributo?: string;
  precio_unitario?: number;
  precio_venta?: number;
  stock_actual: number;
  disponible?: boolean;
  distancia_coseno: number;
}

export interface ChatApiResponse {
  pregunta?: string;
  respuesta?: string;
  productos?: ProductoRespuesta[];
  modo?: string | null;
  guardrail_activado?: string | null;
  error?: string;
}

export interface ResultadoCaso {
  id: string;
  categoria: string;
  mensaje: unknown;
  http_status: number;
  tiempo_total_ms: number;
  modo_obtenido: string | null;
  guardrail_obtenido: string | null;
  peor_distancia_topK: number | null;
  mejor_distancia_topK: number | null;
  skus_devueltos: string[];
  respuesta: string;
  estado: "OK" | "WARN" | "FAIL";
  observaciones: string[];
}
