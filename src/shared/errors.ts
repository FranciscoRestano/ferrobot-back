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

  constructor(message: string, statusCode = 500, code = "APP_ERROR") {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = "BAD_REQUEST") {
    super(message, 400, code);
  }
}
