import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  crearMovimientoBodySchema,
  listarMovimientosQuerySchema,
} from "./stock.schemas";
import {
  listarMovimientosStock,
  registrarMovimientoStock,
} from "./stock.service";

export const stockRouter = Router();

stockRouter.use("/api/stock", requireAuth, requireRole("ADMIN"));

stockRouter.get(
  "/api/stock/movimientos",
  validateRequest({ query: listarMovimientosQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarMovimientosStock(req.query as never));
  })
);

stockRouter.post(
  "/api/stock/movimientos",
  validateRequest({ body: crearMovimientoBodySchema }),
  asyncHandler(async (req, res) => {
    const mov = await registrarMovimientoStock(req.body, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "STOCK_MOVIMIENTO",
      entidad: "variante",
      entidadId: mov.sku,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `${mov.type} ${mov.previousStock}→${mov.newStock} (${mov.reason})`,
    });
    res.status(201).json(mov);
  })
);
