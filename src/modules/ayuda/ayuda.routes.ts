import { Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { obtenerAyudaFuncional } from "./ayuda.service";

export const ayudaRouter = Router();

ayudaRouter.get("/api/ayuda", requireAuth, (req, res) => {
  res.json(obtenerAyudaFuncional(req.user!.rol));
});
