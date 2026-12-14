import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  cierreCajaQuerySchema,
  cotizarVentaBodySchema,
  crearVentaBodySchema,
  listarVentasQuerySchema,
  ventaIdParamSchema,
} from "./ventas.schemas";
import {
  anularVenta,
  cotizarVenta,
  listarVentas,
  obtenerCierreCaja,
  obtenerConfigMediosPago,
  obtenerVentaPorId,
  registrarVenta,
} from "./ventas.service";

export const ventasRouter = Router();

ventasRouter.use("/api/ventas", requireAuth);

ventasRouter.get("/api/ventas/medios-pago", (_req, res) => {
  res.json(obtenerConfigMediosPago());
});

ventasRouter.post(
  "/api/ventas/cotizar",
  validateRequest({ body: cotizarVentaBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await cotizarVenta(req.body));
  })
);

ventasRouter.get(
  "/api/ventas/cierre-caja",
  validateRequest({ query: cierreCajaQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await obtenerCierreCaja(req.query as never, req.user!));
  })
);

ventasRouter.get(
  "/api/ventas",
  validateRequest({ query: listarVentasQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarVentas(req.query as never, req.user!));
  })
);

ventasRouter.get(
  "/api/ventas/:id",
  validateRequest({ params: ventaIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await obtenerVentaPorId(id, req.user!));
  })
);

ventasRouter.post(
  "/api/ventas",
  validateRequest({ body: crearVentaBodySchema }),
  asyncHandler(async (req, res) => {
    const sale = await registrarVenta(req.body, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "VENTA_CREAR",
      entidad: "venta",
      entidadId: sale.number,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `${sale.payment.toUpperCase()} · $${sale.total.toFixed(2)} (${sale.lines.length} ítems)`,
    });
    res.status(201).json(sale);
  })
);

ventasRouter.post(
  "/api/ventas/:id/anular",
  requireRole("ADMIN"),
  validateRequest({ params: ventaIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const sale = await anularVenta(id, req.user!);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "VENTA_ANULAR",
      entidad: "venta",
      entidadId: sale.number,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Anulación de ${sale.number} ($${sale.total.toFixed(2)})`,
    });
    res.json(sale);
  })
);
