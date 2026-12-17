# Contratos de la API REST — `ferrobot-back`

> Referencia exacta de los endpoints implementados y testeados en `/home/francisco/ferrobot-back`.  
> **Nota clave:** Todas las operaciones de venta y medios de pago son **100% de registro interno de mostrador** (sin pasarelas de pago externas ni AFIP).

## Convenciones Generales

- **Base URL local:** `http://localhost:3000` (o `http://127.0.0.1:3000`, usando el mismo `hostname` que el frontend para compatibilidad `SameSite=Lax`).
- **Autenticación en navegador (SPA):** cookie `HttpOnly` `ferrobot_session` enviando siempre `credentials: 'include'` en `fetch`. No almacenar JWT en `localStorage` ni `sessionStorage`. (El backend también acepta `Authorization: Bearer <token>` para scripts/tests).
- **CSRF y Caché:** en mutaciones con cookie se valida `Origin`/`Referer` contra `CORS_ORIGINS`. Toda ruta `/api/*` responde con `Cache-Control: no-store`.
- **Formato de error estándar:** `{ "error": "Mensaje en español", "code": "ERROR_CODE", "details"?: [...] }`.

---

## 1. Salud del Servicio

| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| `GET` | `/health` | Público | `{ ok: true, db: "connected", cached_vectors: number }` |

---

## 2. Autenticación y Cuenta Propia

| Método | Ruta | Acceso | Body / Query | Respuesta |
|---|---|---|---|---|
| `POST` | `/api/auth/login` | Público (rate-limit IP + cuenta) | `{ identifier, password }` *(acepta `username` o `email`)* | `200` `{ token, expiresIn, user: { id, name, username, email, role } }` + `Set-Cookie: ferrobot_session` |
| `POST` | `/api/auth/logout` | Público | — | `200` `{ ok: true }` *(revoca `jti` y limpia cookie)* |
| `GET` | `/api/auth/me` | Autenticado | — | `200` `{ user: { id, name, username, email, role } }` |
| `POST` | `/api/auth/change-password` | Autenticado | `{ currentPassword, newPassword }` *(mín. 8 chars, letras + números)* | `200` `{ ok: true }` *(revoca sesiones previas)* |
| `POST` | `/api/auth/reset-password` | Público (rate-limit) | `{ token, newPassword }` *(código temporal de 1 uso generado por ADMIN)* | `200` `{ ok: true }` (`400` si expiró o ya se usó) |

---

## 3. Usuarios (`ADMIN`)

| Método | Ruta | Body / Query | Respuesta |
|---|---|---|---|
| `GET` | `/api/usuarios` | `?rol=ADMIN\|VENDEDOR&activo=true\|false` | `Array<{ id, name, username, email, role, active, createdAt, updatedAt }>` |
| `POST` | `/api/usuarios` | `{ nombre, username, email, password, rol: "ADMIN"\|"VENDEDOR" }` | `201` `UsuarioDto` |
| `PATCH` | `/api/usuarios/:id` | `{ nombre?, email?, rol?, activo? }` *(no permite desactivarse ni quitarse `ADMIN` propio)* | `200` `UsuarioDto` |
| `PATCH` | `/api/usuarios/:id/password` | `{ newPassword }` | `200` `{ ok: true }` |
| `POST` | `/api/usuarios/:id/reset-token` | — | `201` `{ userId, username, resetToken, expiresInMinutes: 30, expiresAt }` |

---

## 4. Catálogo, Categorías, Marcas, Productos y Variantes

> **Regla `D-28` aplicada en servidor:** cuando `req.user.rol !== "ADMIN"`, los campos `cost` (en variantes) y `provider` (en productos) **se omiten** de la respuesta y nunca se devuelven ítems inactivos. Al crear/editar productos o variantes, el backend sincroniza automáticamente el embedding en `base_conocimiento` en segundo plano.

