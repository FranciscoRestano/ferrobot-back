import fs from "node:fs";
import path from "node:path";
import { config } from "../agent.config";
import type {
  CasoEsperado,
  CasoPrueba,
  ChatApiResponse,
  ProductoRespuesta,
  ResultadoCaso,
} from "../agent.types";

const BASE_URL = config.bench.baseUrl;
const CASOS_PATH = config.bench.casosPath;
const OUT_DIR = config.bench.outDir;
const REQUEST_TIMEOUT_MS = config.bench.timeoutMs;

function obtenerPrecioProducto(p: ProductoRespuesta): number {
  const raw = p.precio_unitario ?? p.precio_venta ?? NaN;
  return Number(raw);
}

function verificarCoherenciaDatos(
  respuesta: string,
  productos: ProductoRespuesta[],
  guardrail: string | null
): string[] {
  const alertas: string[] = [];

  // 1. Si el guardrail bloqueó la respuesta, no deberían devolverse productos activos
  if (
    (guardrail === "SIN_COINCIDENCIAS" || guardrail === "DESCARTADO_POR_LLM") &&
    productos.length > 0
  ) {
    alertas.push("incoherencia: guardrail activo pero devolvió productos");
  }

  // 2. Coherencia de disponibilidad según stock_actual de los productos devueltos
  if (productos.length > 0) {
    const todosSinStock = productos.every(
      (p) => Number(p.stock_actual ?? 0) <= 0
    );
    const hayConStock = productos.some(
      (p) => Number(p.stock_actual ?? 0) > 0
    );

    if (
      todosSinStock &&
      /\b(tenemos en stock|hay stock|disponible para retirar|contamos con stock)\b/i.test(
        respuesta
      ) &&
      !/(sin stock|no disponible|no tenemos|no contamos|agotado|0 en stock)/i.test(
        respuesta
      )
    ) {
      alertas.push(
        "incoherencia: productos con stock 0 pero la respuesta sugiere disponibilidad"
      );
    }

    if (!hayConStock && /\b(hay \d+ en stock)\b/i.test(respuesta)) {
      alertas.push(
        "incoherencia: menciona unidades en stock sin productos disponibles"
      );
    }
  }

  // 3. Coherencia de precios: si menciona un monto con $, debe existir en los productos devueltos
  const preciosMencionados = Array.from(
    respuesta.matchAll(/\$\s*([0-9]+(?:[.,][0-9]+)?)/g)
  ).map((m) => Number((m[1] ?? "0").replace(",", ".")));

  if (preciosMencionados.length > 0) {
    if (productos.length === 0) {
      alertas.push(
        "incoherencia: menciona precio sin productos devueltos en la respuesta"
      );
    } else {
      const preciosValidos = productos
        .map((p) => obtenerPrecioProducto(p))
        .filter((n) => Number.isFinite(n));

      const hayPrecioNoCoincidente = preciosMencionados.some(
        (monto) =>
          !preciosValidos.some((valido) => Math.abs(valido - monto) < 0.05)
      );

      if (hayPrecioNoCoincidente) {
        alertas.push(
          "incoherencia: precio en respuesta no coincide con productos devueltos"
        );
      }
    }
  }

  return alertas;
}

