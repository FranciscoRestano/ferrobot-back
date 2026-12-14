import bcrypt from "bcryptjs";
import type { ResultSetHeader } from "mysql2/promise";
import { closePool, pool } from "../db/pool";

const BCRYPT_ROUNDS = 10;

async function seedUsers(): Promise<void> {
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

  for (const item of updates) {
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE usuarios
       SET password_hash = ?
       WHERE username = ?
         AND password_hash LIKE '$2b$10$DEVPLACEHOLDERHASH%'`,
      [item.hash, item.username]
    );
    console.log(
      `[SeedUsers] ${item.username}: ${
        result.affectedRows > 0
          ? "password_hash actualizado"
          : "sin cambios (ya tiene hash real o no existe)"
      }`
    );
  }
}

seedUsers()
  .then(async () => {
    await closePool();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("[SeedUsers] Error al inicializar contraseñas:", err);
    await closePool();
    process.exit(1);
  });
