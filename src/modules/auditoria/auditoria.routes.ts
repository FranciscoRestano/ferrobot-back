import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { listarAuditoriaQuerySchema } from "./auditoria.schemas";
import { listarAuditoria, obtenerResumenAuditoria } from "./auditoria.service";

export const auditoriaRouter = Router();

auditoriaRouter.use("/api/auditoria", requireAuth, requireRole("ADMIN"));

auditoriaRouter.get(
  "/api/auditoria",
  validateRequest({ query: listarAuditoriaQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listarAuditoria(req.query as never);
    if (result.format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${result.filename}"`
      );
      res.send(result.csv);
      return;
    }
    res.json(result.data);
  })
);

auditoriaRouter.get(
  "/api/auditoria/resumen",
  asyncHandler(async (_req, res) => {
    res.json(await obtenerResumenAuditoria());
  })
);
