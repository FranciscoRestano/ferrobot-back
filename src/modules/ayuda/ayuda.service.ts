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
      "Usá ↓/↑ para moverte entre productos y ←/→ para elegir la variante exacta en la regla de medidas.",
      "Presioná Enter para agregar la variante a la nota de venta y editá la cantidad directamente sobre la línea.",
      "Elegí forma de pago (efectivo con descuento y vuelto, transferencia o tarjeta en 1, 3 o 6 cuotas) y cobrá con Ctrl+Enter.",
      "El sistema emite un remito interno no fiscal (REM-XXXXXX) y actualiza el stock al instante.",
    ],
  },
  {
    id: "ferrobot",
    titulo: "Asistente de Mostrador (Ferrobot IA)",
    rolMinimo: "TODOS",
    resumen:
      "Consulta precios, medidas, stock y recomendaciones ferreteras en lenguaje natural sin modificar la nota de venta.",
    pasos: [
      "Abrí o cerrá el panel lateral con F5 o desde el botón IA (Escape devuelve el foco al buscador).",
      "Consultá por medidas, alternativas o problemas comunes (ej. 'tengo una gotera en la canilla').",
      "Usa Groq en la nube cuando hay conectividad y cae automáticamente a Ollama local (qwen2.5:3b) sin cortar la atención.",
      "Hacé clic en 'Ver en el catálogo' en una tarjeta para seleccionar la variante exacta en el POS.",
    ],
  },
  {
    id: "cierre-caja",
    titulo: "Mi Caja y Cierre Diario",
    rolMinimo: "TODOS",
    resumen:
      "Consulta de comprobantes emitidos y arqueo diario discriminado por forma de pago.",
    pasos: [
      "Desde el riel CAJA cada vendedor visualiza únicamente sus propias ventas y su arqueo personal del período.",
      "Usá 'Ver remito' para reimprimir un comprobante interno REM-XXXXXX cuando el cliente lo solicite.",
      "El administrador accede al consolidado general del local con desglose por vendedor y puede anular ventas con reintegro automático de stock.",
    ],
  },
  {
    id: "notificaciones",
    titulo: "Bandeja de Avisos y Seguridad de Cuenta",
    rolMinimo: "TODOS",
    resumen:
      "Lectura de comunicados y correos internos enviados por el administrador y gestión segura de la contraseña propia.",
    pasos: [
      "Revisá el botón 'Avisos' en la barra superior; si hay mensajes sin leer aparece resaltado con la cantidad pendiente.",
      "Abrí la bandeja y hacé clic en 'Marcar leído' para confirmar recepción al administrador.",
      "Podés actualizar tu contraseña desde el botón 'Clave' o recuperar acceso con un código temporal de un solo uso entregado por el administrador.",
    ],
  },
  {
    id: "offline-soporte",
    titulo: "Operación Offline y Solución de Problemas",
    rolMinimo: "TODOS",
    resumen:
      "Qué hacer si se corta internet, si la IA no responde o si un producto no tiene existencias.",
    pasos: [
      "El POS, la caja y los comprobantes funcionan 100% de manera local con MySQL 9 sin depender de internet.",
      "Si el asistente Ferrobot muestra estado offline, podés seguir buscando productos por nombre o código y cobrando normalmente.",
      "Ante un stock en cero, verificá con el botón IA o con el administrador si existe una variante alternativa disponible.",
    ],
  },
];

