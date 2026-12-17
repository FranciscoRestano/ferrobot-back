import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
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
    const created = await crearProveedor(req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PROVEEDOR_CREAR",
      entidad: "proveedor",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta proveedor ${created.razonSocial} (${created.cuit})`,
    });
    res.status(201).json(created);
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
    const updated = await actualizarProveedor(id, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PROVEEDOR_EDITAR",
      entidad: "proveedor",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición proveedor ${updated.razonSocial} (activo=${updated.active})`,
    });
    res.json(updated);
  })
);

proveedoresRouter.delete(
  "/api/proveedores/:id",
  validateRequest({ params: proveedorIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarProveedor(id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PROVEEDOR_ELIMINAR",
      entidad: "proveedor",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica proveedor #${id}`,
    });
    res.json({ ok: true });
  })
);
