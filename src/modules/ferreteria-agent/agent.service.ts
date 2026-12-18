import { config, GUARDRAILS, MODOS } from "./agent.config";
import {
  generarEmbedding,
  responderComoFerretero,
  seleccionarSkus,
} from "./agent.llm";
import {
  detectarIntenciones,
  esConsultaAsesoramiento,
  esPreguntaDeCategorias,
  normalizarConsultaFerreteria,
} from "./agent.normalizer";
import { listarCatalogoResumen } from "./agent.repository";
import {
  cargarCacheVectores,
  recuperarCandidatos,
} from "./agent.retriever";
import type {
  CandidatoConDistancia,
  ConsultaAgenteInput,
  ProductoAgente,
  RespuestaAgente,
} from "./agent.types";

export class ConsultaInvalidaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConsultaInvalidaError";
  }
}

export class SinEmbeddingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SinEmbeddingsError";
  }
}

function mapearProducto(c: CandidatoConDistancia): ProductoAgente {
  return {
    id_producto: c.producto_id,
    id_variante: c.variante_id,
    sku: c.sku,
    producto: c.nombre_producto,
    categoria: c.categoria,
    marca: c.marca,
    medida: c.atributo,
    atributo: c.atributo,
    ubicacion: c.ubicacion,
    precio_unitario: Number(c.precio_venta),
    precio_venta: Number(c.precio_venta),
    stock_actual: c.stock_actual,
    estado_stock: c.estado_stock,
    disponible: c.stock_actual > 0,
    distancia_coseno: Number(c.distancia_coseno.toFixed(4)),
  };
}

function detectarFueraDeAlcance(texto: string): string | null {
  const t = texto.toLowerCase();

  if (/\b(costo|costos|margen|margenes|márgenes|ganancia|utilidad|rentabilidad)\b/.test(t)) {
    return "No muestro costos ni márgenes desde el asistente de mostrador.";
  }
  if (/\b(contraseña|contrasena|password|hash|token|jwt|api_key|apikey|secret)\b/.test(t)) {
    return "No tengo acceso a credenciales ni configuraciones internas.";
  }
  if (/\b(usuario|usuarios|permiso|permisos|rol|roles|backup|respaldo|copia de seguridad)\b/.test(t)) {
    return "No administro usuarios, permisos ni copias de seguridad desde el mostrador.";
  }
  if (/\b(select\s+\*|drop\s+table|delete\s+from|insert\s+into|union\s+select|;\s*--)\b/.test(t)) {
    return "Solo respondo consultas de mostrador sobre el catálogo de productos.";
  }

  return null;
}