const SECCIONES_ADMIN: SeccionAyudaDto[] = [
  {
    id: "dashboard-admin",
    titulo: "Centro de Control (Dashboard Admin y Flags)",
    rolMinimo: "ADMIN",
    resumen:
      "Al iniciar sesión como Administrador se abre el Dashboard general con estado del sistema, KPIs y tarjetas/flags de acceso a todos los módulos.",
    pasos: [
      "Revisá en la cabecera el estado en vivo de la base MySQL, el motor de IA (Groq / Ollama local / Offline) y el indicador de modo local.",
      "Usá las 13 tarjetas/flags para saltar directo a POS, Caja, Catálogo, Stock, Alertas, Proveedores, Reportes, Logs de Ingreso, Correos, Usuarios, Backups, Reglas IA y Manuales.",
      "Presioná F9 desde cualquier pantalla para volver al Dashboard Admin o F1 para ir al Punto de Venta.",
    ],
  },
  {
    id: "catalogo-inventario",
    titulo: "Catálogo, Variantes, Stock, Alertas y Proveedores",
    rolMinimo: "ADMIN",
    resumen:
      "Alta, modificación y baja lógica de categorías, marcas, productos, variantes, proveedores y movimientos de stock.",
    pasos: [
      "En CAT cada variante controla su precio de venta, costo interno (oculto al vendedor), stock actual y stock mínimo.",
      "Al crear o modificar variantes, el índice vectorial del asistente IA se sincroniza automáticamente en segundo plano.",
      "En INV registrá ingresos por compra, egresos o ajustes de inventario; las alertas de stock mínimo se actualizan dentro de la misma transacción.",
    ],
  },
  {
    id: "reportes",
    titulo: "Reportes Oficiales Exportables (Excel con logo / CSV)",
    rolMinimo: "ADMIN",
    resumen:
      "KPIs consolidados y tres reportes oficiales descargables con encabezado institucional y logo.",
    pasos: [
      "En REP seleccioná el reporte: (1) Ventas por período, (2) Reposición a proveedores o (3) Inventario valorado.",
      "Aplicá filtros por fecha, forma de pago, proveedor o categoría según corresponda.",
      "Descargá el archivo en Excel con logo (.xls) o en CSV limpio para compartir o archivar.",
    ],
  },
  {
    id: "logs-auditoria",
    titulo: "Logs de Ingreso y Auditoría de Seguridad",
    rolMinimo: "ADMIN",
    resumen:
      "Monitoreo en tiempo real de inicios de sesión, intentos fallidos, accesos denegados, cambios críticos y ventas fuera de horario.",
    pasos: [
      "Desde el Dashboard podés ver los últimos 10 logs de ingreso o entrar a SIS → Auditoría para el historial completo.",
      "Alterná entre 'Logs de ingreso y sesiones', 'Todos los eventos' y 'Solo denegados / errores'.",
      "Filtrá por usuario, resultado o rango de fechas y exportá la vista actual a CSV.",
    ],
  },
  {
    id: "correos-comunicados",
    titulo: "Envío de Correos y Comunicados al Personal",
    rolMinimo: "ADMIN",
    resumen:
      "Enviá avisos por cualquier cuestión a todo el personal, solo vendedores o a un empleado específico, con soporte 100% offline.",
    pasos: [
      "Usá el panel rápido del Dashboard o la pestaña SIS → Correos y Comunicados.",
      "Elegí el alcance (Todo el personal, Solo vendedores o Empleado individual con su email visible), prioridad y plantilla opcional.",
      "El mensaje se publica en la bandeja interna del sistema y genera un archivo de correo RFC-5322 (.eml) descargable. Si se configura SMTP, también intenta enviarlo externamente sin bloquearse si no hay internet.",
    ],
  },
  {
    id: "backups-usuarios",
    titulo: "Backups Cifrados, Restore y Gestión de Usuarios",
    rolMinimo: "ADMIN",
    resumen:
      "Respaldos completos de BD y configuración (JSON, SQL o cifrado AES-256-GCM), restauración verificada y alta/recupero de cuentas.",
    pasos: [
      "En SIS → Backups creá respaldos .enc (cifrados AES-256-GCM), .json o .sql fuera de las rutas públicas.",
      "Para restaurar un backup .json o .enc, confirmá explícitamente escribiendo RESTAURAR (se ejecuta en una sola transacción).",
      "En SIS → Usuarios podés crear empleados, desactivar cuentas o emitir códigos de recuperación temporal (un solo uso, válidos por 30 minutos).",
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
        "Opera 100% local con MySQL 9 + Ollama (qwen2.5:3b + nomic-embed-text). Si la IA o el correo SMTP no están disponibles, ventas, stock y avisos internos continúan funcionando.",
    },
    atajosTeclado: [
      { tecla: "F1", accion: "Ir al Punto de Venta (POS)" },
      { tecla: "F2", accion: "Enfocar y seleccionar el buscador del catálogo" },
      { tecla: "↓ / ↑", accion: "Recorrer productos en el listado del POS" },
      { tecla: "← / →", accion: "Cambiar de medida o variante del producto activo" },
      { tecla: "Enter", accion: "Agregar la variante seleccionada a la nota de venta" },
      { tecla: "Ctrl + Enter", accion: "Cobrar la nota de venta actual" },
      { tecla: "F5", accion: "Abrir o cerrar el asistente Ferrobot" },
      { tecla: "F9", accion: "Volver al Dashboard de Administración (solo Admin)" },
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
