import type { Server } from "node:http";
import { app } from "./app";
import { env } from "./config/env";
import { closePool } from "./db/pool";
import { asegurarTablaAuditoria } from "./modules/auditoria";
import {
  asegurarTablaPasswordReset,
  asegurarUsuariosIniciales,
} from "./modules/auth";
import { refrescarCacheAgente } from "./modules/ferreteria-agent";
import { asegurarTablasNotificaciones } from "./modules/notificaciones";

let httpServer: Server | null = null;

async function iniciar(): Promise<void> {
  try {
    await asegurarTablaAuditoria();
    await asegurarTablasNotificaciones();
    await asegurarTablaPasswordReset();
    if (!env.isProduction) {
      const seeded = await asegurarUsuariosIniciales();
      if (seeded > 0) {
        console.log(
          `[DB] Contraseñas de desarrollo inicializadas para ${seeded} usuario(s).`
        );
      }
    }
  } catch (err) {
    console.warn(`[DB] No se pudieron verificar tablas auxiliares: ${String(err)}`);
  }

  try {
    const cachedVectors = await refrescarCacheAgente();
    console.log(`[Cache] Precarga inicial: ${cachedVectors} vectores.`);
  } catch (err) {
    console.warn(
      `[Cache] No se pudo precargar la caché vectorial: ${String(err)}`
    );
  }

  httpServer = app.listen(env.port, env.host, () => {
    console.log(
      `[API] Escuchando en http://${env.host}:${env.port} (${env.nodeEnv})`
    );
  });
  httpServer.headersTimeout = 15_000;
  httpServer.requestTimeout = 130_000;
  httpServer.keepAliveTimeout = 5_000;
}

async function apagar(signal: string): Promise<void> {
  console.log(`[API] Señal ${signal} recibida. Cerrando servidor...`);
  if (httpServer) {
    await new Promise<void>((resolve) => {
      httpServer?.close(() => resolve());
    });
  }
  await closePool();
  process.exit(0);
}

process.on("SIGINT", () => {
  void apagar("SIGINT");
});

process.on("SIGTERM", () => {
  void apagar("SIGTERM");
});

iniciar().catch((err) => {
  console.error("Error fatal al iniciar el servidor:", err);
  process.exit(1);
});
