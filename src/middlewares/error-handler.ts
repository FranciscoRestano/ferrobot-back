import type { ErrorRequestHandler } from "express";
import { ConsultaInvalidaError } from "../modules/ferreteria-agent";
import { AppError, MENSAJE_CONSULTA_INVALIDA } from "../shared/errors";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const esConsultaInvalida =
    err instanceof ConsultaInvalidaError ||
    (err instanceof Error && err.name === "ConsultaInvalidaError");

  if (esConsultaInvalida) {
    res.status(400).json({ error: MENSAJE_CONSULTA_INVALIDA });
    return;
  }

  if (err instanceof AppError) {
    console.error(`[API] ${err.name} (${err.statusCode}):`, err.message);
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  console.error("[API] Error no controlado:", err);
  res.status(500).json({ error: String(err) });
};
