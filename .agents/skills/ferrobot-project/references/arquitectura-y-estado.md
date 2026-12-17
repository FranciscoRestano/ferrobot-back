# Arquitectura Actual, Seguridad y Mapa de Código (`ferrobot-back` + `ferrobot`)

> Estado verificado al **16/12/2026** sobre los dos repositorios independientes: `/home/francisco/ferrobot-back` y `/home/francisco/ferrobot`.

---

## 1. Backend (`/home/francisco/ferrobot-back`) — Estado: 100% Operativo

Stack: **Node.js + Express 4 + TypeScript 5.7 + `mysql2/promise` + Zod + `helmet` + `bcryptjs` + `jsonwebtoken` + `express-rate-limit`**.

### Estructura Modular (`src/`)

| Ruta | Responsabilidad |
|---|---|
| `src/config/env.ts` | Carga única de `.env`, validación de `JWT_SECRET`, `CORS_ORIGINS`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `BACKUP_ENCRYPTION_KEY`, `BUSINESS_HOURS_*`, reglas internas de pagos y límites de tasa. |
| `src/db/pool.ts` | Pool InnoDB (`utf8mb4`, `allowPublicKeyRetrieval` configurable para MySQL 9) + helper `withTransaction()`. |
| `src/app.ts`, `src/server.ts` | Helmet (CSP estricta, `nosniff`, `no-referrer`), CORS por allowlist con credenciales, `Cache-Control: no-store` en `/api/*`, `etag: false`, timeouts HTTP (`headersTimeout`, `requestTimeout`, `keepAliveTimeout`), bootstrap de tablas auxiliares y precarga vectorial. |
| `src/middlewares/` | `auth.ts` (JWT `HS256` + cookie `HttpOnly` + revocación `jti`/usuario + CSRF por `Origin` + verificación en BD `activo = 1` + `requireRole` auditado), `rate-limit.ts` (global, login e IA), `validate-request.ts` (Zod), `error-handler.ts`, `request-logger.ts`. |
| `src/modules/auth/` | Login (con `DUMMY_BCRYPT_HASH` anti-enumeración y bloqueo temporal anti fuerza bruta por cuenta), logout con revocación, `/me`, cambio de clave, tokens de reseteo de 1 uso (SHA-256, 30 min) y `auth.seed.ts`. |
| `src/modules/usuarios/` | ABM de usuarios, reset directo y generación de tokens de recuperación temporal (`ADMIN`). |
| `src/modules/catalogo/` | Categorías, marcas, productos y variantes con baja lógica, filtrado `D-28` (oculta `cost` y `provider` a `VENDEDOR`) y sincronización automática de embeddings en `base_conocimiento`. |
| `src/modules/proveedores/` | ABM de proveedores con validación de CUIT y baja lógica (`ADMIN`). |
| `src/modules/ventas/` | Motor interno de cálculo de pagos (`ventas.pricing.ts`: 10% OFF efectivo + vuelto, transferencia, tarjeta 1/3/6 cuotas), cobro ACID (`SELECT ... FOR UPDATE`, remito `REM-XXXXXX`, descuento stock, `movimientos_stock`, `alertas_stock`), historial con control BOLA, anulación con reintegro y arqueo `cierre-caja`. **Sin APIs de pago externas.** |
| `src/modules/stock/` y `alertas/` | Movimientos manuales (`INGRESO`, `EGRESO`, `AJUSTE`) anti stock negativo y gestión de alertas de stock mínimo. |
| `src/modules/reportes/` | KPIs de `/api/dashboard` + 3 reportes oficiales exportables a JSON, CSV (`src/shared/csv.ts`) y Excel con emblema Nonio (`src/shared/excel.ts`) con protección anti-Formula Injection y escape HTML. |
| `src/modules/backups/` | Respaldos en `/backups` (fuera de rutas públicas) en formato `.json`, `.sql` y cifrado AES-256-GCM `.enc` (BD + configuración operativa sin secretos) + restauración transaccional. |
| `src/modules/auditoria/` | Logs persistidos en `auditoria_logs` para todas las mutaciones y eventos de seguridad + resumen 24 h con `alertasSeguridad` (logins fallidos, 403, ventas fuera de horario, ajustes de stock). |
| `src/modules/notificaciones/` | Comunicados internos globales o individuales con confirmación de lectura y control BOLA. |
| `src/modules/reglas-negocio/` | ABM de sinónimos, jerga y reglas de mostrador (`ADMIN`). |
| `src/modules/ferreteria-agent/` | Asistente RAG: caché vectorial en memoria (79 vectores de `v_ia_catalogo_mostrador` + `base_conocimiento`), embeddings locales vía Ollama (`nomic-embed-text`), estrategia **Groq (`openai/gpt-oss-20b`) -> fallback automático Ollama local (`qwen2.5:3b`)**, guardrails anti fuga de costos/credenciales/SQLi, y respuesta `503` controlada si el motor local cae. |
| `src/modules/ayuda/` | Guía funcional y atajos de teclado (`GET /api/ayuda`) filtrados según rol. |
| `tests/security-and-api.test.ts` | Suite automatizada de **15 tests de integración y seguridad** contra MySQL 9 + IA real (`15/15` en verde). |

