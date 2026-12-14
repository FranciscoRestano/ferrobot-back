import type { AuthUser } from "../../middlewares/auth";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors";
import {
  crearNotificacionRepo,
  desactivarNotificacionRepo,
  listarNotificacionesEnviadasRepo,
  listarNotificacionesParaUsuarioRepo,
  marcarNotificacionLeidaRepo,
  obtenerNotificacionPorIdRepo,
  verificarDestinatarioActivoRepo,
  type NotificacionEnviadaRow,
  type NotificacionMiaRow,
  type NotificacionRow,
  type PrioridadNotificacion,
} from "./notificaciones.repository";
import type {
  CrearNotificacionBody,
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
