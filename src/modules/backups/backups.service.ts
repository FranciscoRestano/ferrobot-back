import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mysql, { type PoolConnection, type RowDataPacket } from "mysql2/promise";
import { env } from "../../config/env";
import { pool, withTransaction } from "../../db/pool";
import { BadRequestError, NotFoundError } from "../../shared/errors";
import { asegurarTablaPasswordReset } from "../auth";
import { invalidarCacheAgente } from "../ferreteria-agent";
import { config as agentConfig } from "../ferreteria-agent/agent.config";
import { asegurarTablasNotificaciones } from "../notificaciones";

const BACKUP_FILE_REGEX = /^backup-[0-9TZ-]+\.(json|sql|enc)$/;

const CORE_BACKUP_TABLES = [
  "usuarios",
  "categorias",
  "marcas",
  "proveedores",
  "productos",
  "variantes",
  "reglas_de_negocio",
  "ventas",
  "detalle_venta",
  "movimientos_stock",
  "alertas_stock",
  "base_conocimiento",
] as const;

const OPTIONAL_BACKUP_TABLES = [
  "notificaciones_internas",
  "notificaciones_lecturas",
  "correos_despacho",
] as const;

const ALL_BACKUP_TABLES = [
  ...CORE_BACKUP_TABLES,
  ...OPTIONAL_BACKUP_TABLES,
] as const;

type BackupTable = (typeof ALL_BACKUP_TABLES)[number];
export type BackupFormat = "json" | "sql" | "enc";

const TABLE_COLUMNS: Record<BackupTable, readonly string[]> = {
  usuarios: [
    "id",
    "nombre",
    "username",
    "email",
    "password_hash",
    "rol",
    "activo",
    "creado_en",
    "actualizado_en",
  ],
  categorias: ["id", "nombre", "descripcion", "activo", "creado_en"],
  marcas: ["id", "nombre", "activo", "creado_en"],
  proveedores: [
    "id",
    "razon_social",
    "cuit",
    "telefono",
    "email",
    "direccion",
    "activo",
    "creado_en",
    "actualizado_en",
  ],
  productos: [
    "id",
    "codigo_base",
    "nombre",
    "categoria_id",
    "marca_id",
    "proveedor_id",
    "tipo_variante",
    "descripcion",
    "descripcion_ia",
    "tags",
    "imagen",
    "activo",
    "creado_en",
    "actualizado_en",
  ],
  variantes: [
    "id",
    "producto_id",
    "sku",
    "atributo",
    "orden",
    "precio_venta",
    "costo",
    "stock_actual",
    "stock_minimo",
    "ubicacion",
    "tags_extra",
    "activo",
    "creado_en",
    "actualizado_en",
  ],
  reglas_de_negocio: ["id", "tipo", "termino", "correccion", "activa", "creado_en"],
  ventas: [
    "id",
    "numero_remito",
    "fecha",
    "usuario_id",
    "forma_pago",
    "total",
    "estado",
    "observaciones",
  ],
  detalle_venta: ["id", "venta_id", "variante_id", "cantidad", "precio_unitario", "subtotal"],
  movimientos_stock: [
    "id",
    "variante_id",
    "usuario_id",
    "tipo",
    "cantidad",
    "stock_anterior",
    "stock_posterior",
    "motivo",
    "venta_id",
    "fecha",
  ],
  alertas_stock: [
    "id",
    "variante_id",
    "stock_al_disparar",
    "stock_minimo_ref",
    "estado",
    "fecha_creacion",
    "fecha_resolucion",
    "atendida_por",
  ],
  base_conocimiento: [
    "id",
    "variante_id",
    "texto_contexto",
    "embedding",
    "modelo_embedding",
    "actualizado_en",
  ],
  notificaciones_internas: [
    "id",
    "titulo",
    "mensaje",
    "prioridad",
    "destinatario_id",
    "creado_por",
    "activa",
    "creado_en",
    "expira_en",
  ],
  notificaciones_lecturas: [
    "notificacion_id",
    "usuario_id",
    "leida_en",
  ],
  correos_despacho: [
    "id",
    "notificacion_id",
    "alcance",
    "destinatario_id",
    "destinatarios_emails",
    "cantidad_destinatarios",
    "asunto",
    "mensaje",
    "prioridad",
    "canal",
    "estado",
    "detalle_entrega",
    "archivo_eml",
    "enviado_por",
    "creado_en",
  ],
};

