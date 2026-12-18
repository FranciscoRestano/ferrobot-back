import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import tls from "node:tls";
import { env } from "../config/env";
import { obtenerModoConexionIA } from "../modules/ferreteria-agent/agent.llm";

const EML_FILENAME_REGEX = /^correo-[0-9TZ-]+-[a-f0-9]{6}\.eml$/;
const SMTP_ADDRESS_REGEX = /^[^\s<>@,;:"\\]+@[^\s<>@,;:"\\]+\.[^\s<>@,;:"\\]+$/;

export type CorreoPrioridad = "INFO" | "AVISO" | "URGENTE";
export type CorreoCanal = "SMTP" | "BUZON_LOCAL";
export type CorreoEstado = "ENVIADO" | "GUARDADO_OFFLINE";

export interface DespacharCorreoInput {
  to: string[];
  subject: string;
  text: string;
  priority: CorreoPrioridad;
  senderName: string;
  scopeLabel: string;
}

export interface DespacharCorreoResult {
  canal: CorreoCanal;
  estado: CorreoEstado;
  detalleEntrega: string;
  archivoEml: string;
}

export function sanitizeHeader(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    out += code < 32 || code === 127 ? " " : value[i];
  }
  return out.replace(/\s+/g, " ").trim();
}

function sanitizeSmtpAddress(raw: string): string {
  const clean = sanitizeHeader(raw);
  if (!SMTP_ADDRESS_REGEX.test(clean)) {
    throw new Error("Dirección de correo inválida para envío SMTP.");
  }
  return clean;
}

