import { closePool } from "../db/pool";
import { asegurarUsuariosIniciales } from "../modules/auth/auth.seed";

asegurarUsuariosIniciales(true)
  .then(async (updated) => {
    console.log(`[SeedUsers] Finalizado (${updated} usuario(s) actualizado(s)).`);
    await closePool();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("[SeedUsers] Error al inicializar contraseñas:", err);
    await closePool();
    process.exit(1);
  });
