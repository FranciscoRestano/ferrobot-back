import type { RowDataPacket } from "mysql2/promise";
import { env } from "../../config/env";
import { pool } from "../../db/pool";

export type ResultadoAuditoria = "OK" | "ERROR" | "DENEGADO";

export interface AuditoriaLogRow extends RowDataPacket {
  id: number;
  fecha: Date | string;
  usuario_id: number | null;
  username: string | null;
  rol: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  resultado: ResultadoAuditoria;
  ip: string | null;
  detalle: string | null;
}

export interface AuditoriaResumenRow extends RowDataPacket {
  logins_exitosos_24h: number;
  logins_fallidos_24h: number;
  accesos_denegados_24h: number;
  ventas_registradas_24h: number;
  ventas_anuladas_24h: number;
}

export interface ActividadAnomalaRow extends RowDataPacket {
  ajustes_stock_24h: number;
  ventas_fuera_horario_24h: number;
}

const CREATE_AUDITORIA_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS \`auditoria_logs\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`fecha\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`usuario_id\` int unsigned DEFAULT NULL,
  \`username\` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`rol\` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`accion\` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`entidad\` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`entidad_id\` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`resultado\` enum('OK','ERROR','DENEGADO') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OK',
  \`ip\` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  \`detalle\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_auditoria_fecha\` (\`fecha\`),
  KEY \`idx_auditoria_accion\` (\`accion\`),
  KEY \`idx_auditoria_usuario\` (\`usuario_id\`),
  KEY \`idx_auditoria_resultado\` (\`resultado\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

let tableReadyPromise: Promise<void> | null = null;

export async function asegurarTablaAuditoria(): Promise<void> {
  if (!tableReadyPromise) {
    tableReadyPromise = pool
      .query(CREATE_AUDITORIA_TABLE_SQL)
      .then(() => undefined)
      .catch((err) => {
        tableReadyPromise = null;
        throw err;
      });
  }
  return tableReadyPromise;
}

export async function insertarAuditoriaRepo(entry: {
  usuarioId: number | null;
  username: string | null;
  rol: string | null;
  accion: string;
  entidad: string;
  entidadId: string | null;
  resultado: ResultadoAuditoria;
  ip: string | null;
  detalle: string | null;
}): Promise<void> {
  await asegurarTablaAuditoria();
  await pool.query(
    `INSERT INTO auditoria_logs
       (usuario_id, username, rol, accion, entidad, entidad_id, resultado, ip, detalle)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.usuarioId,
      entry.username,
      entry.rol,
      entry.accion,
      entry.entidad,
      entry.entidadId,
      entry.resultado,
      entry.ip,
      entry.detalle,
    ]
  );
}

export const AUTH_ACCESS_ACTIONS = [
  "AUTH_LOGIN",
  "AUTH_LOGIN_FALLIDO",
  "AUTH_LOGOUT",
  "AUTH_CHANGE_PASSWORD",
  "AUTH_RESET_PASSWORD_TOKEN",
  "ACCESO_DENEGADO",
] as const;

const LOGIN_SUMMARY_ACTIONS = [
  "AUTH_LOGIN",
  "AUTH_LOGIN_FALLIDO",
  "AUTH_LOGOUT",
  "ACCESO_DENEGADO",
] as const;

