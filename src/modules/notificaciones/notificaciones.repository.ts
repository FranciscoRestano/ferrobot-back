import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

export type PrioridadNotificacion = "INFO" | "AVISO" | "URGENTE";

export interface NotificacionRow extends RowDataPacket {
  id: number;
  titulo: string;
  mensaje: string;
  prioridad: PrioridadNotificacion;
  destinatario_id: number | null;
  destinatario_nombre: string | null;
  creado_por: number;
  remitente_nombre: string;
  activa: number;
  creado_en: Date | string;
  expira_en: Date | string | null;
}

export interface NotificacionMiaRow extends NotificacionRow {
  leida_en: Date | string | null;
}

export interface NotificacionEnviadaRow extends NotificacionRow {
  lecturas_count: number;
}

const CREATE_NOTIFICACIONES_SQL = `
CREATE TABLE IF NOT EXISTS \`notificaciones_internas\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`titulo\` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`mensaje\` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`prioridad\` enum('INFO','AVISO','URGENTE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INFO',
  \`destinatario_id\` int unsigned DEFAULT NULL,
  \`creado_por\` int unsigned NOT NULL,
  \`activa\` tinyint(1) NOT NULL DEFAULT '1',
  \`creado_en\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`expira_en\` datetime DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_notif_activa_destino\` (\`activa\`,\`destinatario_id\`,\`creado_en\`),
  KEY \`idx_notif_creado_por\` (\`creado_por\`),
  CONSTRAINT \`fk_notif_destinatario\` FOREIGN KEY (\`destinatario_id\`) REFERENCES \`usuarios\` (\`id\`) ON UPDATE CASCADE,
  CONSTRAINT \`fk_notif_creador\` FOREIGN KEY (\`creado_por\`) REFERENCES \`usuarios\` (\`id\`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const CREATE_LECTURAS_SQL = `
