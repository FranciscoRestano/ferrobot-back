import { toCsv } from "../../shared/csv";
import { parsePagination } from "../../shared/pagination";
import {
  insertarAuditoriaRepo,
  listarAuditoriaRepo,
  obtenerResumenAuditoriaRepo,
  type AuditoriaLogRow,
  type ResultadoAuditoria,
} from "./auditoria.repository";
import type { ListarAuditoriaQuery } from "./auditoria.schemas";

export interface RegistrarAuditoriaInput {
  usuarioId?: number | null;
  username?: string | null;
  rol?: string | null;
  accion: string;
  entidad: string;
  entidadId?: string | number | null;
  resultado?: ResultadoAuditoria;
  ip?: string | null;
  detalle?: string | null;
}

export interface AuditoriaLogDto {
  id: number;
  at: Date | string;
  userId: number | null;
  username: string | null;
  role: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  result: ResultadoAuditoria;
  ip: string | null;
  detail: string | null;
}

function truncateOrNull(val: string | null | undefined, maxLen: number): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function mapAuditoriaRow(row: AuditoriaLogRow): AuditoriaLogDto {
  return {
    id: row.id,
    at: row.fecha,
    userId: row.usuario_id,
    username: row.username,
    role: row.rol,
    action: row.accion,
    entity: row.entidad,
    entityId: row.entidad_id,
    result: row.resultado,
    ip: row.ip,
    detail: row.detalle,
  };
}

/**
 * Registra un evento de auditoría en MySQL de forma tolerante a fallos
 * para nunca bloquear la operación principal de mostrador.
 */
export async function registrarAuditoria(
  input: RegistrarAuditoriaInput
): Promise<void> {
  try {
    await insertarAuditoriaRepo({
      usuarioId: input.usuarioId ?? null,
      username: truncateOrNull(input.username, 60),
      rol: truncateOrNull(input.rol, 20),
      accion: input.accion.trim().slice(0, 60),
      entidad: input.entidad.trim().slice(0, 50),
      entidadId:
        input.entidadId !== undefined && input.entidadId !== null
          ? String(input.entidadId).slice(0, 80)
          : null,
      resultado: input.resultado ?? "OK",
      ip: truncateOrNull(input.ip, 64),
      detalle: truncateOrNull(input.detalle, 255),
    });
  } catch (err) {
    console.warn("[Auditoria] No se pudo persistir el log:", err);
  }
}

export async function listarAuditoria(query: ListarAuditoriaQuery) {
  const { page, limit, offset } = parsePagination(
    query.page,
    query.limit,
    100,
    50
  );

  const soloAccesos =
    query.soloAccesos === "1" || query.soloAccesos === "true";

  const { rows, total } = await listarAuditoriaRepo({
    ...(query.accion ? { accion: query.accion } : {}),
    ...(query.entidad ? { entidad: query.entidad } : {}),
    ...(query.resultado ? { resultado: query.resultado } : {}),
    ...(query.usuarioId !== undefined ? { usuarioId: query.usuarioId } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    ...(soloAccesos ? { soloAccesos: true } : {}),
    limit,
    offset,
  });

  const items = rows.map(mapAuditoriaRow);

  if (query.format === "csv") {
    const csv = toCsv(
      [
        "ID",
        "Fecha",
        "Usuario ID",
        "Usuario",
        "Rol",
        "Acción",
        "Entidad",
        "Entidad ID",
        "Resultado",
        "IP",
        "Detalle",
      ],
      items.map((item) => [
        item.id,
        item.at instanceof Date ? item.at.toISOString() : String(item.at),
        item.userId ?? "",
        item.username ?? "",
        item.role ?? "",
        item.action,
        item.entity,
        item.entityId ?? "",
        item.result,
        item.ip ?? "",
        item.detail ?? "",
      ])
    );
    return { format: "csv" as const, filename: "auditoria-logs.csv", csv };
  }

  return {
    format: "json" as const,
    data: {
      items,
      pagination: { page, limit, total },
    },
  };
}

export interface AlertaSeguridadDto {
  codigo: string;
  severidad: "ALTA" | "MEDIA" | "INFO";
  mensaje: string;
  cantidad: number;
}

export async function obtenerResumenAuditoria() {
  const { kpis, anomalias, ultimosEventos, ultimosIngresos } =
    await obtenerResumenAuditoriaRepo();
  const loginsExitosos = Number(kpis.logins_exitosos_24h ?? 0);
  const loginsFallidos = Number(kpis.logins_fallidos_24h ?? 0);
  const accesosDenegados = Number(kpis.accesos_denegados_24h ?? 0);
  const ventasRegistradas = Number(kpis.ventas_registradas_24h ?? 0);
  const ventasAnuladas = Number(kpis.ventas_anuladas_24h ?? 0);
  const ajustesStock = Number(anomalias.ajustes_stock_24h ?? 0);
  const ventasFueraHorario = Number(anomalias.ventas_fuera_horario_24h ?? 0);

  const alertasSeguridad: AlertaSeguridadDto[] = [];
  if (loginsFallidos >= 3) {
    alertasSeguridad.push({
      codigo: "LOGINS_FALLIDOS_REITERADOS",
      severidad: loginsFallidos >= 10 ? "ALTA" : "MEDIA",
      mensaje: `Se detectaron ${loginsFallidos} intentos de inicio de sesión fallidos en las últimas 24 h.`,
      cantidad: loginsFallidos,
    });
  }
  if (accesosDenegados >= 1) {
    alertasSeguridad.push({
      codigo: "ACCESOS_DENEGADOS_RBAC",
      severidad: accesosDenegados >= 5 ? "ALTA" : "MEDIA",
      mensaje: `Se registraron ${accesosDenegados} intentos de acceso denegados por rol (403) en las últimas 24 h.`,
      cantidad: accesosDenegados,
    });
  }
  if (ventasFueraHorario >= 1) {
    alertasSeguridad.push({
      codigo: "VENTAS_FUERA_DE_HORARIO",
      severidad: "MEDIA",
      mensaje: `Se registraron ${ventasFueraHorario} venta(s) fuera del horario comercial configurado en las últimas 24 h.`,
      cantidad: ventasFueraHorario,
    });
  }
  if (ajustesStock >= 1) {
    alertasSeguridad.push({
      codigo: "AJUSTES_MANUALES_STOCK",
      severidad: "INFO",
      mensaje: `Se realizaron ${ajustesStock} ajuste(s) manual(es) de inventario en las últimas 24 h.`,
      cantidad: ajustesStock,
    });
  }

  return {
    ultimas24h: {
      loginsExitosos,
      loginsFallidos,
      accesosDenegados,
      ventasRegistradas,
      ventasAnuladas,
      ajustesStock,
      ventasFueraHorario,
    },
    alertasSeguridad,
    ultimosEventos: ultimosEventos.map(mapAuditoriaRow),
    ultimosIngresos: ultimosIngresos.map(mapAuditoriaRow),
  };
}
