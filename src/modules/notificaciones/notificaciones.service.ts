import fs from "node:fs/promises";
import type { AuthUser } from "../../middlewares/auth";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors";
import { despacharCorreo, resolveSafeOutboxPath } from "../../shared/mailer";
import {
  crearNotificacionRepo,
  desactivarNotificacionRepo,
  insertarCorreoDespachoRepo,
  listarCorreosDespachoRepo,
  listarDestinatariosEmailRepo,
  listarNotificacionesEnviadasRepo,
  listarNotificacionesParaUsuarioRepo,
  marcarNotificacionLeidaRepo,
  obtenerCorreoDespachoPorIdRepo,
  obtenerNotificacionPorIdRepo,
  verificarDestinatarioActivoRepo,
  type AlcanceCorreoDb,
  type CorreoDespachoRow,
  type NotificacionEnviadaRow,
  type NotificacionMiaRow,
  type NotificacionRow,
  type PrioridadNotificacion,
} from "./notificaciones.repository";
import type {
  CrearNotificacionBody,
  EnviarCorreoBody,
  ListarMiasQuery,
} from "./notificaciones.schemas";

export interface NotificacionDto {
  id: number;
  titulo: string;
  mensaje: string;
  prioridad: PrioridadNotificacion;
  alcance: "GLOBAL" | "INDIVIDUAL";
  destinatario: { id: number; name: string } | null;
  remitente: { id: number; name: string };
  creadoEn: Date | string;
  expiraEn: Date | string | null;
}

export interface NotificacionMiaDto extends NotificacionDto {
  leida: boolean;
  leidaEn: Date | string | null;
}

export interface NotificacionEnviadaDto extends NotificacionDto {
  lecturasCount: number;
}

export interface CorreoDespachoDto {
  id: number;
  notificacionId: number | null;
  alcance: AlcanceCorreoDb;
  destinatario: { id: number; name: string } | null;
  destinatariosEmails: string[];
  cantidadDestinatarios: number;
  asunto: string;
  mensaje: string;
  prioridad: PrioridadNotificacion;
  canal: "SMTP" | "BUZON_LOCAL";
  estado: "ENVIADO" | "GUARDADO_OFFLINE";
  detalleEntrega: string;
  archivoEml: string | null;
  remitente: { id: number; name: string };
  creadoEn: Date | string;
}

function mapCorreoDespacho(row: CorreoDespachoRow): CorreoDespachoDto {
  return {
    id: row.id,
    notificacionId: row.notificacion_id,
    alcance: row.alcance,
    destinatario:
      row.destinatario_id !== null && row.destinatario_nombre
        ? { id: row.destinatario_id, name: row.destinatario_nombre }
        : null,
    destinatariosEmails: row.destinatarios_emails
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    cantidadDestinatarios: Number(row.cantidad_destinatarios),
    asunto: row.asunto,
    mensaje: row.mensaje,
    prioridad: row.prioridad,
    canal: row.canal,
    estado: row.estado,
    detalleEntrega: row.detalle_entrega,
    archivoEml: row.archivo_eml,
    remitente: {
      id: row.enviado_por,
      name: row.remitente_nombre,
    },
    creadoEn: row.creado_en,
  };
}

function mapNotificacionBase(row: NotificacionRow): NotificacionDto {
  return {
    id: row.id,
    titulo: row.titulo,
    mensaje: row.mensaje,
    prioridad: row.prioridad,
    alcance: row.destinatario_id === null ? "GLOBAL" : "INDIVIDUAL",
    destinatario:
      row.destinatario_id !== null && row.destinatario_nombre
        ? { id: row.destinatario_id, name: row.destinatario_nombre }
        : null,
    remitente: {
      id: row.creado_por,
      name: row.remitente_nombre,
    },
    creadoEn: row.creado_en,
    expiraEn: row.expira_en,
  };
}

