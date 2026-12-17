import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
import {
  actualizarReglaBodySchema,
  crearReglaBodySchema,
  listarReglasQuerySchema,
  reglaIdParamSchema,
} from "./reglas.schemas";
import {
  actualizarReglaNegocio,
  crearReglaNegocio,
  eliminarReglaNegocio,
  listarReglasNegocio,
} from "./reglas.service";

export const reglasRouter = Router();

reglasRouter.use("/api/reglas-negocio", requireAuth, requireRole("ADMIN"));

reglasRouter.get(
  "/api/reglas-negocio",
  validateRequest({ query: listarReglasQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await listarReglasNegocio(req.query as never));
  })
);

reglasRouter.post(
  "/api/reglas-negocio",
  validateRequest({ body: crearReglaBodySchema }),
  asyncHandler(async (req, res) => {
    const created = await crearReglaNegocio(req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "REGLA_IA_CREAR",
      entidad: "regla_negocio",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `[${created.tipo}] ${created.termino} -> ${created.correccion}`,
    });
    res.status(201).json(created);
  })
);

reglasRouter.patch(
  "/api/reglas-negocio/:id",
  validateRequest({
    params: reglaIdParamSchema,
    body: actualizarReglaBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const updated = await actualizarReglaNegocio(id, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "REGLA_IA_EDITAR",
      entidad: "regla_negocio",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `[${updated.tipo}] ${updated.termino} (activa=${updated.activa})`,
    });
    res.json(updated);
  })
);

reglasRouter.delete(
  "/api/reglas-negocio/:id",
  validateRequest({ params: reglaIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarReglaNegocio(id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "REGLA_IA_ELIMINAR",
      entidad: "regla_negocio",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica regla IA #${id}`,
    });
    res.json({ ok: true });
  })
);