export async function listarAuditoriaRepo(filtros: {
  accion?: string;
  entidad?: string;
  resultado?: ResultadoAuditoria;
  usuarioId?: number;
  from?: string;
  to?: string;
  soloAccesos?: boolean;
  limit: number;
  offset: number;
}): Promise<{ rows: AuditoriaLogRow[]; total: number }> {
  await asegurarTablaAuditoria();

  const where: string[] = [];
  const params: unknown[] = [];

  if (filtros.accion) {
    where.push("accion = ?");
    params.push(filtros.accion);
  }
  if (filtros.soloAccesos) {
    const placeholders = AUTH_ACCESS_ACTIONS.map(() => "?").join(", ");
    where.push(`accion IN (${placeholders})`);
    params.push(...AUTH_ACCESS_ACTIONS);
  }
  if (filtros.entidad) {
    where.push("entidad = ?");
    params.push(filtros.entidad);
  }
  if (filtros.resultado) {
    where.push("resultado = ?");
    params.push(filtros.resultado);
  }
  if (filtros.usuarioId !== undefined) {
    where.push("usuario_id = ?");
    params.push(filtros.usuarioId);
  }
  if (filtros.from) {
    where.push("fecha >= ?");
    params.push(`${filtros.from} 00:00:00`);
  }
  if (filtros.to) {
    where.push("fecha <= ?");
    params.push(`${filtros.to} 23:59:59`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM auditoria_logs ${whereClause}`,
    params
  );

  const [rows] = await pool.query<AuditoriaLogRow[]>(
    `SELECT id, fecha, usuario_id, username, rol, accion, entidad, entidad_id, resultado, ip, detalle
     FROM auditoria_logs
     ${whereClause}
     ORDER BY fecha DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, filtros.limit, filtros.offset]
  );

  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function obtenerResumenAuditoriaRepo(): Promise<{
  kpis: AuditoriaResumenRow;
  anomalias: ActividadAnomalaRow;
  ultimosEventos: AuditoriaLogRow[];
  ultimosIngresos: AuditoriaLogRow[];
}> {
  await asegurarTablaAuditoria();

  const [kpiRows] = await pool.query<AuditoriaResumenRow[]>(
    `SELECT
       SUM(CASE WHEN accion = 'AUTH_LOGIN' AND resultado = 'OK' THEN 1 ELSE 0 END) AS logins_exitosos_24h,
       SUM(CASE WHEN accion = 'AUTH_LOGIN_FALLIDO' THEN 1 ELSE 0 END) AS logins_fallidos_24h,
       SUM(CASE WHEN accion = 'ACCESO_DENEGADO' THEN 1 ELSE 0 END) AS accesos_denegados_24h,
       SUM(CASE WHEN accion = 'VENTA_CREAR' AND resultado = 'OK' THEN 1 ELSE 0 END) AS ventas_registradas_24h,
       SUM(CASE WHEN accion = 'VENTA_ANULAR' AND resultado = 'OK' THEN 1 ELSE 0 END) AS ventas_anuladas_24h
     FROM auditoria_logs
     WHERE fecha >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`
  );

  const [anomaliaRows] = await pool.query<ActividadAnomalaRow[]>(
    `SELECT
       (SELECT COUNT(*)
        FROM movimientos_stock
        WHERE tipo = 'AJUSTE'
          AND fecha >= DATE_SUB(NOW(), INTERVAL 24 HOUR)) AS ajustes_stock_24h,
       (SELECT COUNT(*)
        FROM ventas
        WHERE estado = 'CONFIRMADA'
          AND fecha >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
          AND (HOUR(fecha) < ? OR HOUR(fecha) >= ?)) AS ventas_fuera_horario_24h`,
    [env.security.businessHoursStart, env.security.businessHoursEnd]
  );

  const [ultimosEventos] = await pool.query<AuditoriaLogRow[]>(
    `SELECT id, fecha, usuario_id, username, rol, accion, entidad, entidad_id, resultado, ip, detalle
     FROM auditoria_logs
     ORDER BY fecha DESC, id DESC
     LIMIT 10`
  );

  const loginPlaceholders = LOGIN_SUMMARY_ACTIONS.map(() => "?").join(", ");
  const [ultimosIngresos] = await pool.query<AuditoriaLogRow[]>(
    `SELECT id, fecha, usuario_id, username, rol, accion, entidad, entidad_id, resultado, ip, detalle
     FROM auditoria_logs
     WHERE accion IN (${loginPlaceholders})
     ORDER BY fecha DESC, id DESC
     LIMIT 10`,
    [...LOGIN_SUMMARY_ACTIONS]
  );

  return {
    kpis: kpiRows[0]!,
    anomalias: anomaliaRows[0]!,
    ultimosEventos,
    ultimosIngresos,
  };
}
