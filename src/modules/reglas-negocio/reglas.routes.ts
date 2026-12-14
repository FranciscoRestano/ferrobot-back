import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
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
    res.status(201).json(await crearReglaNegocio(req.body));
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
    res.json(await actualizarReglaNegocio(id, req.body));
  })
);

reglasRouter.delete(
  "/api/reglas-negocio/:id",
  validateRequest({ params: reglaIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarReglaNegocio(id);
    res.json({ ok: true });
  })
);
