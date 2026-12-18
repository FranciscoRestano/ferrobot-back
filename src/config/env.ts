import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";

/**
 * Raíz de ferrobot-back/.
 * - En desarrollo (tsx): src/config/env.ts -> ../..
 * - Compilado (dist): dist/config/env.js -> ../..
 */
export const PROJECT_ROOT = path.resolve(__dirname, "../..");

// Única carga de .env en todo el backend.
dotenv.config({ path: path.join(PROJECT_ROOT, ".env") });

function numero(valor: string | undefined, fallback: number): number {
  if (valor === undefined || valor.trim() === "") return fallback;
  const parsed = Number(valor);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function numeroNoNegativo(valor: string | undefined, fallback: number): number {
  if (valor === undefined || valor.trim() === "") return fallback;
  const parsed = Number(valor);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function numeroConSigno(valor: string | undefined, fallback: number): number {
  if (valor === undefined || valor.trim() === "") return fallback;
  const parsed = Number(valor);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseCorsOrigins(raw: string | undefined): string[] {
  const defaults = ["http://localhost:5173", "http://127.0.0.1:5173"];
  if (!raw || !raw.trim()) return defaults;

  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== "*");

  return origins.length > 0 ? origins : defaults;
}

function resolveJwtSecret(isProduction: boolean): string {
  const configured = (process.env.JWT_SECRET || "").trim();
  if (configured.length >= 32) {
    return configured;
  }

  if (isProduction) {
    throw new Error(
      "JWT_SECRET debe estar definida y tener al menos 32 caracteres en producción."
    );
  }

  if (configured.length > 0) {
    console.warn(
      "[Config] JWT_SECRET tiene menos de 32 caracteres. Se recomienda usar un secreto más largo."
    );
    return configured;
  }

  console.warn(
    "[Config] JWT_SECRET no definida; generando secreto efímero para desarrollo (las sesiones no sobrevivirán reinicios)."
  );
  return crypto.randomBytes(32).toString("hex");
}

function resolveBackupsDir(): string {
  const configured = (process.env.BACKUPS_DIR || "").trim();
  if (!configured) {
    return path.join(PROJECT_ROOT, "backups");
  }
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(PROJECT_ROOT, configured);
}

function resolveOutboxDir(): string {
  const configured = (process.env.OUTBOX_DIR || "").trim();
  if (!configured) {
    return path.join(PROJECT_ROOT, "outbox");
  }
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(PROJECT_ROOT, configured);
}

const nodeEnv = (process.env.NODE_ENV || "development").trim();
const isProduction = nodeEnv === "production";
const jwtSecret = resolveJwtSecret(isProduction);

export const env = {
  nodeEnv,
  isProduction,
  port: numero(process.env.PORT, 3000),
  host: "0.0.0.0",
  trustProxy: (process.env.TRUST_PROXY || "false").trim().toLowerCase() === "true",
  jsonBodyLimit: (process.env.JSON_BODY_LIMIT || "1mb").trim(),
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS),
  db: {
    host: (process.env.DB_HOST || "127.0.0.1").trim(),
    port: numero(process.env.DB_PORT, 3306),
    user: (process.env.DB_USER || "root").trim(),
    password: process.env.DB_PASSWORD ?? "",
    database: (process.env.DB_NAME || "ferreteria_pos").trim(),
    connectionLimit: numero(process.env.DB_CONNECTION_LIMIT, 10),
    allowPublicKeyRetrieval:
      (process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL || "true")
        .trim()
        .toLowerCase() !== "false",
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: (process.env.JWT_EXPIRES_IN || "8h").trim(),
    cookieName: (process.env.AUTH_COOKIE_NAME || "ferrobot_session").trim(),
    issuer: "ferrobot-api",
    audience: "ferrobot-client",
  },
  rateLimit: {
    windowMs: numero(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: numero(process.env.RATE_LIMIT_MAX, 300),
    authWindowMs: numero(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    authMax: numero(process.env.AUTH_RATE_LIMIT_MAX, 10),
    aiWindowMs: numero(process.env.AI_RATE_LIMIT_WINDOW_MS, 60 * 1000),
    aiMax: numero(process.env.AI_RATE_LIMIT_MAX, 20),
    groqPerMin: numero(process.env.GROQ_RATE_LIMIT_PER_MIN, 25),
  },
  backupsDir: resolveBackupsDir(),
  backupsSecret: (process.env.BACKUP_ENCRYPTION_KEY || "").trim() || jwtSecret,
  outboxDir: resolveOutboxDir(),
  smtp: {
    host: (process.env.SMTP_HOST || "").trim(),
    port: numero(process.env.SMTP_PORT, 587),
    secure: (process.env.SMTP_SECURE || "false").trim().toLowerCase() === "true",
    user: (process.env.SMTP_USER || "").trim(),
    pass: process.env.SMTP_PASS ?? "",
    from: (process.env.SMTP_FROM || "no-reply@ferreteria.local").trim(),
    timeoutMs: numero(process.env.SMTP_TIMEOUT_MS, 4000),
  },
  security: {
    businessHoursStart: numeroNoNegativo(process.env.BUSINESS_HOURS_START, 7),
    businessHoursEnd: numeroNoNegativo(process.env.BUSINESS_HOURS_END, 21),
  },
  payments: {
    cashDiscountPct: numeroNoNegativo(process.env.PAYMENT_CASH_DISCOUNT_PCT, 10),
    transferAdjustmentPct: numeroConSigno(process.env.PAYMENT_TRANSFER_ADJ_PCT, 0),
    cardSurchargeByInstallments: {
      1: numeroConSigno(process.env.PAYMENT_CARD_1_PCT, 0),
      3: numeroConSigno(process.env.PAYMENT_CARD_3_PCT, 10),
      6: numeroConSigno(process.env.PAYMENT_CARD_6_PCT, 20),
    },
  },
} as const;