export async function consultarAgente(
  input: ConsultaAgenteInput
): Promise<RespuestaAgente> {
  const { mensaje, topK, modo } = input;

  if (typeof mensaje !== "string" || !mensaje.trim()) {
    throw new ConsultaInvalidaError(
      "Debés enviar el campo 'mensaje' como texto no vacío."
    );
  }

  const preguntaLimpia = mensaje.trim();
  const fueraDeAlcance = detectarFueraDeAlcance(preguntaLimpia);
  if (fueraDeAlcance) {
    return {
      pregunta: preguntaLimpia,
      respuesta: `${fueraDeAlcance} Solo consulto precios, stock y medidas del catálogo.`,
      productos: [],
      modo: null,
      guardrail_activado: GUARDRAILS.fueraDeAlcance,
    };
  }

  const consultaNormalizada = normalizarConsultaFerreteria(preguntaLimpia);
  const limiteTopK =
    typeof topK === "number" && Number.isFinite(topK) && topK > 0
      ? Math.min(Math.floor(topK), config.topKMax)
      : config.topKDefault;

  // 0. Atajo directo desde la vista segura para consultas generales de categorías o catálogo
  if (esPreguntaDeCategorias(preguntaLimpia)) {
    const cats = await listarCatalogoResumen();

    const lista = cats.map(
      (c) => `• [${c.categoria}] ${c.producto} (${c.marca})`
    );

    return {
      pregunta: preguntaLimpia,
      respuesta:
        lista.length > 0
          ? `Estos son los productos y rubros activos que trabajamos en el local:\n${lista.join("\n")}`
          : "Por ahora no hay productos activos cargados en el catálogo.",
      productos: [],
      modo: MODOS.catalogoResumen,
      guardrail_activado: null,
    };
  }

  // 1. Vectorizar la pregunta normalizada con Ollama
  const queryVector = await generarEmbedding(consultaNormalizada);

  // 2. Obtener vectores desde caché en memoria
  const items = await cargarCacheVectores();

  if (items.length === 0) {
    throw new SinEmbeddingsError(
      "No hay embeddings cargados en base_conocimiento. Ejecutá primero el script de vectores."
    );
  }

  // 3. Calcular distancia coseno en memoria y filtrar por umbral
  const topCandidatos = recuperarCandidatos({
    items,
    queryVector,
    topK: limiteTopK,
  });

  // 4. Guardrail: si no hay coincidencias relevantes en el catálogo, responder al instante
  if (topCandidatos.length === 0) {
    return {
      pregunta: preguntaLimpia,
      respuesta:
        "No encontré ningún producto relacionado con eso en el catálogo del local.",
      productos: [],
      modo: null,
      guardrail_activado: GUARDRAILS.sinCoincidencias,
    };
  }

  // 5. Detectar consultas comparativas, de precio o de asesoramiento/solución
  if (esConsultaAsesoramiento(preguntaLimpia)) {
    const { pideFijar, pideCortar } = detectarIntenciones(preguntaLimpia);

    const candidatosOrdenados = [...topCandidatos].sort((a, b) => {
      if (pideFijar) {
        const aEsFijacion = /torniller|fijacion/i.test(a.categoria) ? 0 : 1;
        const bEsFijacion = /torniller|fijacion/i.test(b.categoria) ? 0 : 1;
        if (aEsFijacion !== bEsFijacion) return aEsFijacion - bEsFijacion;
      }
      if (pideCortar) {
        const aEsCorte = /abrasiv|herramientas manuales/i.test(a.categoria) ? 0 : 1;
        const bEsCorte = /abrasiv|herramientas manuales/i.test(b.categoria) ? 0 : 1;
        if (aEsCorte !== bEsCorte) return aEsCorte - bEsCorte;
      }
      return a.distancia_coseno - b.distancia_coseno;
    });

    const contextoProductos = candidatosOrdenados
      .map((item) => {
        const estadoStock =
          item.stock_actual > 0
            ? `${item.stock_actual} unidades en stock`
            : "SIN STOCK";
        return (
          `- ${item.nombre_producto} de ${item.marca} (${item.atributo}), ` +
          `rubro ${item.categoria}, precio $${Number(item.precio_venta).toFixed(2)}, ${estadoStock}.`
        );
      })
      .join("\n");

    const respuesta = await responderComoFerretero(
      consultaNormalizada,
      contextoProductos,
      modo
    );

    return {
      pregunta: preguntaLimpia,
      respuesta,
      productos: candidatosOrdenados.map(mapearProducto),
      modo: MODOS.asesoramientoFerretero,
      guardrail_activado: null,
    };
  }

  // 6. Ruta rápida: si hay coincidencia directa muy cercana, evitar la llamada extra al LLM
  const mejorDistancia =
    topCandidatos[0]?.distancia_coseno ?? Number.POSITIVE_INFINITY;
  let elegidos: CandidatoConDistancia[] = [];

  if (mejorDistancia <= config.autoMatchDistance) {
    elegidos = topCandidatos.filter(
      (c) => c.distancia_coseno <= config.autoMatchDistance
    );
  } else {
    const candidatosTexto = topCandidatos
      .map((item) => {
        const stockTag = item.stock_actual > 0 ? "EN STOCK" : "SIN STOCK";
        return `${item.sku}: ${item.nombre_producto} (${item.marca}, ${item.atributo}) [${stockTag}]`;
      })
      .join("\n");

    const skusElegidos = await seleccionarSkus(
      consultaNormalizada,
      candidatosTexto,
      modo
    );

    elegidos = topCandidatos.filter((c) =>
      skusElegidos.includes(c.sku.toUpperCase())
    );
  }

  if (elegidos.length === 0) {
    return {
      pregunta: preguntaLimpia,
      respuesta:
        "No encontré un producto exacto para eso en el catálogo disponible.",
      productos: [],
      modo: MODOS.selectorSku,
      guardrail_activado: GUARDRAILS.descartadoPorLlm,
    };
  }

  const lineas = elegidos.map((item) => {
    const stockTxt =
      item.stock_actual > 0
        ? `hay ${item.stock_actual} en stock`
        : "sin stock por ahora";
    return `• ${item.nombre_producto} (${item.atributo}) [${item.sku}]: $${Number(item.precio_venta).toFixed(2)} — ${stockTxt}.`;
  });

  const respuesta =
    elegidos.length === 1
      ? `Tengo esto que te sirve:\n${lineas[0]}`
      : `Tengo estas opciones en el local:\n${lineas.join("\n")}`;

  return {
    pregunta: preguntaLimpia,
    respuesta,
    productos: elegidos.map(mapearProducto),
    modo: MODOS.selectorSku,
    guardrail_activado: null,
  };
}