CREATE TABLE IF NOT EXISTS \`notificaciones_lecturas\` (
  \`notificacion_id\` bigint unsigned NOT NULL,
  \`usuario_id\` int unsigned NOT NULL,
  \`leida_en\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`notificacion_id\`,\`usuario_id\`),
  KEY \`idx_notif_lectura_usuario\` (\`usuario_id\`),
  CONSTRAINT \`fk_notif_lectura_notif\` FOREIGN KEY (\`notificacion_id\`) REFERENCES \`notificaciones_internas\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT \`fk_notif_lectura_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`usuarios\` (\`id\`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

let tablesReadyPromise: Promise<void> | null = null;

export async function asegurarTablasNotificaciones(): Promise<void> {
  if (!tablesReadyPromise) {
    tablesReadyPromise = (async () => {
      await pool.query(CREATE_NOTIFICACIONES_SQL);
      await pool.query(CREATE_LECTURAS_SQL);
    })().catch((err) => {
      tablesReadyPromise = null;
      throw err;
    });
  }
  return tablesReadyPromise;
}

export async function verificarDestinatarioActivoRepo(
  userId: number
): Promise<boolean> {
  const [rows] = await pool.query<Array<RowDataPacket & { id: number }>>(
    `SELECT id FROM usuarios WHERE id = ? AND activo = 1 LIMIT 1`,
    [userId]
  );
  return rows.length > 0;
}

export async function crearNotificacionRepo(input: {
  titulo: string;
  mensaje: string;
  prioridad: PrioridadNotificacion;
  destinatarioId: number | null;
  creadoPor: number;
  expiraEn: string | null;
}): Promise<number> {
  await asegurarTablasNotificaciones();
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO notificaciones_internas
       (titulo, mensaje, prioridad, destinatario_id, creado_por, activa, expira_en)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    [
      input.titulo,
      input.mensaje,
      input.prioridad,
      input.destinatarioId,
      input.creadoPor,
      input.expiraEn ? `${input.expiraEn} 23:59:59` : null,
    ]
  );
  return result.insertId;
}

export async function obtenerNotificacionPorIdRepo(
  id: number
): Promise<NotificacionRow | null> {
  await asegurarTablasNotificaciones();
  const [rows] = await pool.query<NotificacionRow[]>(
    `SELECT
       n.id,
       n.titulo,
       n.mensaje,
       n.prioridad,
       n.destinatario_id,
       dest.nombre AS destinatario_nombre,
       n.creado_por,
       rem.nombre AS remitente_nombre,
       n.activa,
       n.creado_en,
       n.expira_en
     FROM notificaciones_internas n
     INNER JOIN usuarios rem ON rem.id = n.creado_por
     LEFT JOIN usuarios dest ON dest.id = n.destinatario_id
     WHERE n.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function listarNotificacionesParaUsuarioRepo(
  userId: number,
  soloNoLeidas: boolean
): Promise<NotificacionMiaRow[]> {
  await asegurarTablasNotificaciones();
  const unreadFilter = soloNoLeidas ? "AND nl.leida_en IS NULL" : "";

  const [rows] = await pool.query<NotificacionMiaRow[]>(
    `SELECT
       n.id,
       n.titulo,
       n.mensaje,
       n.prioridad,
       n.destinatario_id,
       dest.nombre AS destinatario_nombre,
       n.creado_por,
       rem.nombre AS remitente_nombre,
       n.activa,
       n.creado_en,
       n.expira_en,
       nl.leida_en
     FROM notificaciones_internas n
     INNER JOIN usuarios rem ON rem.id = n.creado_por
     LEFT JOIN usuarios dest ON dest.id = n.destinatario_id
     LEFT JOIN notificaciones_lecturas nl
       ON nl.notificacion_id = n.id AND nl.usuario_id = ?
     WHERE n.activa = 1
       AND (n.expira_en IS NULL OR n.expira_en >= NOW())
       AND (n.destinatario_id IS NULL OR n.destinatario_id = ?)
       ${unreadFilter}
     ORDER BY FIELD(n.prioridad, 'URGENTE', 'AVISO', 'INFO'), n.creado_en DESC, n.id DESC`,
    [userId, userId]
  );
  return rows;
}

export async function marcarNotificacionLeidaRepo(
  notificacionId: number,
  userId: number
): Promise<void> {
  await asegurarTablasNotificaciones();
  await pool.query(
    `INSERT IGNORE INTO notificaciones_lecturas (notificacion_id, usuario_id)
     VALUES (?, ?)`,
    [notificacionId, userId]
  );
}

export async function listarNotificacionesEnviadasRepo(): Promise<
  NotificacionEnviadaRow[]
> {
  await asegurarTablasNotificaciones();
  const [rows] = await pool.query<NotificacionEnviadaRow[]>(
    `SELECT
       n.id,
       n.titulo,
       n.mensaje,
       n.prioridad,
       n.destinatario_id,
       dest.nombre AS destinatario_nombre,
       n.creado_por,
       rem.nombre AS remitente_nombre,
       n.activa,
       n.creado_en,
       n.expira_en,
       COUNT(nl.usuario_id) AS lecturas_count
     FROM notificaciones_internas n
     INNER JOIN usuarios rem ON rem.id = n.creado_por
     LEFT JOIN usuarios dest ON dest.id = n.destinatario_id
     LEFT JOIN notificaciones_lecturas nl ON nl.notificacion_id = n.id
     WHERE n.activa = 1
     GROUP BY
       n.id, n.titulo, n.mensaje, n.prioridad, n.destinatario_id,
       dest.nombre, n.creado_por, rem.nombre, n.activa, n.creado_en, n.expira_en
     ORDER BY n.creado_en DESC, n.id DESC`
  );
  return rows;
}

export async function desactivarNotificacionRepo(id: number): Promise<boolean> {
  await asegurarTablasNotificaciones();
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE notificaciones_internas SET activa = 0 WHERE id = ? AND activa = 1`,
    [id]
  );
  return result.affectedRows > 0;
}