const DATETIME_COLUMNS = new Set([
  "creado_en",
  "actualizado_en",
  "fecha",
  "fecha_creacion",
  "fecha_resolucion",
  "expira_en",
  "leida_en",
]);

export interface BackupMetadata {
  filename: string;
  format: BackupFormat;
  encrypted: boolean;
  sizeBytes: number;
  createdAt: string;
}

export interface RestoreBackupResult {
  ok: true;
  filename: string;
  restoredTables: Record<BackupTable, number>;
}

interface EncryptedEnvelope {
  version: 1;
  encrypted: true;
  algorithm: "aes-256-gcm";
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

function obtenerSnapshotConfiguracionSegura() {
  return {
    payments: env.payments,
    rateLimit: env.rateLimit,
    security: env.security,
    ai: {
      ollamaChatModel: agentConfig.ollama.chatModel,
      ollamaEmbedModel: agentConfig.ollama.embedModel,
      groqChatModel: agentConfig.groq.chatModel,
      maxCosineDistance: agentConfig.maxCosineDistance,
      autoMatchDistance: agentConfig.autoMatchDistance,
      vectorCacheTtlMs: agentConfig.vectorCacheTtlMs,
    },
  };
}

function encryptBackupPayload(plainJson: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(env.backupsSecret, salt, 32);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainJson, "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    version: 1,
    encrypted: true,
    algorithm: "aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };

  return JSON.stringify(envelope, null, 2);
}

function decryptBackupPayload(rawEnvelope: string): string {
  let envelope: Partial<EncryptedEnvelope>;
  try {
    envelope = JSON.parse(rawEnvelope) as Partial<EncryptedEnvelope>;
  } catch {
    throw new BadRequestError("El archivo de backup cifrado está dañado.");
  }

  if (
    envelope.version !== 1 ||
    envelope.encrypted !== true ||
    envelope.algorithm !== "aes-256-gcm" ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.tag ||
    !envelope.ciphertext
  ) {
    throw new BadRequestError("Formato de backup cifrado no compatible.");
  }

  try {
    const salt = Buffer.from(envelope.salt, "base64");
    const iv = Buffer.from(envelope.iv, "base64");
    const tag = Buffer.from(envelope.tag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");
    const key = crypto.scryptSync(env.backupsSecret, salt, 32);

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plain.toString("utf-8");
  } catch {
    throw new BadRequestError(
      "No se pudo descifrar el backup: clave incorrecta o archivo alterado."
    );
  }
}

async function ensureBackupsDir(): Promise<string> {
  await fs.mkdir(env.backupsDir, { recursive: true });
  return env.backupsDir;
}

export function resolveSafeBackupPath(filename: string): string {
  if (!BACKUP_FILE_REGEX.test(filename)) {
    throw new BadRequestError("Nombre de archivo de backup inválido.");
  }

  const baseDir = path.resolve(env.backupsDir);
  const target = path.resolve(baseDir, filename);

  if (!target.startsWith(`${baseDir}${path.sep}`)) {
    throw new BadRequestError("Ruta de backup no permitida.");
  }

  return target;
}

function detectFormat(filename: string): BackupFormat {
  if (filename.endsWith(".sql")) return "sql";
  if (filename.endsWith(".enc")) return "enc";
  return "json";
}

async function readTableRows(table: BackupTable): Promise<RowDataPacket[]> {
  if (table === "base_conocimiento") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, variante_id, texto_contexto, VECTOR_TO_STRING(embedding) AS embedding, modelo_embedding, actualizado_en
       FROM base_conocimiento
       ORDER BY id ASC`
    );
    return rows;
  }

  if (table === "notificaciones_lecturas") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT notificacion_id, usuario_id, leida_en
       FROM notificaciones_lecturas
       ORDER BY notificacion_id ASC, usuario_id ASC`
    );
    return rows;
  }

