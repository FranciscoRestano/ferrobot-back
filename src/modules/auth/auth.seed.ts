import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db/pool";

const BCRYPT_ROUNDS = 10;

interface PendientesRow extends RowDataPacket {
  pendientes: number;
}

/**
 * Reemplaza los hashes placeholder del dump inicial ($2b$10$DEVPLACEHOLDERHASH...)
 * por hashes bcrypt reales de desarrollo sin sobrescribir jamás contraseñas reales.
 */
export async function asegurarUsuariosIniciales(
  verbose = false
): Promise<number> {
  const [rows] = await pool.query<PendientesRow[]>(
    `SELECT COUNT(*) AS pendientes
     FROM usuarios
     WHERE password_hash LIKE '$2b$10$DEVPLACEHOLDERHASH%'`
  );

  const pendientes = Number(rows[0]?.pendientes ?? 0);
  if (pendientes === 0) {
    return 0;
  }

  const adminPass = process.env.SEED_ADMIN_PASSWORD || "Admin1234!";
  const vendedorPass = process.env.SEED_VENDEDOR_PASSWORD || "Vendedor1234!";

  const adminHash = await bcrypt.hash(adminPass, BCRYPT_ROUNDS);
  const vendedorHash = await bcrypt.hash(vendedorPass, BCRYPT_ROUNDS);

  const updates: Array<{ username: string; hash: string }> = [
    { username: "admin", hash: adminHash },
    { username: "fran", hash: vendedorHash },
    { username: "guille", hash: vendedorHash },
    { username: "pedro", hash: vendedorHash },
  ];

  let updatedCount = 0;
  for (const item of updates) {
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE usuarios
       SET password_hash = ?
       WHERE username = ?
         AND password_hash LIKE '$2b$10$DEVPLACEHOLDERHASH%'`,
      [item.hash, item.username]
    );
    if (result.affectedRows > 0) {
      updatedCount += result.affectedRows;
    }
    if (verbose) {
      console.log(
        `[SeedUsers] ${item.username}: ${
          result.affectedRows > 0
            ? "password_hash actualizado"
            : "sin cambios (ya tiene hash real o no existe)"
        }`
      );
    }
  }

  return updatedCount;
}
