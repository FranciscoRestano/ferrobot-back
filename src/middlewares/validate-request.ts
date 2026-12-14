import type { RequestHandler } from "express";
import type { ZodTypeAny } from "zod";
import { BadRequestError } from "../shared/errors";

export interface ValidateRequestSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
  customErrorMessage?: string;
}

export function validateRequest(
  schemas: ValidateRequestSchemas
): RequestHandler {
  return (req, _res, next) => {
    const details: Array<{ target: string; path: string; message: string }> = [];

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            target: "params",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        req.params = parsed.data as Record<string, string>;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            target: "query",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        req.query = parsed.data as typeof req.query;
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body ?? {});
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            target: "body",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        req.body = parsed.data;
      }
    }

    if (details.length > 0) {
      next(
        new BadRequestError(
          schemas.customErrorMessage ?? "Datos de entrada inválidos.",
          "VALIDATION_ERROR",
          schemas.customErrorMessage ? undefined : details
        )
      );
      return;
    }

    next();
  };
}
