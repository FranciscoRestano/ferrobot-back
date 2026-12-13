import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import {
  consultarAgente,
  obtenerVariantesAgente,
  refrescarCacheAgente,
  verificarSaludAgente,
} from "./index";
import type { ConsultaAgenteInput } from "./agent.types";

// Adaptador HTTP fino: traduce request/response y delega en la fachada del agente.

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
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
  "/api/variantes",
  asyncHandler(async (_req, res) => {
    res.json(await obtenerVariantesAgente());
  })
);

agentRouter.post(
  "/api/cache/refresh",
  asyncHandler(async (_req, res) => {
    const cachedVectors = await refrescarCacheAgente();
    res.json({ ok: true, cached_vectors: cachedVectors });
  })
);

agentRouter.post(
  "/api/chat",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Partial<ConsultaAgenteInput>;

    // La validación real (texto no vacío) vive en consultarAgente.
    const input: ConsultaAgenteInput = {
      mensaje: body.mensaje as string,
      ...(typeof body.topK === "number" ? { topK: body.topK } : {}),
    };

    res.json(await consultarAgente(input));
  })
);