| Método | Ruta | Acceso | Body / Query | Respuesta |
|---|---|---|---|---|
| `GET` | `/api/catalogo` | Auth | `?q=&categoryId=&brandId=&stockState=ok\|low\|out&includeInactive=true` | `{ categories: CategoryDto[], brands: BrandDto[], products: ProductDto[] }` |
| `GET` | `/api/categorias` | Auth | `?includeInactive=true` *(solo ADMIN)* | `CategoryDto[]` (`{ id, name, description, active }`) |
| `POST` | `/api/categorias` | `ADMIN` | `{ name, description? }` | `201` `CategoryDto` |
| `PATCH` | `/api/categorias/:id` | `ADMIN` | `{ name?, description?, active? }` | `200` `CategoryDto` |
| `DELETE` | `/api/categorias/:id` | `ADMIN` | — *(baja lógica `active=false`)* | `200` `{ ok: true }` |
| `GET` | `/api/marcas` | Auth | `?includeInactive=true` *(solo ADMIN)* | `BrandDto[]` (`{ id, name, active }`) |
| `POST` | `/api/marcas` | `ADMIN` | `{ name }` | `201` `BrandDto` |
| `PATCH` | `/api/marcas/:id` | `ADMIN` | `{ name?, active? }` | `200` `BrandDto` |
| `DELETE` | `/api/marcas/:id` | `ADMIN` | — *(baja lógica)* | `200` `{ ok: true }` |
| `GET` | `/api/productos` | Auth | Mismos filtros que `/api/catalogo` | `ProductDto[]` |
| `GET` | `/api/productos/:id` | Auth | — | `ProductDto` |
| `POST` | `/api/productos` | `ADMIN` | `{ code, name, categoryId, brandId, providerId, kind?: "measure"\|"option", description?, aiDescription?, tags?, image?, variants?: CrearVarianteBody[] }` | `201` `ProductDto` |
| `PATCH` | `/api/productos/:id` | `ADMIN` | Campos opcionales de producto + `active?` | `200` `ProductDto` |
| `DELETE` | `/api/productos/:id` | `ADMIN` | — *(baja lógica)* | `200` `{ ok: true }` |
| `POST` | `/api/productos/:id/variantes` | `ADMIN` | `{ sku, label, order?, price, cost, stock?, minStock?, location?, tagsExtra? }` | `201` `VariantDto` |
| `GET` | `/api/variantes/:id` | Auth | — | `VariantDto` (`404` si inactiva para `VENDEDOR`) |
| `PATCH` | `/api/variantes/:id` | `ADMIN` | `{ sku?, label?, order?, price?, cost?, minStock?, location?, tagsExtra?, active? }` | `200` `VariantDto` |
| `DELETE` | `/api/variantes/:id` | `ADMIN` | — *(baja lógica)* | `200` `{ ok: true }` |

> Nota `image`: solo rutas locales relativas válidas (`.png`, `.jpg`, `.jpeg`, `.webp`), sin `..` ni URLs/scripts.

---

## 5. Proveedores (`ADMIN`)

| Método | Ruta | Body / Query | Respuesta |
|---|---|---|---|
| `GET` | `/api/proveedores` | `?q=&includeInactive=true` | `ProveedorDto[]` (`{ id, razonSocial, cuit, telefono, email, direccion, active, createdAt, updatedAt }`) |
| `GET` | `/api/proveedores/:id` | — | `ProveedorDto` |
| `POST` | `/api/proveedores` | `{ razonSocial, cuit, telefono?, email?, direccion? }` *(CUIT `XX-XXXXXXXX-X` u 11 dígitos)* | `201` `ProveedorDto` |
| `PATCH` | `/api/proveedores/:id` | Campos opcionales + `active?` | `200` `ProveedorDto` |
| `DELETE` | `/api/proveedores/:id` | — *(baja lógica)* | `200` `{ ok: true }` |

---

## 6. Ventas POS — Registro Interno y Comprobante No Fiscal

