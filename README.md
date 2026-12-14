# ferrobot-back

API REST del sistema de gestión de inventario, Punto de Venta (POS) y asistente de IA (Groq con fallback a Ollama local) para ferretería, alineada al frontend `ferrobot`.

## Requisitos y arranque rápido

1. Levantar la base de datos MySQL 9 siguiendo `obtener_db/Instrucciones copia y creacion de contenedor.md`.
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Configurar variables de entorno tomando como base `.env.example`:
   - `DB_*`, `JWT_SECRET` (mínimo 32 caracteres en producción), `CORS_ORIGINS`, `GROQ_API_KEY`, `OLLAMA_*`.
4. Reemplazar los hashes placeholder del dump inicial por contraseñas reales de desarrollo:
   ```bash
   npm run seed:users
   ```
   *(Por defecto asigna `Admin1234!` a `admin` y `Vendedor1234!` a `fran`, `guille` y `pedro`; configurable vía `SEED_ADMIN_PASSWORD` y `SEED_VENDEDOR_PASSWORD`.)*
5. Opcional (para RAG vectorial):
   ```bash
   npm run seed
   ```
6. Ejecutar en desarrollo o producción:
   ```bash
   npm run dev
   npm run typecheck
   npm run build && npm start
   ```

## Seguridad implementada

- **Autenticación JWT (`HS256`) + cookie `HttpOnly`**: soporta `Authorization: Bearer <token>` y cookie `ferrobot_session` (`SameSite=Lax`, `Secure` en producción). Verifica en BD que el usuario siga activo (`activo = 1`).
- **RBAC estricto en servidor (`ADMIN` vs `VENDEDOR`)**:
  - `VENDEDOR` nunca recibe `costo` ni `margen` en `/api/catalogo`, `/api/productos` o `/api/variantes/:id` (D-28).
  - `VENDEDOR` solo lista/consulta sus propias ventas en `/api/ventas`.
  - Administración de catálogo, stock, proveedores, alertas, usuarios, reportes, backups y reglas de negocio restringida a `ADMIN`.
- **Integridad transaccional en POS (`POST /api/ventas`)**: recalcula precios y totales desde MySQL, bloquea filas con `SELECT ... FOR UPDATE`, valida stock suficiente, descuenta existencias, registra `movimientos_stock` y dispara `alertas_stock` dentro de la misma transacción.
- **Rate limiting**:
  - Global `/api/*`, estricto en `/api/auth/login`, dedicado por usuario/IP en `/api/chat`, y cuota interna + cooldown automático en llamadas a **Groq** con fallback transparente a **Ollama**.
- **Validación y cabeceras**: esquemas Zod en body/params/query, `helmet`, `CORS` por allowlist explícita (`CORS_ORIGINS`), límite de body JSON y sanitización anti-CSV injection en exportaciones.

## Endpoints principales

| Módulo | Ruta | Acceso | Descripción |
|---|---|---|---|
| Salud | `GET /health` | Público | Estado de BD y caché vectorial |
| Auth | `POST /api/auth/login` | Público (rate-limited) | Login por username o email |
| Auth | `POST /api/auth/logout` | Público | Cierra cookie de sesión |
| Auth | `GET /api/auth/me` | Autenticado | Usuario actual |
| Auth | `POST /api/auth/change-password` | Autenticado | Cambio de contraseña propia |
| Usuarios | `GET/POST/PATCH /api/usuarios` | `ADMIN` | ABM de usuarios y reset de clave |
| Catálogo | `GET /api/catalogo` | Autenticado | Categorías, marcas, productos y variantes (sin `cost` para `VENDEDOR`) |
| Catálogo | `GET/POST/PATCH/DELETE /api/categorias`, `/api/marcas`, `/api/productos`, `/api/variantes` | Lectura auth / Escritura `ADMIN` | ABM con baja lógica |
| Proveedores | `GET/POST/PATCH/DELETE /api/proveedores` | `ADMIN` | Gestión de proveedores |
| Ventas POS | `GET /api/ventas/medios-pago`, `POST /api/ventas/cotizar` | Autenticado | Reglas y comparativa efectivo (10% OFF + vuelto), transferencia y tarjeta (1/3/6 cuotas) |
| Ventas POS | `GET /api/ventas/cierre-caja` | Autenticado | Arqueo por forma de pago (acotado al usuario para `VENDEDOR`, global con detalle por vendedor para `ADMIN`) |
| Ventas POS | `POST /api/ventas` | Autenticado | Cobro transaccional con remito interno `REM-XXXXXX` y cálculo en servidor |
| Ventas POS | `GET /api/ventas`, `GET /api/ventas/:id` | Autenticado | Historial (filtrado por usuario para `VENDEDOR`) |
| Ventas POS | `POST /api/ventas/:id/anular` | `ADMIN` | Anulación transaccional con reintegro de stock |
| Stock | `GET/POST /api/stock/movimientos` | `ADMIN` | Ingresos, egresos y ajustes |
| Alertas | `GET /api/alertas`, `PATCH /api/alertas/:id/atender` | `ADMIN` | Alertas de stock mínimo |
| Reportes | `GET /api/dashboard` | `ADMIN` | KPIs consolidados |
| Reportes | `GET /api/reportes/ventas`, `/reposicion`, `/inventario-valorado` | `ADMIN` | JSON o CSV (`?format=csv`) |
| Backups | `GET/POST /api/backups`, `GET /:filename/download`, `POST /:filename/restore`, `DELETE /:filename` | `ADMIN` | Respaldos lógicos JSON/SQL fuera de rutas públicas y restauración transaccional |
| Auditoría | `GET /api/auditoria`, `GET /api/auditoria/resumen` | `ADMIN` | Logs persistidos en MySQL (`auditoria_logs`): logins, accesos denegados, ventas, stock y backups (JSON o `?format=csv`) |
| Notificaciones | `POST /api/notificaciones`, `GET /enviadas`, `DELETE /:id` / `GET /mias`, `POST /:id/leer` | `ADMIN` / Autenticado | Comunicados internos globales o por empleado con confirmación de lectura y control BOLA |
| Reglas IA | `GET/POST/PATCH/DELETE /api/reglas-negocio` | `ADMIN` | Sinónimos, jerga y reglas |
| Asistente | `POST /api/chat`, `GET /api/assistant/status`, `GET /api/variantes`, `POST /api/cache/refresh` | Auth / `ADMIN` refresh | RAG Groq + Ollama |
