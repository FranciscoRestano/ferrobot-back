# Mini Auditoría SAST — `ferrobot-back`

Fecha: 2026-12-14  
Alcance: código fuente completo en `src/`, configuración Express/JWT/CORS, consultas MySQL, manejo de archivos en `backups/` y dependencias (`npm audit`).

## 1. Controles verificados en verde (sin hallazgos críticos)

| Categoría | Resultado | Evidencia en código |
|---|---|---|
| **RCE / Command Injection** | **Limpio (0 ocurrencias)** | Sin `eval`, `new Function`, `vm`, ni `child_process` (`exec`/`spawn`/`execFile`). Los backups se generan por SQL parametrizado con `mysql2`. |
| **Inyección SQL (SQLi)** | **Limpio (0 ocurrencias)** | Todas las consultas de usuario usan placeholders `?` de `mysql2/promise`. La única interpolación en `backups.service.ts` usa una lista blanca estática (`BACKUP_TABLES`). |
| **Path Traversal (Backups)** | **Mitigado** | `backupFilenameParamSchema` restringe a `^backup-[0-9TZ-]+\.(json\|sql)$` y `resolveSafeBackupPath()` valida contención con `path.resolve` dentro de `env.backupsDir`. |
| **Exposición de secretos / costos (D-28)** | **Mitigado** | `password_hash` nunca se proyecta en respuestas; `costo` y datos de proveedor se omiten cuando `req.user.rol !== "ADMIN"`. |
| **BOLA en Ventas** | **Mitigado** | `VENDEDOR` solo lista sus propias ventas (`usuario_id = req.user.id`) y `GET /api/ventas/:id` rechaza con `403` si la venta pertenece a otro usuario. |
| **Integridad de cobro POS** | **Mitigado** | `POST /api/ventas` ignora totales/precios del cliente, bloquea filas con `SELECT ... FOR UPDATE`, valida stock y ejecuta descuento + `movimientos_stock` + `alertas_stock` en una transacción. |
| **CSV / Excel Injection** | **Mitigado** | `src/shared/csv.ts` prefija con `'` celdas que comienzan con `=`, `+`, `-`, `@`, `\t` o `\r`. |

## 2. Hallazgos detectados y remediados

1. **`trust proxy` habilitado incondicionalmente (`Medium`)**
   - *Riesgo*: Con `app.set("trust proxy", 1)` activo sin proxy inverso, un atacante podía falsificar `X-Forwarded-For` y evadir los rate limiters por IP.
   - *Fix*: Configurable vía `TRUST_PROXY` (`false` por defecto) en `src/config/env.ts` y `src/app.ts`.

2. **Ausencia de revocación de JWT y claims `iss`/`aud` (`Medium`)**
   - *Riesgo*: Un JWT válido seguía funcionando después de `/api/auth/logout`, cambio de contraseña o baja/cambio de rol de un usuario hasta expirar (`8h`).
   - *Fix*: Incorporación de `jti`, `iss`, `aud` en `auth.service.ts`, lista de revocación en memoria con limpieza automática (`revokeToken`, `revokeUserTokens`) en `src/middlewares/auth.ts`, y revocación inmediata en logout, cambio/reset de clave y baja/cambio de rol.

3. **Protección CSRF explícita para autenticación vía cookie `HttpOnly` (`Medium`)**
   - *Riesgo*: En requests mutantes (`POST`/`PUT`/`PATCH`/`DELETE`) autenticados únicamente por cookie `ferrobot_session`, la defensa dependía solo de `SameSite=Lax`.
   - *Fix*: En `requireAuth` (`src/middlewares/auth.ts`), toda mutación autenticada por cookie exige `Origin`/`Referer` perteneciente a `env.corsOrigins` (`403` si no coincide).

4. **Validación laxa en ruta `image` de productos (`Low`)**
   - *Riesgo*: Permitía esquemas como `javascript:...` o `data:...` o `.svg` con scripts si el frontend llegara a renderizar el valor sin sanitizar.
   - *Fix*: `localImageSchema` en `src/modules/catalogo/catalogo.schemas.ts` restringe a rutas locales relativas con extensión `.png`, `.jpg`, `.jpeg` o `.webp`.

5. **Fuga de variante por ID cuando producto/categoría/marca padre está inactivo (`Low`)**
   - *Riesgo*: `GET /api/variantes/:id` solo validaba `v.activo === 1` pero no el estado activo del producto/categoría/marca padre.
   - *Fix*: `obtenerVariantePorIdRepo` y `obtenerVariantePorId` ahora verifican el estado activo completo para roles no administradores.

6. **Endurecimiento adicional aplicado (2026-12-16)**
   - **Anti-caché en mostrador compartido**: `Cache-Control: no-store` + `etag: false` en `/api/*` para impedir que datos `ADMIN` (como costos) queden en caché HTTP del navegador compartido.
   - **Timeouts HTTP acotados**: `headersTimeout` (15 s), `keepAliveTimeout` (5 s) y `requestTimeout` (130 s) en `src/server.ts`.
   - **Anti fuerza bruta por cuenta + recuperación de clave segura**: bloqueo temporal por `identifier` complementario al rate limit por IP, y tokens de recuperación de un solo uso con expiración (30 min, almacenados como `SHA-256` en `password_reset_tokens` y consumidos con bloqueo `FOR UPDATE`).
   - **Backups cifrados (AES-256-GCM) y con configuración**: soporte `?format=enc` con derivación `scrypt` + `AES-256-GCM` y restauración transaccional verificada por authTag; `.gitignore` corregido (`/backups/` + `!/database/*.sql`) para versionar `src/modules/backups/` y `/database/`.
   - **Auditoría completa y detección de actividad anómala**: trazabilidad extendida a catálogo, proveedores, alertas y reglas IA, y alertas automáticas en `/api/auditoria/resumen` (logins fallidos reiterados, accesos 403, ventas fuera de horario comercial y ajustes manuales de stock).
   - **Exportación Excel con logo segura**: `src/shared/excel.ts` combina neutralización de Formula Injection con escape HTML estricto.

## 3. Dependencias (`npm audit --omit=dev`)

- Se detectó 1 aviso `high` en `zod < 4.6.6` (`GHSA-mrhx-c7xc-m3w5`: consumo excesivo de memoria con colecciones muy grandes).
- **Mitigación aplicada**: límite global de body JSON en `1mb` (`env.jsonBodyLimit`) y cotas explícitas `.max()` en todos los arrays y strings de los esquemas Zod (`items.max(100)`, `variants.max(50)`, `mensaje.max(500)`). Upgrade a `zod@4.x` queda como mejora planificada.
