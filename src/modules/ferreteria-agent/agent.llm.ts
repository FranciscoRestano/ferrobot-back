import { config, PROMPTS } from "./agent.config";
import type {
  ChatCallOptions,
  ChatMessage,
  GroqChatResponse,
  OllamaChatResponse,
  OllamaEmbeddingResponse,
} from "./agent.types";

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
  const res = await fetch(`${config.ollama.url}/api/chat`, {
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

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error en Ollama chat (${res.status}): ${errText}`);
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
  opts: ChatCallOptions
): Promise<string> {
  if (config.groq.apiKey) {
    try {
      return await chatConGroq(messages, opts);
    } catch (err) {
      const motivo = err instanceof Error ? err.message : String(err);
      console.warn(`[LLM Fallback] Groq no disponible (${motivo}). Pasando a Ollama...`);
    }
  }

  return await chatConOllama(messages, opts);
}

export async function generarEmbedding(texto: string): Promise<number[]> {
  const res = await fetch(`${config.ollama.url}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.ollama.embedModel,
      prompt: texto,
      keep_alive: "30m",
    }),
    signal: AbortSignal.timeout(config.ollama.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error en Ollama embeddings (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as OllamaEmbeddingResponse;
  if (!Array.isArray(data.embedding) || data.embedding.length === 0) {
    throw new Error("Ollama no devolvió un vector válido.");
  }

  return data.embedding;
}

export async function responderComoFerretero(
  preguntaUsuario: string,
  contextoProductos: string
): Promise<string> {
  const cruda = await ejecutarChatConFallback(
    [
      { role: "system", content: PROMPTS.ferretero.system },
      {
        role: "user",
        content: PROMPTS.ferretero.buildUser(contextoProductos, preguntaUsuario),
      },
    ],
    PROMPTS.ferretero.options
  );

  return limpiarTextoRespuesta(cruda || PROMPTS.ferretero.fallback);
}

export async function seleccionarSkus(
  preguntaUsuario: string,
  candidatosTexto: string
): Promise<string[]> {
  const raw = await ejecutarChatConFallback(
    [
      { role: "system", content: PROMPTS.selectorSkus.system },
      {
        role: "user",
        content: PROMPTS.selectorSkus.buildUser(candidatosTexto, preguntaUsuario),
      },
    ],
    PROMPTS.selectorSkus.options
  );

  if (!raw || raw.toUpperCase().startsWith("NO")) {
    return [];
  }

  const matches = raw.toUpperCase().match(/[A-Z0-9]+-[A-Z0-9-]+/g);
  return matches ? Array.from(new Set(matches)) : [];
}