### Base de Datos MySQL 9.7.4 (`ferreteria_pos`)

- **12 tablas de negocio** (`database/ferreteria_pos_init.sql`): `usuarios`, `categorias`, `marcas`, `proveedores`, `productos`, `variantes` (`CHECK stock_actual >= 0`), `ventas`, `detalle_venta` (`precio_unitario` congelado), `movimientos_stock`, `alertas_stock`, `reglas_de_negocio`, `base_conocimiento` (`VECTOR` con 79 embeddings).
- **Vista segura IA:** `v_ia_catalogo_mostrador` (expone solo catálogo activo público; excluye `usuarios`, `costo`, `ventas`, `proveedores`).
- **4 tablas de soporte y seguridad** (creadas automáticamente al iniciar el servidor y versionadas en `database/`): `auditoria_logs` (`02_auditoria_logs.sql`), `notificaciones_internas` y `notificaciones_lecturas` (`03_notificaciones.sql`), `password_reset_tokens` (`04_password_reset_tokens.sql`).

---

## 2. Frontend (`/home/francisco/ferrobot`) — Estado: 100% Integrado

Stack: **Vite 8.3 + React 19.3 + TypeScript 6.0 + CSS Modules** (cero dependencias externas de UI ni router, `D-06`). Dirección visual: **Nonio** (`DESIGN.md`).

### Pantallas y Módulos Operativos (`src/`)

| Archivo | Responsabilidad |
|---|---|
| `src/lib/api.ts` | Cliente HTTP tipado para 100% de endpoints de `ferrobot-back` (`credentials: 'include'` vía cookie `HttpOnly`, descarga autenticada por `Blob` para `.xls`/`.csv`/backups). |
| `src/components/LoginGate.tsx`, `src/components/AccountModals.tsx` | Login limpio sin contraseñas expuestas + recuperación por código temporal (30 min, 1 uso), bandeja de comunicados internos y cambio de contraseña propia. |
| `src/components/AppShell.tsx`, `src/App.tsx` | Navegación por rol (`POS`, `CAJA`, `IA`, `AYU` para todos; `CAT`, `INV`, `REP`, `SIS` exclusivos de `ADMIN`), atajos `F1`/`F5`, badge de avisos no leídos. |
| `src/views/PosView.tsx`, `src/components/ReceiptSheet.tsx` | Catálogo real de MySQL, escala Nonio, cálculo interno de efectivo (descuento y vuelto), transferencia y tarjeta (1/3/6 cuotas internas), y comprobante interno imprimible `REM-XXXXXX`. |
| `src/components/FerrobotPanel.tsx`, `src/lib/useFerrobot.ts` | Panel no modal `role="log"` conectado a `/api/chat` y `/api/assistant/status` (`Groq` / `Ollama local`) con acción `"Ver en el catálogo"`. |
| `src/views/CajaView.tsx` | Arqueo/cierre de caja por rol, historial paginado de remitos, reimpresión en `ReceiptSheet` y anulación transaccional (`ADMIN`). |
| `src/views/CatalogoView.tsx` | ABM de productos, variantes (con costo y margen `ADMIN`), categorías, marcas, reglas IA y refresco de caché vectorial. |
| `src/views/InventarioView.tsx` | Movimientos de stock (`INGRESO`/`EGRESO`/`AJUSTE`), alertas de stock mínimo y ABM de proveedores. |
| `src/views/ReportesView.tsx` | Dashboard KPIs + los 3 reportes oficiales con vista previa y exportación directa Excel con logo (`.xls`) y CSV. |
| `src/views/SistemaView.tsx` | Backups (`.enc` AES-256-GCM / `.json` / `.sql`) + restore confirmado, ABM usuarios + código temporal 30 min, comunicados enviados y auditoría con alertas de actividad anómala. |
| `src/views/AyudaView.tsx` | Guía funcional integrada consumiendo `GET /api/ayuda`. |
| `src/styles/admin.module.css` | Primitivas visuales Nonio compartidas (bordes de 1 px, sin sombras, cifras tabulares). |

### Pendiente final antes de entregar
1. Pruebas E2E (Playwright) + validar `.xls` en Microsoft Excel (Windows) + simulacro 100% sin Wi-Fi.
2. Dockerización separada (`ferrobot` Nginx + `ferrobot-back` Node + `mysql:9.7.4` + `ollama`) y subida al Git institucional de la cátedra.
