import type { ErrorRequestHandler } from "express";
import {
  ConsultaInvalidaError,
  SinEmbeddingsError,
} from "../modules/ferreteria-agent";
import { AppError, MENSAJE_CONSULTA_INVALIDA } from "../shared/errors";

interface MysqlErrorLike {
  code?: string;
  errno?: number;
}

function mapMysqlError(
  err: unknown
): { status: number; error: string; code: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const mysqlErr = err as MysqlErrorLike;

  if (mysqlErr.code === "ER_DUP_ENTRY" || mysqlErr.errno === 1062) {
    return {
      status: 409,
      error: "Ya existe un registro con esos datos únicos.",
      code: "DUPLICATE_ENTRY",
    };
  }

  if (mysqlErr.code === "ER_NO_REFERENCED_ROW_2" || mysqlErr.errno === 1452) {
    return {
      status: 400,
      error: "Referencia inválida a un registro inexistente.",
      code: "INVALID_REFERENCE",
    };
  }

  if (mysqlErr.code === "ER_ROW_IS_REFERENCED_2" || mysqlErr.errno === 1451) {
    return {
      status: 409,
      error: "No se puede modificar o eliminar porque está en uso.",
      code: "RESOURCE_IN_USE",
    };
  }

  if (
    mysqlErr.code === "ER_CHECK_CONSTRAINT_VIOLATED" ||
    mysqlErr.errno === 3819
  ) {
    return {
      status: 400,
      error: "Los valores enviados incumplen una restricción de negocio.",
      code: "CHECK_VIOLATION",
    };
  }

  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const esConsultaInvalida =
    err instanceof ConsultaInvalidaError ||
    (err instanceof Error && err.name === "ConsultaInvalidaError");

  if (esConsultaInvalida) {
    res.status(400).json({ error: MENSAJE_CONSULTA_INVALIDA });
    return;
  }

  const esSinEmbeddings =
    err instanceof SinEmbeddingsError ||
    (err instanceof Error && err.name === "SinEmbeddingsError");

  if (esSinEmbeddings) {
    res.status(503).json({
      error:
        err instanceof Error
          ? err.message
          : "No hay embeddings cargados en la base de conocimiento.",
      code: "AI_EMBEDDINGS_MISSING",
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      error: "El cuerpo JSON enviado es inválido.",
      code: "INVALID_JSON",
    });
    return;
  }

  const mysqlMapped = mapMysqlError(err);
  if (mysqlMapped) {
    res.status(mysqlMapped.status).json({
      error: mysqlMapped.error,
      code: mysqlMapped.code,
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      console.error(`[API] ${err.name} (${err.statusCode}):`, err.message);
    }
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  console.error("[API] Error no controlado:", err);
  res.status(500).json({
    error: "Error interno del servidor.",
    code: "INTERNAL_ERROR",
  });
};
