import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { aiRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { MENSAJE_CONSULTA_INVALIDA } from "../../shared/errors";
import {
  cambiarModoAsistente,
  consultarAgente,
  obtenerEstadoAsistente,
  obtenerVariantesAgente,
  refrescarCacheAgente,
  verificarSaludAgente,
} from "./index";
import type { ConsultaAgenteInput, ModoConexionIA } from "./agent.types";

// Adaptador HTTP fino: traduce request/response y delega en la fachada del agente.

const chatBodySchema = z.object({
  mensaje: z.string().trim().min(1).max(500),
  topK: z.number().int().min(1).max(10).optional(),
  modo: z.enum(["online", "offline"]).optional(),
});

const assistantModeBodySchema = z.object({
  mode: z.enum(["online", "offline"]),
});

function serializeAssistantStatus(
  status: Awaited<ReturnType<typeof obtenerEstadoAsistente>>
) {
  return {
    mode: status.mode,
    provider: status.provider,
    groq_configured: status.groqConfigured,
    groq_in_cooldown: status.groqInCooldown,
    ollama_reachable: status.ollamaReachable,
    groq_model: status.groqModel,
    ollama_model: status.ollamaModel,
    embed_model: status.embedModel,
    cached_vectors: status.cachedVectors,
  };
}

export const agentRouter = Router();

agentRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const { cachedVectors } = await verificarSaludAgente();
    res.json({ ok: true, db: "connected", cached_vectors: cachedVectors });
  })
);

agentRouter.get(
  "/api/assistant/status",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const status = await obtenerEstadoAsistente();
    res.json(serializeAssistantStatus(status));
  })
);

agentRouter.post(
  "/api/assistant/mode",
  requireAuth,
  validateRequest({ body: assistantModeBodySchema }),
  asyncHandler(async (req, res) => {
    const { mode } = req.body as { mode: ModoConexionIA };
    const status = await cambiarModoAsistente(mode);
    res.json(serializeAssistantStatus(status));
  })
);

agentRouter.get(
  "/api/variantes",
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json(await obtenerVariantesAgente());
  })
);

agentRouter.post(
  "/api/cache/refresh",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    const cachedVectors = await refrescarCacheAgente();
    res.json({ ok: true, cached_vectors: cachedVectors });
  })
);

agentRouter.post(
  "/api/chat",
  requireAuth,
  aiRateLimiter,
  validateRequest({
    body: chatBodySchema,
    customErrorMessage: MENSAJE_CONSULTA_INVALIDA,
  }),
  asyncHandler(async (req, res) => {
    const body = req.body as ConsultaAgenteInput;
    res.json(await consultarAgente(body));
  })
);
