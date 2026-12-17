# Informe Académico, Diagramas y Resolución de Brechas — Taller de Integración (UADER)

> Resumen técnico de `Informe_ Taller de Integración.docx`, sus 6 diagramas y cómo cada brecha histórica (`D-20`..`D-30`) ya fue resuelta en MySQL 9 + `ferrobot-back`.

---

## 1. Caso de Negocio y Requerimientos del Informe (§2.2 – §2.3)

Sistema web de gestión de inventario y punto de venta (POS) **interno** para ferretería, con asistente virtual conversacional de mostrador (**Ferrobot**).

### Requerimientos Funcionales (8)
1. **Gestión de Catálogo:** alta, baja lógica, modificación y consulta de categorías, marcas, productos y variantes (medidas, materiales, presentaciones).
2. **Control de Inventario y Movimientos:** ingresos por compras, egresos por ventas y ajustes manuales, impidiendo existencias negativas (`CHECK stock_actual >= 0` + bloqueo `FOR UPDATE`).
3. **Punto de Venta (POS Interno):** notas de venta, cálculo interno de medios de pago (efectivo/transferencia/tarjeta, **sin pasarela de pagos externa ni AFIP**), comprobante interno de mostrador (remito no fiscal `REM-XXXXXX`) y descuento inmediato de stock en transacción ACID.
4. **Asistente de IA:** consultas en lenguaje natural sobre stock disponible, precios, medidas y productos similares/alternativas.
5. **Alertas Automatizadas:** avisos automáticos al perforar `stock_minimo` configurable por variante.
6. **Módulo de Reportes:** 3 reportes exportables a Excel/CSV con formato limpio y logo institucional: Ventas por período, Reposición a proveedores e Inventario valorado.
7. **Módulo de Backups:** copias de seguridad de la base de datos y de la configuración del sistema (con restauración probada).
8. **Ayuda y Documentación:** guía funcional integrada dentro de la aplicación.

---

## 2. Transcripción de los 6 Diagramas del Informe

### 2.1 Diagrama de Casos de Uso (§4.1)
Actores: **Vendedor**, **Administrador / Dueño**, y `<<Sistema Externo>>` **Servicio IA Híbrido (Groq / Ollama)**.
- **CU-01:** Registrar Venta en Mostrador (POS) — `<<include>>` Buscar Producto/Stock, `<<extend>>` Disparar Alerta Stock Crítico.
- **Consultar Existencias y Precios** — Actor: Vendedor.
- **Gestionar Proveedores y Compras** — Actor: Administrador/Dueño.
- **CU-02:** Consulta Inteligente de Catálogo — `<<include>>` Procesar Inferencia RAG (`MySQL VECTOR` + `Servicio IA Híbrido Groq/Ollama`).
- **CU-03:** Gestión de Reportes y Alertas — `<<include>>` Generar Reportes.
- **CU-04:** Gestionar Catálogo e Inventario — Actor: Administrador/Dueño.

### 2.2 Diagrama de Clases (§4.2)
- `Usuario` (`Administrador`, `Vendedor`), `Venta` (`1..*` `DetalleVenta` sobre `Variante`), `Categoria`, `Proveedor`, `Producto`, `Variante`, `AlertaStock`, `BaseConocimientoVectorial` (`1:1` por `Variante`), `OrquestadorIA`, `<<interface>> ServicioIA` (`GroqNubeStrategy`, `OllamaLocalStrategy`).

### 2.3 Diagrama de Secuencia — Consulta IA (§4.3)
1. Vendedor consulta desde el panel lateral en React (`POST /api/chat`).
2. Backend vectoriza la consulta localmente con Ollama (`nomic-embed-text`).
3. Recupera top candidatos por distancia coseno contra la caché vectorial cargada desde `v_ia_catalogo_mostrador` + `base_conocimiento` (MySQL 9 `VECTOR`).
4. Aplica guardrails de seguridad (bloquea costos, credenciales, SQLi, fuera de alcance) y clasifica/redacta:
   - **Con internet y cuota:** `Groq` (`openai/gpt-oss-20b`, timeout 4.5 s, cooldown automático ante `429`).
   - **Sin internet / fallback:** `Ollama` local (`qwen2.5:3b`).
5. Devuelve respuesta comercial + tarjetas de variantes reales con stock y precio vigentes.

### 2.4 MER / DER (§4.4 y §6.2) y Brechas Ya Resueltas en MySQL 9

| Decisión | Brecha original en diagramas | Resolución aplicada en `ferrobot-back` / MySQL 9 |
|---|---|---|
| `D-14` / `D-15` | Viabilidad local de MySQL `VECTOR` y embeddings sin HeatWave | Resuelto en local con **MySQL 9.7.4** (`VECTOR` + `STRING_TO_VECTOR`/`VECTOR_TO_STRING`), embeddings locales con **Ollama `nomic-embed-text`** y distancia coseno en memoria en Node.js. |
| `D-20` | `DetalleVenta` no guardaba precio unitario | Agregado `detalle_venta.precio_unitario` congelado al momento de la venta. |
| `D-21` | Faltaban campos operativos y cardinalidad `Venta 1..* DetalleVenta` | Esquema completo con `precio_venta`, `costo`, `stock_minimo`, `sku`, `fecha`, `forma_pago`, `numero_remito`, `password_hash`, `rol`, `activo`. |
| `D-22` | `BASE_CONOCIMIENTO` ambiguo (producto vs variante) | Unificado 1:1 en `variante_id` (unidad de stock y precio). |
| `D-23` | Faltaban `movimientos_stock` y `alertas_stock` | Creadas e integradas dentro de la misma transacción ACID que ventas y ajustes manuales. |
| `D-24` | `reglas_de_negocio` sin entidad ni ABM | Tabla creada con 18 reglas seed y ABM completo en `/api/reglas-negocio`. |
| `D-28` | Costo y margen visibles al cliente/vendedor | Filtrado estricto en servidor: `VENDEDOR` jamás recibe `cost` ni `provider` en JSON ni por IA. |
| `D-29` / `D-30` | Faltaban `marcas` e `imagen` local | Tabla `marcas` con FK y `productos.imagen` validada a rutas locales relativas `.png/.jpg/.webp`. |

### 2.5 Plan de 5 Fases (Gantt — §9)
- Fases 1 y 2 (BD + Backend + Seguridad): **Completadas (100%)**.
- Fase 4 (Asistente IA Groq + Ollama `qwen2.5:3b` + RAG): **Completada (100%)**.
- Fase 3 (Frontend POS + vistas administrativas): **En curso** (Login, POS base, Comprobante y panel IA listos; faltan pantallas `CAT`, `INV`, `REP`, `Admin/Backups`, `Ayuda` y detalles de caja/cotización en POS).
- Fase 5 (QA E2E, validación Excel, Dockerización separada y entrega en Git de cátedra): **Etapa final**.
