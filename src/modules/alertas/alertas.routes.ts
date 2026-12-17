import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  alertaIdParamSchema,
  listarAlertasQuerySchema,
} from "./alertas.schemas";
import { atenderAlerta, listarAlertas } from "./alertas.service";

export const alertasRouter = Router();

alertasRouter.use("/api/alertas", requireAuth, requireRole("ADMIN"));

alertasRouter.get(
  "/api/alertas",
  validateRequest({ query: listarAlertasQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarAlertas(req.query as never));
  })
);

alertasRouter.patch(
  "/api/alertas/:id/atender",
  validateRequest({ params: alertaIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const alerta = await atenderAlerta(id, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "ALERTA_ATENDER",
      entidad: "alerta_stock",
      entidadId: alerta.sku,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alerta #${id} atendida (stock=${alerta.currentStock}, min=${alerta.minStock})`,
    });
    res.json(alerta);
  })
);
