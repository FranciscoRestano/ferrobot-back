import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import {
  actualizarProveedorBodySchema,
  crearProveedorBodySchema,
  listarProveedoresQuerySchema,
  proveedorIdParamSchema,
} from "./proveedores.schemas";
import {
  actualizarProveedor,
  crearProveedor,
  eliminarProveedor,
  listarProveedores,
  obtenerProveedorPorId,
} from "./proveedores.service";

export const proveedoresRouter = Router();

proveedoresRouter.use("/api/proveedores", requireAuth, requireRole("ADMIN"));

proveedoresRouter.get(
  "/api/proveedores",
  validateRequest({ query: listarProveedoresQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarProveedores(req.query as never));
  })
);

proveedoresRouter.get(
  "/api/proveedores/:id",
  validateRequest({ params: proveedorIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await obtenerProveedorPorId(id));
  })
);

proveedoresRouter.post(
  "/api/proveedores",
  validateRequest({ body: crearProveedorBodySchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await crearProveedor(req.body));
  })
);

proveedoresRouter.patch(
  "/api/proveedores/:id",
  validateRequest({
    params: proveedorIdParamSchema,
    body: actualizarProveedorBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await actualizarProveedor(id, req.body));
  })
);

proveedoresRouter.delete(
  "/api/proveedores/:id",
  validateRequest({ params: proveedorIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarProveedor(id);
    res.json({ ok: true });
  })
);
