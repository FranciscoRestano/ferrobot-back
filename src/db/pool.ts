import mysql, { type Pool, type PoolConnection } from "mysql2/promise";
import { env } from "../config/env";

export const pool: Pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  namedPlaceholders: false,
  decimalNumbers: false,
  charset: "utf8mb4",
  allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
});

export async function pingDb(): Promise<void> {
  await pool.query("SELECT 1");
}

/**
 * Ejecuta una operación dentro de una transacción InnoDB con rollback automático.
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (rollbackErr) {
      console.error("[DB] Error al ejecutar rollback:", rollbackErr);
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
