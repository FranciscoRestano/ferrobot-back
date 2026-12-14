/**
 * Errores base de la API.
 * Los módulos de dominio pueden extenderlos o usar los suyos
 * (por ejemplo ConsultaInvalidaError en ferreteria-agent).
 */

export const MENSAJE_CONSULTA_INVALIDA =
  "Debés enviar el campo 'mensaje' como texto no vacío.";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 500,
    code = "APP_ERROR",
    details?: unknown
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
    Error.captureStackTrace?.(this, new.target);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = "BAD_REQUEST", details?: unknown) {
    super(message, 400, code, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = "Sesión inválida o expirada.",
    code = "UNAUTHORIZED"
  ) {
    super(message, 401, code);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = "No tenés permisos para realizar esta acción.",
    code = "FORBIDDEN"
  ) {
    super(message, 403, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Recurso no encontrado.", code = "NOT_FOUND") {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = "CONFLICT", details?: unknown) {
    super(message, 409, code, details);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = "Demasiadas solicitudes. Intentá nuevamente en unos momentos.",
    code = "RATE_LIMIT_EXCEEDED"
  ) {
    super(message, 429, code);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = "Servicio temporalmente no disponible.",
    code = "SERVICE_UNAVAILABLE"
  ) {
    super(message, 503, code);
  }
}