function safeRfcAddress(raw: string): string {
  const clean = sanitizeHeader(raw);
  if (SMTP_ADDRESS_REGEX.test(clean)) {
    return clean;
  }
  return clean.replace(/[<>",;\\]/g, "");
}

export function isValidEmlFilename(filename: string): boolean {
  return EML_FILENAME_REGEX.test(filename);
}

export function resolveSafeOutboxPath(filename: string): string {
  if (!isValidEmlFilename(filename)) {
    throw new Error("Nombre de archivo .eml inválido.");
  }
  const baseDir = path.resolve(env.outboxDir);
  const target = path.resolve(baseDir, filename);
  if (!target.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error("Ruta de archivo .eml fuera del directorio permitido.");
  }
  return target;
}

function encodeMimeHeader(value: string): string {
  const clean = sanitizeHeader(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function priorityHeaderValue(priority: CorreoPrioridad): string {
  if (priority === "URGENTE") return "1 (Highest)";
  if (priority === "AVISO") return "2 (High)";
  return "3 (Normal)";
}

function buildEmlFilename(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const suffix = crypto.randomBytes(3).toString("hex");
  return `correo-${stamp}-${suffix}.eml`;
}

function dotStuffBody(text: string): string {
  return text
    .replace(/\r?\n/g, "\r\n")
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

function buildRfc5322Message(input: DespacharCorreoInput): string {
  const fromEmail = safeRfcAddress(env.smtp.from || "no-reply@ferreteria.local");
  const recipients = input.to.map(safeRfcAddress).filter(Boolean);
  const dateHeader = new Date().toUTCString();
  const messageId = `<${crypto.randomUUID()}@ferreteria.local>`;

  const bodyLines = [
    `Ferretería POS · Comunicación Interna (${sanitizeHeader(input.scopeLabel)})`,
    `Prioridad: ${input.priority}`,
    `Enviado por: ${sanitizeHeader(input.senderName)}`,
    `Fecha: ${new Date().toLocaleString("es-AR")}`,
    "------------------------------------------------------------",
    "",
    input.text.trim(),
    "",
    "------------------------------------------------------------",
    "Mensaje generado por Ferretería POS · Ferrobot (operación local).",
  ];

  const headers = [
    `From: ${encodeMimeHeader("Ferretería POS")} <${fromEmail}>`,
    `To: ${recipients.join(", ")}`,
    `Subject: ${encodeMimeHeader(input.subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset=utf-8`,
    `Content-Transfer-Encoding: 8bit`,
    `X-Priority: ${priorityHeaderValue(input.priority)}`,
    `X-Ferreteria-Sistema: Ferreteria POS`,
  ];

  return `${headers.join("\r\n")}\r\n\r\n${bodyLines.join("\r\n").replace(/\r?\n/g, "\r\n")}\r\n`;
}

function readSmtpResponse(socket: net.Socket | tls.TLSSocket): Promise<{ code: number; message: string }> {
  return new Promise((resolve, reject) => {
    let buffer = "";

    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("timeout", onTimeout);
      socket.off("close", onClose);
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const onTimeout = () => {
      cleanup();
      reject(new Error("Tiempo de espera agotado en SMTP."));
    };

    const onClose = () => {
      cleanup();
      reject(new Error("La conexión SMTP se cerró inesperadamente."));
    };

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/).filter((l) => l.length > 0);
      if (lines.length === 0) return;
      const last = lines[lines.length - 1] ?? "";
      // En respuestas SMTP multilínea las intermedias tienen '-' (ej. 250-...), la final tiene ' ' (ej. 250 ...)
      const match = /^(\d{3}) /.exec(last);
      if (!match) return;
      cleanup();
      resolve({ code: Number(match[1]), message: lines.join("\n") });
    };

    socket.on("data", onData);
    socket.on("error", onError);
    socket.on("timeout", onTimeout);
    socket.on("close", onClose);
  });
}

async function sendSmtpCommand(
  socket: net.Socket | tls.TLSSocket,
  command: string,
  expectedCodes: number[]
): Promise<{ code: number; message: string }> {
  const responsePromise = readSmtpResponse(socket);
  socket.write(`${command}\r\n`);
  const response = await responsePromise;
  if (!expectedCodes.includes(response.code)) {
    throw new Error(`SMTP respondió ${response.code}: ${response.message}`);
  }
  return response;
}

async function trySendViaSmtp(to: string[], rawMessage: string): Promise<void> {
  const { host, port, secure, user, pass, from, timeoutMs } = env.smtp;
  const isLoopbackHost =
    host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (user && pass && !secure && !isLoopbackHost) {
    throw new Error(
      "Se requiere SMTP_SECURE=true para autenticar credenciales SMTP hacia hosts remotos."
    );
  }
  const fromClean = sanitizeSmtpAddress(from || "no-reply@ferreteria.local");
  const recipients = to.map(sanitizeSmtpAddress);

  const socket = await new Promise<net.Socket | tls.TLSSocket>((resolve, reject) => {
    const conn = secure
      ? tls.connect({ host, port, servername: host })
      : net.createConnection({ host, port });

    conn.setTimeout(timeoutMs);

    const onError = (err: Error) => {
      conn.destroy();
      reject(err);
    };

    const onTimeout = () => {
      conn.destroy();
      reject(new Error("Timeout al conectar al servidor SMTP."));
    };

    conn.once("error", onError);
    conn.once("timeout", onTimeout);
    conn.once(secure ? "secureConnect" : "connect", () => {
      conn.off("error", onError);
      conn.off("timeout", onTimeout);
      resolve(conn);
    });
  });

  try {
    const greeting = await readSmtpResponse(socket);
    if (greeting.code !== 220) {
      throw new Error(`Saludo SMTP inesperado (${greeting.code}).`);
    }

    await sendSmtpCommand(socket, "EHLO ferreteria.local", [250]);

    if (user && pass) {
      await sendSmtpCommand(socket, "AUTH LOGIN", [334]);
      await sendSmtpCommand(socket, Buffer.from(user, "utf8").toString("base64"), [334]);
      await sendSmtpCommand(socket, Buffer.from(pass, "utf8").toString("base64"), [235]);
    }

    await sendSmtpCommand(socket, `MAIL FROM:<${fromClean}>`, [250]);
    for (const rcpt of recipients) {
      await sendSmtpCommand(socket, `RCPT TO:<${rcpt}>`, [250, 251]);
    }

    await sendSmtpCommand(socket, "DATA", [354]);
    const dataRespPromise = readSmtpResponse(socket);
    socket.write(`${dotStuffBody(rawMessage)}\r\n.\r\n`);
    const dataResp = await dataRespPromise;
    if (dataResp.code !== 250) {
      throw new Error(`Error enviando cuerpo SMTP (${dataResp.code}).`);
    }

    await sendSmtpCommand(socket, "QUIT", [221]).catch(() => undefined);
  } finally {
    socket.end();
    socket.destroy();
  }
}

export async function despacharCorreo(
  input: DespacharCorreoInput
): Promise<DespacharCorreoResult> {
  const rawMessage = buildRfc5322Message(input);
  const archivoEml = buildEmlFilename();
  await fs.mkdir(env.outboxDir, { recursive: true });
  const targetPath = resolveSafeOutboxPath(archivoEml);
  await fs.writeFile(targetPath, rawMessage, "utf8");

  if (obtenerModoConexionIA() === "offline") {
    return {
      canal: "BUZON_LOCAL",
      estado: "GUARDADO_OFFLINE",
      detalleEntrega:
        "Modo OFFLINE activo; entregado en bandeja interna y archivado como correo local (.eml)",
      archivoEml,
    };
  }

  if (!env.smtp.host) {
    return {
      canal: "BUZON_LOCAL",
      estado: "GUARDADO_OFFLINE",
      detalleEntrega:
        "Entregado en bandeja interna y archivado como correo local (.eml) — modo 100% offline",
      archivoEml,
    };
  }

  try {
    await trySendViaSmtp(input.to, rawMessage);
    return {
      canal: "SMTP",
      estado: "ENVIADO",
      detalleEntrega: "Enviado vía SMTP y respaldado en buzón local (.eml)",
      archivoEml,
    };
  } catch {
    return {
      canal: "BUZON_LOCAL",
      estado: "GUARDADO_OFFLINE",
      detalleEntrega:
        "SMTP no disponible sin conexión; entregado en bandeja interna y guardado en buzón local (.eml)",
      archivoEml,
    };
  }
}
