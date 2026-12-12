import { app } from "./app";
import { env } from "./config/env";
import { refrescarCacheAgente } from "./modules/ferreteria-agent";

async function iniciar(): Promise<void> {
  try {
    const cachedVectors = await refrescarCacheAgente();
    console.log(`[Cache] Precarga inicial: ${cachedVectors} vectores.`);
  } catch (err) {
    console.warn(
      `[Cache] No se pudo precargar la caché vectorial: ${String(err)}`
    );
  }

  app.listen(env.port, env.host, () => {
    console.log(`[API] Escuchando en http://${env.host}:${env.port}`);
  });
}

iniciar().catch((err) => {
  console.error("Error fatal al iniciar el servidor:", err);
  process.exit(1);
});
