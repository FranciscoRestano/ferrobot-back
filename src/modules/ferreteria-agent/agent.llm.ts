import { ServiceUnavailableError } from "../../shared/errors";
import { config, PROMPTS } from "./agent.config";
import type {
  ChatCallOptions,
  ChatMessage,
  GroqChatResponse,
  ModoConexionIA,
  OllamaChatResponse,
  OllamaEmbeddingResponse,
} from "./agent.types";

// ---------------------------------------------------------------------------
// Rate limiter en memoria y circuit-breaker para la API de Groq
// ---------------------------------------------------------------------------

const GROQ_WINDOW_MS = 60_000;
const GROQ_COOLDOWN_MS = 60_000;

let groqCallTimestamps: number[] = [];
let groqCooldownUntil = 0;
let modoConexionIA: ModoConexionIA = "online";

export function obtenerModoConexionIA(): ModoConexionIA {
  return modoConexionIA;
}

function calentarOllama(): void {
  fetch(`${config.ollama.url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.ollama.chatModel,
      messages: [],
      keep_alive: "30m",
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
}

export function cambiarModoConexionIA(modo: ModoConexionIA): void {
  modoConexionIA = modo;
  if (modo === "online") {
    groqCooldownUntil = 0;
  } else {
    calentarOllama();
  }
}

function puedeUsarGroq(
  modoEfectivo: ModoConexionIA
): { allowed: boolean; reason?: string } {
  if (modoEfectivo === "offline") {
    return { allowed: false, reason: "Modo OFFLINE activo (solo Ollama local)" };
  }

  if (!config.groq.apiKey) {
    return { allowed: false, reason: "GROQ_API_KEY no configurada" };
  }

  const now = Date.now();
  if (now < groqCooldownUntil) {
    const secs = Math.ceil((groqCooldownUntil - now) / 1000);
    return {
      allowed: false,
      reason: `Groq en cooldown tras 429/límite (${secs}s restantes)`,
    };
  }

  groqCallTimestamps = groqCallTimestamps.filter(
    (ts) => now - ts < GROQ_WINDOW_MS
  );
  if (groqCallTimestamps.length >= config.groq.rateLimitPerMin) {
    return {
      allowed: false,
      reason: `Cuota interna de Groq alcanzada (${config.groq.rateLimitPerMin}/min)`,
    };
  }

  groqCallTimestamps.push(now);
  return { allowed: true };
}

export interface EstadoProveedorIA {
  mode: ModoConexionIA;
  provider: "groq" | "ollama" | "offline";
  groqConfigured: boolean;
  groqInCooldown: boolean;
  ollamaReachable: boolean;
  groqModel: string;
  ollamaModel: string;
  embedModel: string;
}

export async function obtenerEstadoProveedorIA(): Promise<EstadoProveedorIA> {
  const now = Date.now();
  const mode = modoConexionIA;
  const groqConfigured = config.groq.apiKey.length > 0;
  const groqInCooldown = now < groqCooldownUntil;

  let ollamaReachable = false;
  try {
    const res = await fetch(`${config.ollama.url}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(1500),
    });
    ollamaReachable = res.ok;
  } catch {
    ollamaReachable = false;
  }

  const provider: EstadoProveedorIA["provider"] =
    mode === "online" && groqConfigured && !groqInCooldown
      ? "groq"
      : ollamaReachable
        ? "ollama"
        : "offline";

  return {
    mode,
    provider,
    groqConfigured,
    groqInCooldown,
    ollamaReachable,
    groqModel: config.groq.chatModel,
    ollamaModel: config.ollama.chatModel,
    embedModel: config.ollama.embedModel,
  };
}

export function limpiarTextoRespuesta(texto: string): string {
  return texto
    .replace(/[\u3000-\u9fff\uf900-\ufaff]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function chatConGroq(
  messages: ChatMessage[],
  opts: ChatCallOptions
): Promise<string> {
  if (!config.groq.apiKey) {
    throw new Error("GROQ_API_KEY no configurada");
  }

  const t0 = performance.now();
  const res = await fetch(config.groq.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.groq.apiKey}`,
    },
    body: JSON.stringify({
      model: config.groq.chatModel,
      temperature: opts.temperature,
      max_tokens: opts.groqMaxTokens,
      messages,
    }),
    signal: AbortSignal.timeout(config.groq.timeoutMs),
  });

  if (!res.ok) {
    if (res.status === 429) {
      groqCooldownUntil = Date.now() + GROQ_COOLDOWN_MS;
    }
    const errText = await res.text();
    throw new Error(`Groq HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as GroqChatResponse;
  const content = data.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error("Groq devolvió una respuesta vacía");
  }

  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[Groq ${opts.etiquetaLog} | ${config.groq.chatModel}] total: ${elapsedSec}s | ` +
      `prompt: ${data.usage?.prompt_tokens ?? 0} tok | ` +
      `respuesta: ${data.usage?.completion_tokens ?? 0} tok`
  );

  return content;
}

async function chatConOllama(
  messages: ChatMessage[],
  opts: ChatCallOptions
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${config.ollama.url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollama.chatModel,
        stream: false,
        keep_alive: "30m",
        options: {
          temperature: opts.temperature,
          num_predict: opts.ollamaNumPredict,
          ...(opts.ollamaStop ? { stop: opts.ollamaStop } : {}),
        },
        messages,
      }),
      signal: AbortSignal.timeout(config.ollama.timeoutMs),
    });
  } catch (err) {
    console.warn(
      `[Ollama ${opts.etiquetaLog}] No disponible:`,
      err instanceof Error ? err.message : String(err)
    );
    throw new ServiceUnavailableError(
      "El motor de IA local (Ollama) no está disponible en este momento. El POS continúa operando con normalidad.",
      "AI_PROVIDER_UNAVAILABLE"
    );
  }

  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[Ollama ${opts.etiquetaLog}] HTTP ${res.status}: ${errText.slice(0, 180)}`);
    throw new ServiceUnavailableError(
      "El motor de IA local (Ollama) no pudo responder en este momento. El POS continúa operando con normalidad.",
      "AI_PROVIDER_UNAVAILABLE"
    );
  }

  const data = (await res.json()) as OllamaChatResponse;
  const nsToSeg = (ns?: number) => (ns ? (ns / 1e9).toFixed(2) : "0.00");

  console.log(
    `[Ollama ${opts.etiquetaLog} | ${config.ollama.chatModel}] total: ${nsToSeg(data.total_duration)}s | ` +
      `prompt: ${data.prompt_eval_count ?? 0} tok (${nsToSeg(data.prompt_eval_duration)}s) | ` +
      `respuesta: ${data.eval_count ?? 0} tok (${nsToSeg(data.eval_duration)}s)`
  );

  return data.message?.content?.trim() || "";
}