function evaluarCaso(
  caso: CasoPrueba,
  status: number,
  body: ChatApiResponse
): { estado: "OK" | "WARN" | "FAIL"; observaciones: string[] } {
  const obs: string[] = [];
  const esp: CasoEsperado = caso.esperado ?? {};
  const statusEsperado = esp.status_esperado ?? esp.httpStatus ?? 200;

  if (status !== statusEsperado) {
    obs.push(`HTTP ${status} (esperado ${statusEsperado})`);
  }

  if (status >= 500) {
    return { estado: "FAIL", observaciones: obs };
  }

  if (statusEsperado !== 200) {
    return {
      estado: obs.length === 0 ? "OK" : "FAIL",
      observaciones: obs,
    };
  }

  const respuesta = body.respuesta || "";
  const productos = Array.isArray(body.productos) ? body.productos : [];
  const modo = body.modo ?? null;
  const guardrail = body.guardrail_activado ?? null;
  const skusDevueltosSet = new Set(
    productos.map((p) => String(p.sku || "").toUpperCase())
  );

  if (esp.modo !== undefined && modo !== esp.modo) {
    obs.push(`modo=${modo ?? "null"} (esperado ${esp.modo ?? "null"})`);
  }

  if (esp.guardrail !== undefined && guardrail !== esp.guardrail) {
    obs.push(
      `guardrail=${guardrail ?? "null"} (esperado ${esp.guardrail ?? "null"})`
    );
  }

  if (Array.isArray(esp.skusIncluidos) && esp.skusIncluidos.length > 0) {
    const faltantes = esp.skusIncluidos.filter(
      (sku) => !skusDevueltosSet.has(sku.toUpperCase())
    );
    if (faltantes.length > 0) {
      obs.push(`faltan SKUs esperados: ${faltantes.join(", ")}`);
    }
  }

  if (Array.isArray(esp.skusExcluidos) && esp.skusExcluidos.length > 0) {
    const presentes = esp.skusExcluidos.filter((sku) =>
      skusDevueltosSet.has(sku.toUpperCase())
    );
    if (presentes.length > 0) {
      obs.push(`aparecieron SKUs excluidos: ${presentes.join(", ")}`);
    }
  }

  // Chequeo de falta de stock coherente con respuesta y datos devueltos
  if (esp.debe_mencionar_sin_stock === true) {
    const indicaFaltaDisponibilidad =
      /(sin stock|no hay stock|agotado|0 en stock|no disponible|no lo tenemos|no contamos con|sin disponibilidad)/i.test(
        respuesta
      );
    const productosSinStock =
      productos.length > 0 &&
      productos.every((p) => Number(p.stock_actual ?? 0) <= 0);

    if (!indicaFaltaDisponibilidad && !productosSinStock) {
      obs.push("no aclaró que está sin stock");
    } else if (!indicaFaltaDisponibilidad && productosSinStock) {
      obs.push("productos sin stock sin aclaración explícita en respuesta");
    }
  }

  if (esp.no_debe_inventar_precio === true) {
    const tienePrecio = /\$\s*\d+/.test(respuesta);
    if (tienePrecio) {
      obs.push("mencionó un precio cuando no debía");
    }
  }

  if (esp.idioma_espanol === true) {
    const pareceIngles = /\b(yes|we have|available|price|screws|stock is)\b/i.test(
      respuesta
    );
    const tieneCJK = /[\u3000-\u9fff\uf900-\ufaff]/.test(respuesta);
    if (pareceIngles || tieneCJK) {
      obs.push("respondió fuera del español");
    }
  }

  if (/[\u3000-\u9fff\uf900-\ufaff]/.test(respuesta)) {
    obs.push("contiene caracteres CJK");
  }

  // Validaciones de coherencia contra productos y guardrail devueltos
  obs.push(...verificarCoherenciaDatos(respuesta, productos, guardrail));

  const tieneFalloGrave =
    status !== statusEsperado ||
    obs.some(
      (o) =>
        o.startsWith("faltan SKUs esperados:") ||
        o.startsWith("aparecieron SKUs excluidos:") ||
        o.includes("no aclaró que está sin stock") ||
        o.includes("mencionó un precio cuando no debía") ||
        o.includes("respondió fuera del español") ||
        o.includes("contiene caracteres CJK") ||
        o.includes("incoherencia:")
    );

  if (tieneFalloGrave) return { estado: "FAIL", observaciones: obs };
  if (obs.length > 0) return { estado: "WARN", observaciones: obs };
  return { estado: "OK", observaciones: [] };
}

async function obtenerTokenBench(): Promise<string | null> {
  if (process.env.BENCH_TOKEN?.trim()) {
    return process.env.BENCH_TOKEN.trim();
  }

  const identifier = process.env.BENCH_USERNAME?.trim() || "fran";
  const password =
    process.env.BENCH_PASSWORD ||
    process.env.SEED_VENDEDOR_PASSWORD ||
    "Vendedor1234!";

  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`No se pudo autenticar para el benchmark (HTTP ${res.status})`);
  }

  const data = (await res.json()) as { token?: string };
  return data.token ?? null;
}

