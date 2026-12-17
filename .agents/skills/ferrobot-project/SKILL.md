---
name: ferrobot-project
description: >-
  Complete domain, architecture, backend API contracts, MySQL 9 schema, hybrid Groq/Ollama
  RAG assistant (qwen2.5:3b + nomic-embed-text), Nonio UI contract, and UADER academic
  evaluation rubric for the Ferretería POS / Ferrobot project. Activate whenever working on
  either repository (`ferrobot-back` or `ferrobot`) for backend endpoints, security, database,
  AI assistant, React/Vite frontend screens, reports, backups, E2E tests, or Dockerization.
---

# Ferretería POS — Ferrobot (Contexto Integral del Proyecto)

Sistema de **gestión de inventario y punto de venta (POS) interno para ferretería**, con un **asistente de IA conversacional de mostrador** (**Ferrobot**).  
Materia: **Taller de Integración** — Analista en Sistemas (UADER | FCyT). Regularidad aprobada; objetivo actual: **evaluación final del software (95–100% funcional)**.  
Última actualización del contexto: **16/12/2026**.

## Arquitectura en Dos Repositorios Separados

- **Backend (`/home/francisco/ferrobot-back`) — 100% operativo y testeado (`15/15` tests en verde):** API REST Node.js + Express + TypeScript estricto + MySQL 9.7.4 (`ferreteria_pos`) + Agente IA RAG híbrido (`Groq` nube `openai/gpt-oss-20b` con fallback automático a `Ollama` local `qwen2.5:3b` + embeddings `nomic-embed-text`).
- **Frontend (`/home/francisco/ferrobot`) — 100% integrado y compilando limpio (`lint` + `build` 0 errores):** SPA Vite 8 + React 19 + TypeScript 6 + CSS Modules bajo el contrato visual **Nonio** (`DESIGN.md`), con todas las pantallas conectadas a `ferrobot-back` (`Login` + recupero por código, `POS` con cálculo interno y comprobante, `FerrobotPanel`, `CAJA`, `CAT`, `INV`, `REP`, `SIS` y `AYU`).

## Equipo y Docentes

| Integrante | Rol | Responsabilidad Principal |
|---|---|---|
| **Valentino Martin** | PM / Backend & IA | Arquitectura general, MySQL 9, agente RAG Groq/Ollama |
| **Francisco Restano** | Backend API & Seguridad | Backend completo (`ferrobot-back`), endpoints, seguridad, auditoría, backups, tests |
| **Guillermo Telli** | Frontend / UI-UX / QA & Analytics | SPA React/Vite Nonio (`ferrobot`), pantallas administrativas, reportes, pruebas E2E y docs |

Docentes evaluadores: Mg. Santiago Raúl Diaz (`diaz.santiago@uader.edu.ar`), An. Marcos Elias Rios Nuñez (`rios.marcos@uader.edu.ar`), Lic. Martín Arrejin (`arrejin.martin@uader.edu.ar`).

---

## Reglas Innegociables del Proyecto

1. **La variante es la unidad de verdad.** Precio de venta, costo interno, stock actual, stock mínimo, SKU y ubicación pertenecen a `variantes` (`Producto 1 — 1..* Variante`), nunca al producto genérico.
2. **Cobros y comprobantes 100% de uso interno (CERO pasarelas de pago externas, CERO AFIP):**
   - **NO** se integra Mercado Pago, Stripe, Posnet ni facturación fiscal AFIP/ARCA.
   - Efectivo, transferencia y tarjeta (1/3/6 cuotas) son únicamente **registro interno de mostrador** para calcular en el servidor el importe final (descuento/recargo/vuelto), descontar stock en transacción ACID, emitir el **comprobante/remito interno no fiscal (`REM-XXXXXX`)** y cuadrar el cierre de caja.
3. **100% local y sin internet para la defensa final en Oro Verde.** Si cualquier módulo falla por depender de internet, SMTP/email o servicios externos (CDN, Google Fonts, API cloud caída), **no se aprueba** ese dictamen. Defensa presencial con **los 3 integrantes presentes**.
4. **La IA nunca bloquea ni inventa.** Si Groq falla o no hay internet, cae automáticamente a **Ollama local (`qwen2.5:3b` + `nomic-embed-text`)**. Si incluso Ollama está apagado, `/api/chat` devuelve `503` controlado y el POS, stock y ventas siguen operando normalmente. La IA jamás ejecuta SQL libre, jamás expone costos/credenciales ni modifica la nota de venta.
5. **Dos roles estrictos aplicados en servidor (`ADMIN` vs `VENDEDOR`):**
   - Autenticación con `bcryptjs` + JWT `HS256` en cookie `HttpOnly` (`ferrobot_session`, `SameSite=Lax`, CSRF por `Origin` y `Cache-Control: no-store` en `/api/*`). No mostrar nunca contraseñas demo en la pantalla de login ni dejar modos mock que salteen el backend.
   - `VENDEDOR`: opera POS, consulta catálogo sin `cost` ni `provider` (`D-28`), usa Ferrobot, consulta solo sus propias ventas y cierre de caja (control BOLA en servidor), lee sus comunicados y ve ayuda de mostrador.
   - `ADMIN`: todo lo del vendedor + catálogo/variantes/costos/marcas/proveedores, movimientos de stock, alertas, anulación de ventas, dashboard y 3 reportes (JSON/CSV/Excel con logo), backups cifrados/JSON/SQL + restore, auditoría + alertas de actividad anómala, usuarios + códigos de recupero temporal (30 min, 1 uso) y comunicados internos.
