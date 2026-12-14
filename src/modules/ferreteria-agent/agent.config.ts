import path from "node:path";
import { env, PROJECT_ROOT } from "../../config/env";
import type { ChatCallOptions } from "./agent.types";

// PROJECT_ROOT apunta a backend/ y src/config/env.ts ya cargó el .env una sola vez.
export { PROJECT_ROOT };

function numero(valor: string | undefined, fallback: number): number {
  if (valor === undefined || valor.trim() === "") return fallback;
  const parsed = Number(valor);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  port: numero(process.env.PORT, 3000),
  listenHost: "0.0.0.0",
  jsonBodyLimit: "2mb",
  maxCosineDistance: numero(process.env.MAX_COSINE_DISTANCE, 0.38),
  autoMatchDistance: numero(process.env.AUTO_MATCH_DISTANCE, 0.28),
  vectorCacheTtlMs: numero(process.env.VECTOR_CACHE_TTL_MS, 5 * 60 * 1000),
  topKDefault: 5,
  topKMax: 10,
  db: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: numero(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "ferreteria_pos",
    connectionLimit: 10,
  },
  ollama: {
    url: process.env.OLLAMA_URL || "http://127.0.0.1:11434",
    chatModel: process.env.OLLAMA_CHAT_MODEL || "qwen2.5:3b",
    embedModel: process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text",
    timeoutMs: numero(process.env.OLLAMA_TIMEOUT_MS, 120000),
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: (process.env.GROQ_API_KEY || "").trim(),
    chatModel: process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-20b",
    timeoutMs: numero(process.env.GROQ_TIMEOUT_MS, 4500),
    rateLimitPerMin: env.rateLimit.groqPerMin,
  },
  bench: {
    baseUrl: process.env.API_URL || "http://127.0.0.1:3000",
    timeoutMs: numero(process.env.BENCH_TIMEOUT_MS, 45000),
    casosPath: process.env.CASOS_PATH
      ? path.resolve(process.env.CASOS_PATH)
      : path.join(PROJECT_ROOT, "casos.json"),
    outDir: process.env.BENCH_OUT_DIR
      ? path.resolve(process.env.BENCH_OUT_DIR)
      : path.join(PROJECT_ROOT, "bench-results"),
  },
};

export const MODOS = {
  catalogoResumen: "catalogo_resumen",
  asesoramientoFerretero: "asesoramiento_ferretero",
  selectorSku: "selector_sku",
} as const;

export const GUARDRAILS = {
  sinCoincidencias: "SIN_COINCIDENCIAS",
  descartadoPorLlm: "DESCARTADO_POR_LLM",
  fueraDeAlcance: "FUERA_DE_ALCANCE",
} as const;

export const PROMPTS = {
  ferretero: {
    system: `Sos un ferretero en Argentina. Respondé en español usando voseo natural ("podés", "tenés"), claro y en máximo 2 oraciones completas.
Usá SOLO los datos del CONTEXTO (nombre, medida, precio y stock) sin inventar nada ni copiar códigos o barras ("|").
Elegí el producto que realmente sirva para la tarea pedida (por ejemplo: tornillos/fijaciones para fijar o unir; discos/hojas de sierra para cortar). No digas que un disco o lija sirve para fijar.
Si un producto dice SIN STOCK, aclará que no está disponible ahora. Si ninguno sirve, decilo directo.`,
    buildUser: (contextoProductos: string, preguntaUsuario: string) =>
      `CONTEXTO:\n${contextoProductos || "Sin resultados."}\n\nCONSULTA:\n${preguntaUsuario}`,
    options: {
      temperature: 0.1,
      ollamaNumPredict: 110,
      groqMaxTokens: 350,
      etiquetaLog: "Ferretero",
    } satisfies ChatCallOptions,
    fallback: "No pude generar una respuesta.",
  },
  selectorSkus: {
    system: `Sos un clasificador de ferretería. Elegí los SKUs de CANDIDATOS que coinciden con la CONSULTA.
Reglas:
1. Incluí el SKU si el producto y su medida coinciden, INCLUSO si dice SIN STOCK.
2. Si la consulta pide una medida específica (ej. 3" o 6mm), elegí solo esa variante.
3. Si ningún candidato corresponde al producto pedido, respondé NO.
Formato obligatorio: "SI: SKU1, SKU2" o "NO".`,
    buildUser: (candidatosTexto: string, preguntaUsuario: string) =>
      `CANDIDATOS:\n${candidatosTexto}\n\nCONSULTA:\n${preguntaUsuario}`,
    options: {
      temperature: 0.05,
      ollamaNumPredict: 24,
      ollamaStop: ["\n"],
      groqMaxTokens: 250,
      etiquetaLog: "SKU",
    } satisfies ChatCallOptions,
  },
};