  // Lista blanca estática (ALL_BACKUP_TABLES), nunca input del usuario.
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM \`${table}\` ORDER BY id ASC`
  );
  return rows;
}

function buildSqlBackup(
  snapshot: Record<BackupTable, RowDataPacket[]>,
  generatedAt: string,
  safeConfig: ReturnType<typeof obtenerSnapshotConfiguracionSegura>
): string {
  const lines: string[] = [
    `-- Backup lógico ferreteria_pos (BD + Configuración operativa)`,
    `-- Generado: ${generatedAt}`,
    `-- Config (sin secretos): ${JSON.stringify(safeConfig)}`,
    `SET FOREIGN_KEY_CHECKS = 0;`,
    "",
  ];

  for (const table of ALL_BACKUP_TABLES) {
    const rows = snapshot[table];
    lines.push(`-- Tabla: ${table} (${rows.length} registros)`);
    if (rows.length === 0) {
      lines.push("");
      continue;
    }

    const firstRow = rows[0]!;
    const cols = Object.keys(firstRow);
    const colList = cols.map((c) => `\`${c}\``).join(", ");

    for (const row of rows) {
      const vals = cols.map((col) => {
        const val = row[col];
        if (table === "base_conocimiento" && col === "embedding") {
          return val === null || val === undefined
            ? "NULL"
            : `STRING_TO_VECTOR(${mysql.escape(String(val))})`;
        }
        return mysql.escape(val);
      });
      lines.push(
        `INSERT INTO \`${table}\` (${colList}) VALUES (${vals.join(", ")});`
      );
    }
    lines.push("");
  }

  lines.push("SET FOREIGN_KEY_CHECKS = 1;");
  return `${lines.join("\n")}\n`;
}

function normalizeColumnValue(col: string, raw: unknown): unknown {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (DATETIME_COLUMNS.has(col) && typeof raw === "string") {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? raw : parsed;
  }
  return raw;
}

async function restoreTableRowsTx(
  conn: PoolConnection,
  table: BackupTable,
  rows: Array<Record<string, unknown>>
): Promise<number> {
  if (rows.length === 0) return 0;

  const allowedCols = TABLE_COLUMNS[table];
  const colList = allowedCols.map((c) => `\`${c}\``).join(", ");

  for (const row of rows) {
    if (table === "base_conocimiento") {
      const placeholders = allowedCols
        .map((c) =>
          c === "embedding" && row[c] !== null && row[c] !== undefined
            ? "STRING_TO_VECTOR(?)"
            : "?"
        )
        .join(", ");

      const values = allowedCols.map((col) => {
        if (col === "embedding") {
          return row[col] === null || row[col] === undefined
            ? null
            : typeof row[col] === "string"
              ? row[col]
              : JSON.stringify(row[col]);
        }
        return normalizeColumnValue(col, row[col]);
      });

      await conn.query(
        `INSERT INTO \`base_conocimiento\` (${colList}) VALUES (${placeholders})`,
        values
      );
      continue;
    }

    const placeholders = allowedCols.map(() => "?").join(", ");
    const values = allowedCols.map((col) => normalizeColumnValue(col, row[col]));

    await conn.query(
      `INSERT INTO \`${table}\` (${colList}) VALUES (${placeholders})`,
      values
    );
  }

  return rows.length;
}