6. **Contrato visual Nonio en Frontend (`DESIGN.md`):** sin sombras, sin degradados, sin librerías externas en `ferrobot/package.json` sin consenso (`D-06`), fuentes del sistema offline (`Bahnschrift` / `Consolas` con `tabular-nums`), paleta papel/tinta/acero con `--live: #C2401D` reservado para foco/cursor/cobrar.
7. **Requisitos mínimos eliminatorios de la cátedra:** Backups de **BD + configuración** (con prueba de restauración), **3 reportes exportables con formato limpio y logo**, **Ayuda funcional integrada**, **`README.md`** paso a paso, **seeders masivos y creíbles** listos para probar altas/bajas lógicas/modificaciones en vivo, pruebas **E2E** y entrega en el **Git de la cátedra**.

---

## Estado Actual y Hoja de Ruta

- **Completado al 100%:**
  - Base de datos MySQL 9.7.4 (`ferreteria_pos`: 15 tablas + vista segura `v_ia_catalogo_mostrador` + 79 embeddings + seed realista + scripts `database/02..04_*.sql`).
  - Backend `ferrobot-back`: todos los módulos CRUD, POS transaccional con `SELECT ... FOR UPDATE`, motor interno de cálculo de pagos/cuotas/vuelto, cierre de caja, 3 reportes (`json`/`csv`/`xls` con logo), backups (`json`/`sql`/`enc` AES-256-GCM + config + restore), auditoría + alertas de seguridad, notificaciones internas, tokens de reseteo temporal (SHA-256, 1 uso), `/api/ayuda`, sincronización automática de embeddings al editar catálogo y suite de **15/15 tests de seguridad y API en verde**.
  - IA RAG Groq + Ollama (`qwen2.5:3b` + `nomic-embed-text`) verificada (9/9 casos en `casos.json`).
  - Frontend `ferrobot`: 100% de pantallas operativas bajo diseño Nonio (`LoginGate` + recupero por código, `PosView` con descuento/vuelto/cuotas internas, `ReceiptSheet`, `FerrobotPanel`, `CajaView`, `CatalogoView`, `InventarioView`, `ReportesView`, `SistemaView`, `AyudaView` y `AccountModals`), `npm run lint` y `npm run build` en verde.
- **Pendiente para cerrar la entrega final:**
  1. Validar apertura visual de los `.xls` con logo en Microsoft Excel (Windows) y ejecutar pruebas E2E (Playwright) + simulacro 100% sin Wi-Fi.
  2. **Etapa final:** Dockerización completa con contenedores separados (`ferrobot` front + `ferrobot-back` API + `mysql:9.7.4` + conexión a `ollama`) y subida al Git institucional de la cátedra.

---

## Referencias Detalladas (Cargar Bajo Demanda)

- **Contratos completos de la API REST de `ferrobot-back` (endpoints, roles, payloads y respuestas JSON):** [references/api-contratos-backend.md](./references/api-contratos-backend.md).
- **Arquitectura actual de ambos repositorios, seguridad implementada y mapa de archivos:** [references/arquitectura-y-estado.md](./references/arquitectura-y-estado.md).
- **Pautas, criterios de evaluación, reglas de defensa en Oro Verde y checklist obligatorio de la cátedra:** [references/criterios-catedra.md](./references/criterios-catedra.md).
- **Informe académico, los 6 diagramas (Casos de Uso, Clases, Secuencia, MER, DER, Gantt) y brechas ya resueltas:** [references/informe-y-diagramas.md](./references/informe-y-diagramas.md).

## Comandos de Validación

- **Backend (`ferrobot-back`):**
  - `npm run dev` · `npm run typecheck` · `npm run build` · `npm test` (15 tests contra MySQL 9 + IA) · `npm run bench` (9 casos IA) · `npm run seed:users` · `npm run seed`
- **Frontend (`ferrobot`):**
  - `npm run dev` · `npm run build` (`tsc -b && vite build`) · `npm run lint`