function mapNotificacionMia(row: NotificacionMiaRow): NotificacionMiaDto {
  return {
    ...mapNotificacionBase(row),
    leida: row.leida_en !== null,
    leidaEn: row.leida_en,
  };
}

function mapNotificacionEnviada(
  row: NotificacionEnviadaRow
): NotificacionEnviadaDto {
  return {
    ...mapNotificacionBase(row),
    lecturasCount: Number(row.lecturas_count ?? 0),
  };
}

export async function crearNotificacion(
  input: CrearNotificacionBody,
  actor: AuthUser
): Promise<NotificacionDto> {
  const destinatarioId = input.destinatarioId ?? null;
  if (destinatarioId !== null) {
    const activo = await verificarDestinatarioActivoRepo(destinatarioId);
    if (!activo) {
      throw new BadRequestError(
        "El destinatario indicado no existe o está inactivo."
      );
    }
  }

  const hoy = new Date().toISOString().slice(0, 10);
  if (input.expiraEn && input.expiraEn < hoy) {
    throw new BadRequestError(
      "La fecha de expiración no puede ser anterior a hoy."
    );
  }

  const newId = await crearNotificacionRepo({
    titulo: input.titulo,
    mensaje: input.mensaje,
    prioridad: input.prioridad,
    destinatarioId,
    creadoPor: actor.id,
    expiraEn: input.expiraEn ?? null,
  });

  const created = await obtenerNotificacionPorIdRepo(newId);
  if (!created) {
    throw new NotFoundError("No se pudo recuperar el comunicado creado.");
  }
  return mapNotificacionBase(created);
}

export async function listarMisNotificaciones(
  actor: AuthUser,
  query: ListarMiasQuery
): Promise<{ noLeidas: number; items: NotificacionMiaDto[] }> {
  const soloNoLeidas =
    query.soloNoLeidas === "1" || query.soloNoLeidas === "true";

  const todas = await listarNotificacionesParaUsuarioRepo(actor.id, false);
  const noLeidas = todas.filter((n) => n.leida_en === null).length;
  const items = (
    soloNoLeidas ? todas.filter((n) => n.leida_en === null) : todas
  ).map(mapNotificacionMia);

  return { noLeidas, items };
}

export async function marcarNotificacionComoLeida(
  id: number,
  actor: AuthUser
): Promise<{ ok: true }> {
  const notif = await obtenerNotificacionPorIdRepo(id);
  if (!notif || notif.activa !== 1) {
    throw new NotFoundError("Notificación no encontrada.");
  }

  if (notif.destinatario_id !== null && notif.destinatario_id !== actor.id) {
    throw new ForbiddenError(
      "No tenés permiso para acceder a esta notificación."
    );
  }

  await marcarNotificacionLeidaRepo(id, actor.id);
  return { ok: true };
}

export async function listarNotificacionesEnviadas(): Promise<
  NotificacionEnviadaDto[]
> {
  const rows = await listarNotificacionesEnviadasRepo();
  return rows.map(mapNotificacionEnviada);
}

export async function eliminarNotificacion(id: number): Promise<void> {
  const deleted = await desactivarNotificacionRepo(id);
  if (!deleted) {
    throw new NotFoundError("Notificación no encontrada.");
  }
}

