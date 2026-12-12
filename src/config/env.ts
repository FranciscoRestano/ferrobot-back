import path from "node:path";
import dotenv from "dotenv";

/**
 * Raíz de backend/.
 * - En desarrollo (tsx): src/config/env.ts -> ../..
 * - Compilado (dist): dist/config/env.js -> ../..
 */
export const PROJECT_ROOT = path.resolve(__dirname, "../..");

// Única carga de .env en todo el backend.
dotenv.config({ path: path.join(PROJECT_ROOT, ".env") });

function numero(valor: string | undefined, fallback: number): number {
  if (valor === undefined || valor.trim() === "") return fallback;
  const parsed = Number(valor);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const env = {
  port: numero(process.env.PORT, 3000),
  host: "0.0.0.0",
  jsonBodyLimit: "2mb",
} as const;