> **Sin APIs de pago externas ni AFIP.** El servidor ignora cualquier total enviado por el cliente, bloquea filas con `SELECT ... FOR UPDATE`, valida stock, aplica las reglas internas de caja, descuenta stock, registra `movimientos_stock`, evalúa `alertas_stock` y emite el número de remito interno `REM-XXXXXX`.

| Método | Ruta | Acceso | Body / Query | Respuesta |
|---|---|---|---|---|
| `GET` | `/api/ventas/medios-pago` | Auth | — | `{ efectivo: { discountPct: 10, supportsChange: true }, transferencia: { adjustmentPct: 0 }, tarjeta: { installments: [{ count: 1, surchargePct: 0 }, { count: 3, surchargePct: 10 }, { count: 6, surchargePct: 20 }] } }` |
| `POST` | `/api/ventas/cotizar` | Auth | `{ payment: "efectivo"\|"transferencia"\|"tarjeta", installments?: 1\|3\|6, amountReceived?: number, items: [{ variantId, qty }] }` | `{ lines, pricing: { payment, subtotalBase, adjustmentPct, adjustmentAmount, total, installments, installmentAmount, amountReceived, change }, comparativa: { subtotalBase, efectivo, transferencia, tarjeta1, tarjeta3, tarjeta6 } }` |
| `POST` | `/api/ventas` | Auth | `{ payment, installments?, amountReceived?, items: [{ variantId, qty }], notes? }` | `201` `{ id, number: "REM-XXXXXX", at, payment, status: "CONFIRMADA", total, notes, seller: { id, name }, lines, pricing }` |
| `GET` | `/api/ventas` | Auth | `?from=YYYY-MM-DD&to=YYYY-MM-DD&estado=CONFIRMADA\|ANULADA&formaPago=&usuarioId=&page=&limit=` | `{ items: SaleSummaryDto[], pagination: { page, limit, total } }` *(VENDEDOR solo ve las suyas)* |
| `GET` | `/api/ventas/:id` | Auth | — | `SaleDto` (`403` BOLA si `VENDEDOR` consulta venta ajena) |
| `POST` | `/api/ventas/:id/anular` | `ADMIN` | — | `200` `SaleDto` (`status: "ANULADA"`, reintegra stock y registra `INGRESO`) |
| `GET` | `/api/ventas/cierre-caja` | Auth | `?date=YYYY-MM-DD` o `?from=YYYY-MM-DD&to=YYYY-MM-DD` | `{ from, to, cantidadConfirmadas, totalConfirmado, cantidadAnuladas, totalAnulado, porFormaPago: { efectivo, transferencia, tarjeta }, porVendedor? }` *(`porVendedor` solo `ADMIN`)* |

---

## 7. Stock y Alertas (`ADMIN`)

| Método | Ruta | Body / Query | Respuesta |
|---|---|---|---|
| `GET` | `/api/stock/movimientos` | `?varianteId=&tipo=INGRESO\|EGRESO\|AJUSTE&from=&to=&page=&limit=` | `{ items: MovimientoStockDto[], pagination }` |
| `POST` | `/api/stock/movimientos` | `INGRESO`/`EGRESO`: `{ variantId, type, qty, reason }` · `AJUSTE`: `{ variantId, type: "AJUSTE", newStock, reason }` | `201` `MovimientoStockDto` *(actualiza stock y sincroniza `alertas_stock` en transacción)* |
| `GET` | `/api/alertas` | `?estado=PENDIENTE\|ATENDIDA` | `AlertaStockDto[]` |
| `PATCH` | `/api/alertas/:id/atender` | — | `200` `AlertaStockDto` |

---

## 8. Dashboard y 3 Reportes Oficiales (`ADMIN`)

