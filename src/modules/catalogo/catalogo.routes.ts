import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import {
  actualizarCategoriaBodySchema,
  actualizarMarcaBodySchema,
  actualizarProductoBodySchema,
  actualizarVarianteBodySchema,
  catalogoQuerySchema,
  crearCategoriaBodySchema,
  crearMarcaBodySchema,
  crearProductoBodySchema,
  crearVarianteBodySchema,
  idParamSchema,
  simpleListQuerySchema,
} from "./catalogo.schemas";
import {
  actualizarCategoria,
  actualizarMarca,
  actualizarProducto,
  actualizarVariante,
  crearCategoria,
  crearMarca,
  crearProducto,
  crearVariante,
  eliminarCategoria,
  eliminarMarca,
  eliminarProducto,
  eliminarVariante,
  listarCategorias,
  listarMarcas,
  listarProductos,
  obtenerCatalogoCompleto,
  obtenerProductoPorId,
  obtenerVariantePorId,
} from "./catalogo.service";

export const catalogoRouter = Router();

// Catálogo consolidado para el POS y la vista de Inventario
catalogoRouter.get(
  "/api/catalogo",
  requireAuth,
  validateRequest({ query: catalogoQuerySchema }),
  asyncHandler(async (req, res) => {
    const isAdmin = req.user?.rol === "ADMIN";
    const data = await obtenerCatalogoCompleto(req.query as never, isAdmin);
    res.json(data);
  })
);

// Categorías
catalogoRouter.get(
  "/api/categorias",
  requireAuth,
  validateRequest({ query: simpleListQuerySchema }),
  asyncHandler(async (req, res) => {
    const includeInactive =
      req.query.includeInactive === "1" || req.query.includeInactive === "true";
    res.json(await listarCategorias(includeInactive, req.user?.rol === "ADMIN"));
  })
);

catalogoRouter.post(
  "/api/categorias",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ body: crearCategoriaBodySchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await crearCategoria(req.body));
  })
);

catalogoRouter.patch(
  "/api/categorias/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({
    params: idParamSchema,
    body: actualizarCategoriaBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await actualizarCategoria(id, req.body));
  })
);

catalogoRouter.delete(
  "/api/categorias/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarCategoria(id);
    res.json({ ok: true });
  })
);

// Marcas
catalogoRouter.get(
  "/api/marcas",
  requireAuth,
  validateRequest({ query: simpleListQuerySchema }),
  asyncHandler(async (req, res) => {
    const includeInactive =
      req.query.includeInactive === "1" || req.query.includeInactive === "true";
    res.json(await listarMarcas(includeInactive, req.user?.rol === "ADMIN"));
  })
);

catalogoRouter.post(
  "/api/marcas",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ body: crearMarcaBodySchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await crearMarca(req.body));
  })
);

catalogoRouter.patch(
  "/api/marcas/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({
    params: idParamSchema,
    body: actualizarMarcaBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await actualizarMarca(id, req.body));
  })
);

catalogoRouter.delete(
  "/api/marcas/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarMarca(id);
    res.json({ ok: true });
  })
);

// Productos
catalogoRouter.get(
  "/api/productos",
  requireAuth,
  validateRequest({ query: catalogoQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await listarProductos(req.query as never, req.user?.rol === "ADMIN")
    );
  })
);

catalogoRouter.get(
  "/api/productos/:id",
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await obtenerProductoPorId(id, req.user?.rol === "ADMIN"));
  })
);

catalogoRouter.post(
  "/api/productos",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ body: crearProductoBodySchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await crearProducto(req.body, req.user!.id));
  })
);

catalogoRouter.patch(
  "/api/productos/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({
    params: idParamSchema,
    body: actualizarProductoBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await actualizarProducto(id, req.body));
  })
);

catalogoRouter.delete(
  "/api/productos/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarProducto(id);
    res.json({ ok: true });
  })
);

// Variantes
catalogoRouter.post(
  "/api/productos/:id/variantes",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({
    params: idParamSchema,
    body: crearVarianteBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.status(201).json(await crearVariante(id, req.body, req.user!.id));
  })
);

catalogoRouter.get(
  "/api/variantes/:id",
  requireAuth,
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await obtenerVariantePorId(id, req.user?.rol === "ADMIN"));
  })
);

catalogoRouter.patch(
  "/api/variantes/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({
    params: idParamSchema,
    body: actualizarVarianteBodySchema,
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    res.json(await actualizarVariante(id, req.body, req.user!.id));
  })
);

catalogoRouter.delete(
  "/api/variantes/:id",
  requireAuth,
  requireRole("ADMIN"),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await eliminarVariante(id);
    res.json({ ok: true });
  })
);
