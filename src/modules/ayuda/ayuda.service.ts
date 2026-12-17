import type { UserRole } from "../../middlewares/auth";
import { obtenerReglasMediosPago } from "../ventas/ventas.pricing";
import { config as agentConfig } from "../ferreteria-agent/agent.config";

export interface SeccionAyudaDto {
  id: string;
  titulo: string;
  rolMinimo: "TODOS" | "ADMIN";
  resumen: string;
  pasos: string[];
}

export interface AyudaFuncionalDto {
  rol: UserRole;
  sistema: {
    nombre: string;
    comprobante: string;
    modoOffline: string;
  };
  atajosTeclado: Array<{ tecla: string; accion: string }>;
  mediosPago: ReturnType<typeof obtenerReglasMediosPago>;
  asistenteIA: {
    estrategia: string;
    modeloNube: string;
    modeloLocal: string;
    modeloEmbeddings: string;
    alcance: string;
  };
  secciones: SeccionAyudaDto[];
}

const SECCIONES_BASE: SeccionAyudaDto[] = [
  {
    id: "pos",
    titulo: "Punto de Venta (POS)",
    rolMinimo: "TODOS",
    resumen:
      "Búsqueda por producto, código o medida, armado de nota de venta y cobro transaccional con descuento automático de stock.",
    pasos: [
      "Buscá el producto con F2 por nombre, código o medida (ej. 'clavo 2', '5/16').",
      "Usá ↓/↑ para moverte entre productos y ←/→ para elegir la variante exacta.",
      "Presioná Enter para agregar la variante a la nota de venta y ajustá cantidades directamente.",
      "Elegí forma de pago (efectivo con descuento y vuelto, transferencia o tarjeta en 1, 3 o 6 cuotas) y cobrá con Ctrl+Enter.",
      "El sistema emite un remito interno no fiscal (REM-XXXXXX) y actualiza el stock al instante.",
    ],
  },
  {
    id: "ferrobot",
    titulo: "Asistente de Mostrador (Ferrobot IA)",
    rolMinimo: "TODOS",
    resumen:
      "Consulta precios, medidas, stock y recomendaciones ferreteras en lenguaje natural sin modificar el ticket.",
    pasos: [
      "Abrí o cerrá el panel lateral con F5 o desde el botón IA (Escape devuelve el foco al buscador).",
      "Consultá por medidas, alternativas o problemas comunes (ej. 'tengo una gotera en la canilla').",
      "Usá Groq en la nube cuando hay conectividad y cae automáticamente a Ollama local (qwen2.5:3b) sin cortar la atención.",
      "Hacé clic en 'Ver en el catálogo' en una tarjeta para seleccionar la variante exacta en el POS.",
    ],
  },
  {
    id: "cierre-caja",
    titulo: "Historial de Ventas y Cierre de Caja",
    rolMinimo: "TODOS",
    resumen:
      "Consulta de comprobantes emitidos y arqueo diario discriminado por forma de pago.",
    pasos: [
      "Cada vendedor visualiza únicamente sus propias ventas y su arqueo personal del día.",
      "El administrador accede al consolidado general del local con desglose por vendedor y puede anular ventas con reintegro automático de stock.",
    ],
  },
  {
    id: "notificaciones",
    titulo: "Comunicados Internos y Seguridad de Cuenta",
    rolMinimo: "TODOS",
    resumen:
      "Lectura de avisos del administrador y gestión segura de la contraseña propia.",
    pasos: [
      "Revisá tus comunicados vigentes y confirmá lectura para mantener limpia la bandeja.",
      "Podés actualizar tu contraseña desde /api/auth/change-password o utilizar un código de recuperación temporal entregado por el administrador.",
    ],
  },
];

