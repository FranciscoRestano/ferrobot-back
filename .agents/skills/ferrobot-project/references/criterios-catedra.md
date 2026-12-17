# Pautas y Criterios de Evaluación — Taller de Integración (UADER | FCyT)

> Fuente oficial: `TALLER INTEGRACIÓN. Puntos y criterios.pdf` (6 páginas).

---

## 1. Docentes Evaluadores

| Docente | Correo |
|---|---|
| Mg. Diaz Santiago R. (Responsable de Cátedra) | `diaz.santiago@uader.edu.ar` |
| An. Rios Nuñez Marcos Elias (JTP) | `rios.marcos@uader.edu.ar` |
| Lic. Arrejin Martin (JTP) | `arrejin.martin@uader.edu.ar` |

---

## 2. Instancias y Reglas de la Evaluación Final del Software

- **Requisito previo:** tener aprobada la regularidad (examen escrito/oral + revisión del informe) y la nota cargada en **SIU GUARANÍ**.
- **Cuándo:** durante períodos del año académico **excluyendo** períodos de mesas finales.
- **Dónde y quiénes:** presencial en **sede central Oro Verde** (virtual solo por excepción del evaluador). **Es indispensable que esté el grupo completo**; si falta un integrante, se puede evaluar pero **no se emite dictamen de aprobado** aunque el software cumpla todo.
- **Nivel de completitud exigido:** software al **95%–100%** con **todos los módulos desarrollados** y listos para demostrar.
- **Dictamen:** un solo docente evaluador puede aprobar o desaprobar (decisión inapelable). Si faltan requisitos, se emite dictamen fundado y el grupo debe solicitar nueva instancia de revisión.
- **Regla de ejecución local (eliminatoria):**
  - Debe funcionar **local en la PC de un integrante** (no se exige despliegue productivo).
  - Si **cualquier módulo falla** por depender de internet, correo electrónico u otro servicio externo, el grupo **no aprueba** ese dictamen.
- **Defensa oral / teoría:** el informe no debe contener explicaciones teóricas de relleno; las justificaciones técnicas y teóricas se preguntan oralmente en la presentación.
- **Criterio sobre el MER:** debe reflejar únicamente los **datos del negocio**, dejando afuera tablas auxiliares creadas automáticamente por frameworks.

---

## 3. Checklist Obligatorio de Requisitos Mínimos de Cátedra (Estado Actual)

Estos **6 requisitos mínimos** son obligatorios e indispensables para aprobar, y se **suman** a todos los requerimientos funcionales y no funcionales del informe del grupo:

1. **Módulo de Backups (BD + Configuración)**
   - *Backend:* **Listo y testeado** (`/api/backups` en JSON, SQL y cifrado AES-256-GCM `.enc` con snapshot de configuración operativa + restauración transaccional probada).
   - *Frontend:* Pendiente conectar pantalla de creación, descarga y restauración para `ADMIN`.
2. **Módulo de Reportes (3 reportes exportables con formato limpio y logo)**
   - Reportes del informe: (1) Ventas por período, (2) Reposición a proveedores, (3) Inventario valorado.
   - *Backend:* **Listo y testeado** (`/api/reportes/*` en JSON, CSV y Excel con logo `?format=xls`).
   - *Frontend / QA:* Pendiente conectar pantalla `REP` y verificar apertura visual del `.xls` con logo en Microsoft Excel de la notebook de defensa (si Windows Excel requiere `.xlsx` binario con PNG, ajustar en el back).
3. **Módulo de Ayuda / Documentación integrada en la app**
   - *Backend:* **Listo y testeado** (`GET /api/ayuda` adaptado a `VENDEDOR` y `ADMIN`).
   - *Frontend:* Pendiente construir vista de Ayuda dentro del sistema.
4. **Archivo `README.md`**
   - *Backend:* Actualizado en `ferrobot-back/README.md`; falta sumar instrucciones finales de Dockerización cuando se cierren los `Dockerfile` y `docker-compose.yml`.
   - *Frontend:* Actualizar `ferrobot/README.md` al finalizar las pantallas.
5. **Datos de Prueba (Seeders / Scripts masivos y creíbles)**
   - *BD:* **Listo** (`database/ferreteria_pos_init.sql` con 4 usuarios, 10 categorías, 16 marcas, 6 proveedores, 26 productos, 80 variantes realistas, 79 embeddings, 18 reglas IA, ventas, movimientos y alertas), preparado para probar **altas, bajas lógicas y modificaciones** en vivo.
6. **Subir el proyecto a Git de la cátedra**
   - *Pendiente al cierre:* solicitar acceso al repositorio institucional de la cátedra y subir ambos repositorios (más configuración Docker).

---

## 4. Puntos Clave del Dictamen Final (Con `*` Obligatorios)

- Investigación y justificación de Ingeniería de Software (defensa oral).
- Conocimiento del negocio ferretero (por qué manda la variante, por qué `precio_unitario` congelado, por qué comprobante interno no fiscal y no AFIP).
- **Pruebas E2E** de punta a punta (pendiente armar suite Playwright integrada front+back).
- Completitud 95–100% y **recuperación ante fallos** (rollback ACID de ventas, fallback Groq -> Ollama local sin internet, POS operativo aun con Ollama apagado, restauración de backup verificada).