| Método | Ruta | Query | Respuesta |
|---|---|---|---|
| `GET` | `/api/dashboard` | — | `{ ventasHoy, recaudacionHoy, ventasMes, recaudacionMes, alertasPendientes, variantesSinStock, variantesBajoMinimo, valorInventarioCosto, valorInventarioVenta }` |
| `GET` | `/api/reportes/ventas` | `?from=&to=&formaPago=&format=json\|csv\|xls` | JSON `{ resumen, items }`, CSV (`text/csv`) o Excel con logo (`application/vnd.ms-excel`) |
| `GET` | `/api/reportes/reposicion` | `?proveedorId=&format=json\|csv\|xls` | JSON `{ resumen, items }`, CSV o Excel con logo |
| `GET` | `/api/reportes/inventario-valorado` | `?categoriaId=&format=json\|csv\|xls` | JSON `{ resumen, items }`, CSV o Excel con logo |

---

## 9. Backups, Auditoría, Comunicados, Reglas IA, Asistente y Ayuda

| Módulo | Método y Ruta | Acceso | Detalle |
|---|---|---|---|
| Backups | `GET /api/backups` | `ADMIN` | Lista `{ filename, format: "json"\|"sql"\|"enc", encrypted, sizeBytes, createdAt }` |
| Backups | `POST /api/backups?format=json\|sql\|enc` | `ADMIN` | `201` Respaldo de BD + configuración operativa (sin secretos); `.enc` usa AES-256-GCM |
| Backups | `GET /api/backups/:filename/download` | `ADMIN` | Descarga segura (validación anti Path Traversal) |
| Backups | `POST /api/backups/:filename/restore` | `ADMIN` | Body `{ confirm: "RESTAURAR" }` · Restaura `.json` o `.enc` en transacción e invalida caché IA |
| Backups | `DELETE /api/backups/:filename` | `ADMIN` | `200` `{ ok: true }` |
| Auditoría | `GET /api/auditoria` | `ADMIN` | `?accion=&entidad=&resultado=OK\|ERROR\|DENEGADO&usuarioId=&from=&to=&page=&limit=&format=json\|csv` |
| Auditoría | `GET /api/auditoria/resumen` | `ADMIN` | `{ ultimas24h: { loginsExitosos, loginsFallidos, accesosDenegados, ventasRegistradas, ventasAnuladas, ajustesStock, ventasFueraHorario }, alertasSeguridad, ultimosEventos }` |
| Comunicados | `GET /api/notificaciones/mias` | Auth | `?soloNoLeidas=true` → `{ noLeidas, items }` |
| Comunicados | `POST /api/notificaciones/:id/leer` | Auth | `200` `{ ok: true }` *(control BOLA: `403` si es comunicado privado de otro usuario)* |
| Comunicados | `POST /api/notificaciones` | `ADMIN` | `{ titulo, mensaje, prioridad?: "INFO"\|"AVISO"\|"URGENTE", destinatarioId?: number\|null, expiraEn?: "YYYY-MM-DD" }` |
| Comunicados | `GET /api/notificaciones/enviadas` | `ADMIN` | `NotificacionEnviadaDto[]` *(con `lecturasCount`)* |
| Comunicados | `DELETE /api/notificaciones/:id` | `ADMIN` | `200` `{ ok: true }` |
| Reglas IA | `GET/POST/PATCH/DELETE /api/reglas-negocio` | `ADMIN` | `{ tipo: "SINONIMO"\|"JERGA"\|"REGLA", termino, correccion, activa? }` |
| Asistente IA | `POST /api/chat` | Auth (rate-limit IA) | Body `{ mensaje, topK? }` → `{ pregunta, respuesta, modo, guardrail_activado, productos }` (`503` si Ollama cae) |
| Asistente IA | `GET /api/assistant/status` | Auth | `{ provider: "groq"\|"ollama"\|"offline", groq_configured, groq_in_cooldown, ollama_reachable, groq_model, ollama_model, embed_model, cached_vectors }` |
| Asistente IA | `GET /api/variantes` | Auth | Variantes activas desde `v_ia_catalogo_mostrador` |
| Asistente IA | `POST /api/cache/refresh` | `ADMIN` | `{ ok: true, cached_vectors }` |
| Ayuda | `GET /api/ayuda` | Auth | `{ rol, sistema, atajosTeclado, mediosPago, asistenteIA, secciones }` *(filtrado por rol)* |
