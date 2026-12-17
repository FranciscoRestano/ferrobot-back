import { Router, type Response } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import {
  reporteInventarioQuerySchema,
  reporteReposicionQuerySchema,
  reporteVentasQuerySchema,
} from "./reportes.schemas";
import {
  generarReporteInventarioValorado,
  generarReporteReposicion,
  generarReporteVentas,
  obtenerDashboardKpis,
} from "./reportes.service";

export const reportesRouter = Router();

function sendReportResponse(
  res: Response,
  result:
    | { format: "csv"; filename: string; csv: string }
    | { format: "xls"; filename: string; xls: string }
    | { format: "json"; data: unknown }
): void {
  if (result.format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`
    );
    res.send(result.csv);
    return;
  }

  if (result.format === "xls") {
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`
    );
    res.send(result.xls);
    return;
  }

  res.json(result.data);
}

reportesRouter.get(
  "/api/dashboard",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json(await obtenerDashboardKpis());
  })
);

reportesRouter.get(
  "/api/reportes/ventas",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ query: reporteVentasQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await generarReporteVentas(req.query as never);
    sendReportResponse(res, result);
  })
);

reportesRouter.get(
  "/api/reportes/reposicion",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ query: reporteReposicionQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await generarReporteReposicion(req.query as never);
    sendReportResponse(res, result);
  })
);

reportesRouter.get(
  "/api/reportes/inventario-valorado",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ query: reporteInventarioQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await generarReporteInventarioValorado(req.query as never);
    sendReportResponse(res, result);
  })
);