const SECCIONES_ADMIN: SeccionAyudaDto[] = [
  {
    id: "catalogo-inventario",
    titulo: "Catálogo, Variantes, Stock y Proveedores",
    rolMinimo: "ADMIN",
    resumen:
      "Alta, modificación y baja lógica de categorías, marcas, productos, variantes, proveedores y movimientos de stock.",
    pasos: [
      "Cada variante controla su precio de venta, costo interno (oculto al vendedor), stock actual y stock mínimo.",
      "Al crear o modificar variantes, el índice vectorial del asistente IA se sincroniza automáticamente en segundo plano.",
      "Registrá ingresos por compra, egresos o ajustes de inventario en /api/stock/movimientos; las alertas de stock mínimo se actualizan en la misma transacción.",
    ],
  },
  {
    id: "reportes",
    titulo: "Dashboard y Reportes Exportables (CSV / Excel con logo)",
    rolMinimo: "ADMIN",
    resumen:
      "KPIs consolidados y tres reportes oficiales descargables en JSON, CSV o Excel (.xls) con encabezado institucional.",
    pasos: [
      "Ventas por período (/api/reportes/ventas?format=xls|csv).",
      "Reposición a proveedores para variantes en o debajo del mínimo (/api/reportes/reposicion?format=xls|csv).",
      "Inventario valorado a costo, precio de venta y margen estimado (/api/reportes/inventario-valorado?format=xls|csv).",
    ],
  },
  {
    id: "backups-auditoria",
    titulo: "Copias de Seguridad, Auditoría y Usuarios",
    rolMinimo: "ADMIN",
    resumen:
      "Contingencia completa de BD y configuración (JSON, SQL o cifrado AES-256-GCM), trazabilidad de seguridad y gestión de cuentas.",
    pasos: [
      "Creá respaldos en /api/backups?format=enc|json|sql y restaurá archivos .json o .enc confirmando explícitamente con 'RESTAURAR'.",
      "Revisá /api/auditoria y /api/auditoria/resumen para monitorear logins fallidos, accesos denegados, ajustes de stock y ventas fuera de horario.",
      "Ante olvido de clave de un empleado, generá un código de recuperación de un solo uso válido por 30 minutos en POST /api/usuarios/:id/reset-token.",
    ],
  },
];

export function obtenerAyudaFuncional(rol: UserRole): AyudaFuncionalDto {
  const secciones =
    rol === "ADMIN"
      ? [...SECCIONES_BASE, ...SECCIONES_ADMIN]
      : [...SECCIONES_BASE];

  return {
    rol,
    sistema: {
      nombre: "Ferretería POS · Ferrobot",
      comprobante:
        "Comprobante interno de mostrador (remito no fiscal REM-XXXXXX). No emite facturación fiscal AFIP.",
      modoOffline:
        "Opera 100% local con MySQL 9 + Ollama (qwen2.5:3b + nomic-embed-text). Si la IA no está disponible, ventas y stock continúan funcionando.",
    },
    atajosTeclado: [
      { tecla: "F2", accion: "Enfocar y seleccionar el buscador del catálogo" },
      { tecla: "↓ / ↑", accion: "Recorrer productos en el listado del POS" },
      { tecla: "← / →", accion: "Cambiar de medida o variante del producto activo" },
      { tecla: "Enter", accion: "Agregar la variante seleccionada a la nota de venta" },
      { tecla: "Ctrl + Enter", accion: "Cobrar la nota de venta actual" },
      { tecla: "F5", accion: "Abrir o cerrar el asistente Ferrobot" },
      { tecla: "Escape", accion: "Limpiar búsqueda, cerrar Ferrobot o cancelar edición" },
    ],
    mediosPago: obtenerReglasMediosPago(),
    asistenteIA: {
      estrategia: "Groq en la nube con fallback automático a Ollama local",
      modeloNube: agentConfig.groq.chatModel,
      modeloLocal: agentConfig.ollama.chatModel,
      modeloEmbeddings: agentConfig.ollama.embedModel,
      alcance:
        "Solo lectura del catálogo activo (precios, medidas, stock y asesoramiento). Nunca modifica ventas ni expone costos/credenciales.",
    },
    secciones,
  };
}
