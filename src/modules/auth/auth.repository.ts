import type {
  PoolConnection,
  ResultSetHeader,
  RowDataPacket,
} from "mysql2/promise";
import { pool } from "../../db/pool";
import type { UserRole } from "../../middlewares/auth";

export interface UsuarioConHashRow extends RowDataPacket {
  id: number;
  nombre: string;
  username: string;
  email: string;
  password_hash: string;
  rol: UserRole;
  activo: number;
}

interface PasswordResetTokenRow extends RowDataPacket {
  id: number;
  usuario_id: number;
  username: string;
  activo: number;
  vigente: number;
}

const CREATE_PASSWORD_RESET_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS \`password_reset_tokens\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`usuario_id\` int unsigned NOT NULL,
  \`token_hash\` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  \`creado_por\` int unsigned NOT NULL,
  \`expira_en\` datetime NOT NULL,
  \`usado_en\` datetime DEFAULT NULL,
  \`creado_en\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_reset_token_hash\` (\`token_hash\`),
  KEY \`idx_reset_usuario_activo\` (\`usuario_id\`, \`usado_en\`, \`expira_en\`),
  CONSTRAINT \`fk_reset_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT \`fk_reset_creador\` FOREIGN KEY (\`creado_por\`) REFERENCES \`usuarios\` (\`id\`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

let resetTableReadyPromise: Promise<void> | null = null;

export async function asegurarTablaPasswordReset(): Promise<void> {
  if (!resetTableReadyPromise) {
    resetTableReadyPromise = pool
      .query(CREATE_PASSWORD_RESET_TABLE_SQL)
      .then(() => undefined)
      .catch((err) => {
        resetTableReadyPromise = null;
        throw err;
      });
  }
  return resetTableReadyPromise;
}

export async function guardarTokenResetPasswordRepo(params: {
  usuarioId: number;
  tokenHash: string;
  creadoPor: number;
  ttlMinutes: number;
}): Promise<Date> {
  await asegurarTablaPasswordReset();

  await pool.query(
    `UPDATE password_reset_tokens
     SET usado_en = NOW()
     WHERE usuario_id = ? AND usado_en IS NULL`,
    [params.usuarioId]
  );

  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO password_reset_tokens (usuario_id, token_hash, creado_por, expira_en)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
    [params.usuarioId, params.tokenHash, params.creadoPor, params.ttlMinutes]
  );

  const [rows] = await pool.query<Array<RowDataPacket & { expira_en: Date | string }>>(
    `SELECT expira_en FROM password_reset_tokens WHERE id = ? LIMIT 1`,
    [result.insertId]
  );

  const rawExp = rows[0]?.expira_en;
  return rawExp instanceof Date
    ? rawExp
    : new Date(rawExp ?? Date.now() + params.ttlMinutes * 60_000);
}

export async function consumirTokenResetPasswordTx(
  conn: PoolConnection,
  tokenHash: string,
  nuevoPasswordHash: string
): Promise<{ userId: number; username: string } | null> {
  const [rows] = await conn.query<PasswordResetTokenRow[]>(
    `SELECT
       prt.id,
       prt.usuario_id,
       u.username,
       u.activo,
       (prt.usado_en IS NULL AND prt.expira_en > NOW()) AS vigente
     FROM password_reset_tokens prt
     INNER JOIN usuarios u ON u.id = prt.usuario_id
     WHERE prt.token_hash = ?
     LIMIT 1
     FOR UPDATE`,
    [tokenHash]
  );

  const row = rows[0];
  if (!row || Number(row.vigente) !== 1 || row.activo !== 1) {
    return null;
  }

  await conn.query(
    `UPDATE usuarios SET password_hash = ? WHERE id = ?`,
    [nuevoPasswordHash, row.usuario_id]
  );

  await conn.query(
    `UPDATE password_reset_tokens SET usado_en = NOW() WHERE id = ?`,
    [row.id]
  );

  return { userId: row.usuario_id, username: row.username };
}

export async function buscarUsuarioPorCredencial(
  identifier: string
): Promise<UsuarioConHashRow | null> {
  const [rows] = await pool.query<UsuarioConHashRow[]>(
    `SELECT id, nombre, username, email, password_hash, rol, activo
     FROM usuarios
     WHERE username = ? OR email = ?
     LIMIT 1`,
    [identifier, identifier]
  );
  return rows[0] ?? null;
}

export async function buscarUsuarioPorIdConHash(
  userId: number
): Promise<UsuarioConHashRow | null> {
  const [rows] = await pool.query<UsuarioConHashRow[]>(
    `SELECT id, nombre, username, email, password_hash, rol, activo
     FROM usuarios
     WHERE id = ?
     LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

export async function actualizarPasswordHash(
  userId: number,
  passwordHash: string
): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE usuarios
     SET password_hash = ?
     WHERE id = ?`,
    [passwordHash, userId]
  );
  return result.affectedRows > 0;
}