export async function listarBackups(): Promise<BackupMetadata[]> {
  const dir = await ensureBackupsDir();
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: BackupMetadata[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_FILE_REGEX.test(entry.name)) {
      continue;
    }
    const stat = await fs.stat(path.join(dir, entry.name));
    const format = detectFormat(entry.name);
    results.push({
      filename: entry.name,
      format,
      encrypted: format === "enc",
      sizeBytes: stat.size,
      createdAt: stat.birthtime.toISOString(),
    });
  }

  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function crearBackup(format: BackupFormat): Promise<BackupMetadata> {
  await ensureBackupsDir();
  await asegurarTablasNotificaciones();

  const generatedAt = new Date().toISOString();
  const safeStamp = generatedAt.replace(/[:.]/g, "-");
  const filename = `backup-${safeStamp}.${format}`;
  const fullPath = resolveSafeBackupPath(filename);

  const snapshot = {} as Record<BackupTable, RowDataPacket[]>;
  for (const table of ALL_BACKUP_TABLES) {
    snapshot[table] = await readTableRows(table);
  }

  const safeConfig = obtenerSnapshotConfiguracionSegura();
  let content: string;

  if (format === "sql") {
    content = buildSqlBackup(snapshot, generatedAt, safeConfig);
  } else {
    const jsonPayload = JSON.stringify(
      {
        version: 1,
        database: env.db.database,
        generatedAt,
        config: safeConfig,
        tables: snapshot,
      },
      null,
      2
    );
    content = format === "enc" ? encryptBackupPayload(jsonPayload) : jsonPayload;
  }

  await fs.writeFile(fullPath, content, { encoding: "utf-8", mode: 0o600 });
  const stat = await fs.stat(fullPath);

  return {
    filename,
    format,
    encrypted: format === "enc",
    sizeBytes: stat.size,
    createdAt: generatedAt,
  };
}

export async function obtenerRutaBackupParaDescarga(
  filename: string
): Promise<string> {
  await ensureBackupsDir();
  const fullPath = resolveSafeBackupPath(filename);

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      throw new NotFoundError("Archivo de backup no encontrado.");
    }
    return fullPath;
  } catch {
    throw new NotFoundError("Archivo de backup no encontrado.");
  }
}

export async function restaurarBackup(
  filename: string
): Promise<RestoreBackupResult> {
  const isJson = filename.endsWith(".json");
  const isEnc = filename.endsWith(".enc");

  if (!isJson && !isEnc) {
    throw new BadRequestError(
      "La restauración automática desde API requiere un backup en formato JSON o cifrado (.enc)."
    );
  }

  await asegurarTablasNotificaciones();
  await asegurarTablaPasswordReset();

  const fullPath = await obtenerRutaBackupParaDescarga(filename);
  const rawDiskContent = await fs.readFile(fullPath, "utf-8");
  const rawJson = isEnc ? decryptBackupPayload(rawDiskContent) : rawDiskContent;

  let parsed: {
    version?: number;
    tables?: Record<string, unknown>;
  };
  try {
    parsed = JSON.parse(rawJson) as {
      version?: number;
      tables?: Record<string, unknown>;
    };
  } catch {
    throw new BadRequestError("El archivo de backup JSON está dañado.");
  }

  if (parsed.version !== 1 || !parsed.tables || typeof parsed.tables !== "object") {
    throw new BadRequestError("Estructura de backup JSON no compatible.");
  }

  for (const table of CORE_BACKUP_TABLES) {
    if (!Array.isArray(parsed.tables[table])) {
      throw new BadRequestError(
        `El backup no contiene una lista válida para la tabla '${table}'.`
      );
    }
  }

  const tablesData = {} as Record<BackupTable, Array<Record<string, unknown>>>;
  for (const table of CORE_BACKUP_TABLES) {
    tablesData[table] = parsed.tables[table] as Array<Record<string, unknown>>;
  }
  for (const table of OPTIONAL_BACKUP_TABLES) {
    const candidate = parsed.tables[table];
    tablesData[table] = Array.isArray(candidate)
      ? (candidate as Array<Record<string, unknown>>)
      : [];
  }

  const restoredTables = await withTransaction(async (conn) => {
    const counts = {} as Record<BackupTable, number>;
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    try {
      await conn.query("DELETE FROM `password_reset_tokens`");
      for (const table of [...ALL_BACKUP_TABLES].reverse()) {
        await conn.query(`DELETE FROM \`${table}\``);
      }

      for (const table of ALL_BACKUP_TABLES) {
        counts[table] = await restoreTableRowsTx(
          conn,
          table,
          tablesData[table]
        );
      }
    } finally {
      await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    }

    return counts;
  });

  invalidarCacheAgente();

  return {
    ok: true,
    filename,
    restoredTables,
  };
}

export async function eliminarBackup(filename: string): Promise<void> {
  const fullPath = await obtenerRutaBackupParaDescarga(filename);
  await fs.unlink(fullPath);
}