export async function enviarCorreoPersonal(
  input: EnviarCorreoBody,
  actor: AuthUser
): Promise<CorreoDespachoDto> {
  const destinatarios = await listarDestinatariosEmailRepo(
    input.alcance,
    input.destinatarioId ?? null
  );
  if (destinatarios.length === 0) {
    throw new BadRequestError(
      input.alcance === "INDIVIDUAL"
        ? "El destinatario seleccionado no existe o está inactivo."
        : "No hay destinatarios activos disponibles para el alcance elegido."
    );
  }

  const hoy = new Date().toISOString().slice(0, 10);
  if (input.expiraEn && input.expiraEn < hoy) {
    throw new BadRequestError(
      "La fecha de expiración no puede ser anterior a hoy."
    );
  }

  let notificacionRefId: number | null = null;
  if (input.publicarEnBandeja) {
    const tituloCorto = input.asunto.slice(0, 120);
    const mensajeCorto = input.mensaje.slice(0, 1000);
    if (input.alcance === "TODOS") {
      notificacionRefId = await crearNotificacionRepo({
        titulo: tituloCorto,
        mensaje: mensajeCorto,
        prioridad: input.prioridad,
        destinatarioId: null,
        creadoPor: actor.id,
        expiraEn: input.expiraEn ?? null,
      });
    } else if (input.alcance === "INDIVIDUAL") {
      notificacionRefId = await crearNotificacionRepo({
        titulo: tituloCorto,
        mensaje: mensajeCorto,
        prioridad: input.prioridad,
        destinatarioId: destinatarios[0]!.id,
        creadoPor: actor.id,
        expiraEn: input.expiraEn ?? null,
      });
    } else {
      for (const dest of destinatarios) {
        const createdId = await crearNotificacionRepo({
          titulo: tituloCorto,
          mensaje: mensajeCorto,
          prioridad: input.prioridad,
          destinatarioId: dest.id,
          creadoPor: actor.id,
          expiraEn: input.expiraEn ?? null,
        });
        if (notificacionRefId === null) {
          notificacionRefId = createdId;
        }
      }
    }
  }

  const emails = destinatarios.map((d) => d.email);
  const alcanceDb: AlcanceCorreoDb =
    input.alcance === "TODOS"
      ? "GLOBAL"
      : input.alcance === "VENDEDORES"
        ? "VENDEDORES"
        : "INDIVIDUAL";

  const scopeLabel =
    input.alcance === "TODOS"
      ? "Todo el personal"
      : input.alcance === "VENDEDORES"
        ? "Solo vendedores / empleados"
        : `Individual: ${destinatarios[0]!.nombre}`;

  const despacho = await despacharCorreo({
    to: emails,
    subject: input.asunto,
    text: input.mensaje,
    priority: input.prioridad,
    senderName: actor.nombre,
    scopeLabel,
  });

  const newId = await insertarCorreoDespachoRepo({
    notificacionId: notificacionRefId,
    alcance: alcanceDb,
    destinatarioId: input.alcance === "INDIVIDUAL" ? destinatarios[0]!.id : null,
    destinatariosEmails: emails.join(", "),
    cantidadDestinatarios: emails.length,
    asunto: input.asunto,
    mensaje: input.mensaje,
    prioridad: input.prioridad,
    canal: despacho.canal,
    estado: despacho.estado,
    detalleEntrega: despacho.detalleEntrega,
    archivoEml: despacho.archivoEml,
    enviadoPor: actor.id,
  });

  const saved = await obtenerCorreoDespachoPorIdRepo(newId);
  if (!saved) {
    throw new NotFoundError("No se pudo recuperar el registro del correo enviado.");
  }
  return mapCorreoDespacho(saved);
}

export async function listarCorreosEnviados(): Promise<CorreoDespachoDto[]> {
  const rows = await listarCorreosDespachoRepo(50);
  return rows.map(mapCorreoDespacho);
}

export async function obtenerArchivoEmlCorreo(id: number): Promise<{
  filename: string;
  content: Buffer;
}> {
  const row = await obtenerCorreoDespachoPorIdRepo(id);
  if (!row || !row.archivo_eml) {
    throw new NotFoundError("Archivo de correo (.eml) no encontrado.");
  }

  let safePath: string;
  try {
    safePath = resolveSafeOutboxPath(row.archivo_eml);
  } catch {
    throw new NotFoundError("Archivo de correo (.eml) inválido.");
  }

  try {
    const content = await fs.readFile(safePath);
    return { filename: row.archivo_eml, content };
  } catch {
    throw new NotFoundError("El archivo .eml ya no está disponible en el buzón local.");
  }
}
