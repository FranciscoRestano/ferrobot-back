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

  const { rows, total } = await listarAuditoriaRepo({
    ...(query.accion ? { accion: query.accion } : {}),
    ...(query.entidad ? { entidad: query.entidad } : {}),
    ...(query.resultado ? { resultado: query.resultado } : {}),
    ...(query.usuarioId !== undefined ? { usuarioId: query.usuarioId } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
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

export async function obtenerResumenAuditoria() {
  const { kpis, ultimosEventos } = await obtenerResumenAuditoriaRepo();
  return {
    ultimas24h: {
      loginsExitosos: Number(kpis.logins_exitosos_24h ?? 0),
      loginsFallidos: Number(kpis.logins_fallidos_24h ?? 0),
      accesosDenegados: Number(kpis.accesos_denegados_24h ?? 0),
      ventasRegistradas: Number(kpis.ventas_registradas_24h ?? 0),
      ventasAnuladas: Number(kpis.ventas_anuladas_24h ?? 0),
    },
    ultimosEventos: ultimosEventos.map(mapAuditoriaRow),
  };
}