async function ejecutarChatConFallback(
  messages: ChatMessage[],
  opts: ChatCallOptions,
  modoOverride?: ModoConexionIA
): Promise<string> {
  const modoEfectivo = modoOverride ?? modoConexionIA;
  const groqCheck = puedeUsarGroq(modoEfectivo);
  if (groqCheck.allowed) {
    try {
      return await chatConGroq(messages, opts);
    } catch (err) {
      groqCooldownUntil = Date.now() + GROQ_COOLDOWN_MS;
      const motivo = err instanceof Error ? err.message : String(err);
      console.warn(
        `[LLM Fallback] Groq no disponible (${motivo}). Cooldown 60s y pasando a Ollama...`
      );
    }
  } else if (
    modoEfectivo === "online" &&
    config.groq.apiKey &&
    groqCheck.reason
  ) {
    console.warn(`[LLM Fallback] ${groqCheck.reason}. Pasando a Ollama...`);
  }

  return await chatConOllama(messages, opts);
}

export async function generarEmbedding(texto: string): Promise<number[]> {
  let res: Response;
  try {
    res = await fetch(`${config.ollama.url}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollama.embedModel,
        prompt: texto,
        keep_alive: "30m",
      }),
      signal: AbortSignal.timeout(config.ollama.timeoutMs),
    });
  } catch (err) {
    console.warn(
      "[Ollama Embeddings] No disponible:",
      err instanceof Error ? err.message : String(err)
    );
    throw new ServiceUnavailableError(
      "El motor de IA local (Ollama) no está disponible en este momento. El POS continúa operando con normalidad.",
      "AI_PROVIDER_UNAVAILABLE"
    );
  }

  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[Ollama Embeddings] HTTP ${res.status}: ${errText.slice(0, 180)}`);
    throw new ServiceUnavailableError(
      "El motor de IA local (Ollama) no pudo generar embeddings en este momento. El POS continúa operando con normalidad.",
      "AI_PROVIDER_UNAVAILABLE"
    );
  }

  const data = (await res.json()) as OllamaEmbeddingResponse;
  if (!Array.isArray(data.embedding) || data.embedding.length === 0) {
    throw new ServiceUnavailableError(
      "El motor de embeddings local devolvió un vector inválido.",
      "AI_PROVIDER_UNAVAILABLE"
    );
  }

  return data.embedding;
}

export async function responderComoFerretero(
  preguntaUsuario: string,
  contextoProductos: string,
  modo?: ModoConexionIA
): Promise<string> {
  const cruda = await ejecutarChatConFallback(
    [
      { role: "system", content: PROMPTS.ferretero.system },
      {
        role: "user",
        content: PROMPTS.ferretero.buildUser(contextoProductos, preguntaUsuario),
      },
    ],
    PROMPTS.ferretero.options,
    modo
  );

  return limpiarTextoRespuesta(cruda || PROMPTS.ferretero.fallback);
}

export async function seleccionarSkus(
  preguntaUsuario: string,
  candidatosTexto: string,
  modo?: ModoConexionIA
): Promise<string[]> {
  const raw = await ejecutarChatConFallback(
    [
      { role: "system", content: PROMPTS.selectorSkus.system },
      {
        role: "user",
        content: PROMPTS.selectorSkus.buildUser(
          candidatosTexto,
          preguntaUsuario
        ),
      },
    ],
    PROMPTS.selectorSkus.options,
    modo
  );

  if (!raw || raw.toUpperCase().startsWith("NO")) {
    return [];
  }

  const matches = raw.toUpperCase().match(/[A-Z0-9]+-[A-Z0-9-]+/g);
  return matches ? Array.from(new Set(matches)) : [];
}
