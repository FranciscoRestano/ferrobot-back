import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../shared/async-handler";
import { registrarAuditoria } from "../auditoria";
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
    const created = await crearCategoria(req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "CATEGORIA_CREAR",
      entidad: "categoria",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta categoría ${created.name}`,
    });
    res.status(201).json(created);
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
    const updated = await actualizarCategoria(id, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "CATEGORIA_EDITAR",
      entidad: "categoria",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición categoría ${updated.name} (activa=${updated.active})`,
    });
    res.json(updated);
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
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "CATEGORIA_ELIMINAR",
      entidad: "categoria",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica categoría #${id}`,
    });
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
    const created = await crearMarca(req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "MARCA_CREAR",
      entidad: "marca",
      entidadId: created.id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta marca ${created.name}`,
    });
    res.status(201).json(created);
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
    const updated = await actualizarMarca(id, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "MARCA_EDITAR",
      entidad: "marca",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición marca ${updated.name} (activa=${updated.active})`,
    });
    res.json(updated);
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
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "MARCA_ELIMINAR",
      entidad: "marca",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica marca #${id}`,
    });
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
    const created = await crearProducto(req.body, req.user!.id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PRODUCTO_CREAR",
      entidad: "producto",
      entidadId: created.code,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta producto ${created.name} (${created.variants.length} variantes)`,
    });
    res.status(201).json(created);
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
    const updated = await actualizarProducto(id, req.body);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PRODUCTO_EDITAR",
      entidad: "producto",
      entidadId: updated.code,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición producto ${updated.name} (activo=${updated.active})`,
    });
    res.json(updated);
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
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "PRODUCTO_ELIMINAR",
      entidad: "producto",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica producto #${id}`,
    });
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
    const created = await crearVariante(id, req.body, req.user!.id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "VARIANTE_CREAR",
      entidad: "variante",
      entidadId: created.sku,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Alta variante ${created.label} en producto #${id} ($${created.price.toFixed(2)})`,
    });
    res.status(201).json(created);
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
    const updated = await actualizarVariante(id, req.body, req.user!.id);
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "VARIANTE_EDITAR",
      entidad: "variante",
      entidadId: updated.sku,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Edición variante ${updated.sku} (precio=$${updated.price.toFixed(2)}, min=${updated.minStock})`,
    });
    res.json(updated);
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
    void registrarAuditoria({
      usuarioId: req.user!.id,
      username: req.user!.username,
      rol: req.user!.rol,
      accion: "VARIANTE_ELIMINAR",
      entidad: "variante",
      entidadId: id,
      resultado: "OK",
      ip: req.ip ?? null,
      detalle: `Baja lógica variante #${id}`,
    });
    res.json({ ok: true });
  })
);