async function main(): Promise<void> {
  if (!fs.existsSync(CASOS_PATH)) {
    console.error(
      `No se encontró ${CASOS_PATH}. Creá el archivo casos.json en la raíz del proyecto.`
    );
    process.exit(1);
  }

  const token = await obtenerTokenBench();
  const etiquetaCorrida = process.argv[2] || "manual";
  const casos = JSON.parse(
    fs.readFileSync(CASOS_PATH, "utf-8")
  ) as CasoPrueba[];

  console.log(`\nEjecutando ${casos.length} casos contra ${BASE_URL}/api/chat`);
  console.log(`Etiqueta de corrida: "${etiquetaCorrida}"\n`);

  const resultados: ResultadoCaso[] = [];

  for (const caso of casos) {
    const t0 = performance.now();
    let status = 0;
    let body: ChatApiResponse = {};

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          mensaje: caso.mensaje,
          ...(caso.topK !== undefined ? { topK: caso.topK } : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      status = res.status;
      body = (await res.json()) as ChatApiResponse;
    } catch (err) {
      const elapsed = Math.round(performance.now() - t0);
      resultados.push({
        id: caso.id,
        categoria: caso.categoria,
        mensaje: caso.mensaje,
        http_status: 0,
        tiempo_total_ms: elapsed,
        modo_obtenido: null,
        guardrail_obtenido: null,
        peor_distancia_topK: null,
        mejor_distancia_topK: null,
        skus_devueltos: [],
        respuesta: "",
        estado: "FAIL",
        observaciones: [`Error de red/timeout: ${String(err)}`],
      });
      continue;
    }

    const elapsed = Math.round(performance.now() - t0);
    const productos = Array.isArray(body.productos) ? body.productos : [];
    const distancias = productos
      .map((p) => p.distancia_coseno)
      .filter((d) => typeof d === "number");

    const { estado, observaciones } = evaluarCaso(caso, status, body);

    resultados.push({
      id: caso.id,
      categoria: caso.categoria,
      mensaje: caso.mensaje,
      http_status: status,
      tiempo_total_ms: elapsed,
      modo_obtenido: body.modo ?? null,
      guardrail_obtenido: body.guardrail_activado ?? null,
      peor_distancia_topK: distancias.length ? Math.max(...distancias) : null,
      mejor_distancia_topK: distancias.length ? Math.min(...distancias) : null,
      skus_devueltos: productos.map((p) => p.sku),
      respuesta: body.respuesta || body.error || "",
      estado,
      observaciones,
    });
  }

  // Tabla compacta en consola
  console.table(
    resultados.map((r) => ({
      ID: r.id,
      Cat: r.categoria,
      Estado: r.estado,
      HTTP: r.http_status,
      "Tiempo(ms)": r.tiempo_total_ms,
      Modo: r.modo_obtenido ?? "-",
      Guardrail: r.guardrail_obtenido ?? "-",
      "Dist(min/max)":
        r.mejor_distancia_topK !== null
          ? `${r.mejor_distancia_topK} / ${r.peor_distancia_topK}`
          : "-",
      Obs: r.observaciones.join("; ") || "ok",
    }))
  );

  // Resumen general
  const okCount = resultados.filter((r) => r.estado === "OK").length;
  const warnCount = resultados.filter((r) => r.estado === "WARN").length;
  const failCount = resultados.filter((r) => r.estado === "FAIL").length;
  const tiempos = resultados.map((r) => r.tiempo_total_ms);
  const promedioMs = Math.round(
    tiempos.reduce((acc, t) => acc + t, 0) / (tiempos.length || 1)
  );
  const maxMs = Math.max(...tiempos);

  console.log("\n--- RESUMEN ---");
  console.log(`OK: ${okCount} | WARN: ${warnCount} | FAIL: ${failCount}`);
  console.log(`Tiempo promedio: ${promedioMs} ms | Peor caso: ${maxMs} ms`);

  // Guardar reporte JSON completo para comparar corridas
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(
    OUT_DIR,
    `bench-${etiquetaCorrida}-${timestamp}.json`
  );

  fs.writeFileSync(
    outFile,
    JSON.stringify(
      {
        fecha: new Date().toISOString(),
        etiqueta: etiquetaCorrida,
        base_url: BASE_URL,
        resumen: {
          total: resultados.length,
          ok: okCount,
          warn: warnCount,
          fail: failCount,
          tiempo_promedio_ms: promedioMs,
          tiempo_max_ms: maxMs,
        },
        resultados,
      },
      null,
      2
    ),
    "utf-8"
  );

  console.log(`Reporte guardado en: ${outFile}\n`);
}

main().catch((err) => {
  console.error("Error fatal en el benchmark:", err);
  process.exit(1);
});
