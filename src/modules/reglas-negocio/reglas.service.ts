import { NotFoundError } from "../../shared/errors";
import {
  actualizarReglaRepo,
  crearReglaRepo,
  listarReglasRepo,
  obtenerReglaPorIdRepo,
  type ReglaNegocioRow,
  type TipoReglaNegocio,
} from "./reglas.repository";
import type {
  ActualizarReglaBody,
  CrearReglaBody,
  ListarReglasQuery,
} from "./reglas.schemas";

export interface ReglaNegocioDto {
  id: number;
  tipo: TipoReglaNegocio;
  termino: string;
  correccion: string;
  activa: boolean;
  createdAt: Date | string;
}

function mapRegla(row: ReglaNegocioRow): ReglaNegocioDto {
  return {
    id: row.id,
    tipo: row.tipo,
    termino: row.termino,
    correccion: row.correccion,
    activa: row.activa === 1,
    createdAt: row.creado_en,
  };
}

export async function listarReglasNegocio(
  query: ListarReglasQuery
): Promise<ReglaNegocioDto[]> {
  const includeInactive =
    query.includeInactive === "1" || query.includeInactive === "true";

  const rows = await listarReglasRepo({
    includeInactive,
    ...(query.tipo ? { tipo: query.tipo } : {}),
  });
  return rows.map(mapRegla);
}

export async function crearReglaNegocio(
  input: CrearReglaBody
): Promise<ReglaNegocioDto> {
  const id = await crearReglaRepo(input);
  const created = await obtenerReglaPorIdRepo(id);
  if (!created) throw new NotFoundError("Regla de negocio no encontrada.");
  return mapRegla(created);
}

export async function actualizarReglaNegocio(
  id: number,
  input: ActualizarReglaBody
): Promise<ReglaNegocioDto> {
  const exists = await obtenerReglaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Regla de negocio no encontrada.");

  await actualizarReglaRepo(id, input);
  const updated = await obtenerReglaPorIdRepo(id);
  if (!updated) throw new NotFoundError("Regla de negocio no encontrada.");
  return mapRegla(updated);
}

export async function eliminarReglaNegocio(id: number): Promise<void> {
  const exists = await obtenerReglaPorIdRepo(id);
  if (!exists) throw new NotFoundError("Regla de negocio no encontrada.");
  await actualizarReglaRepo(id, { activa: false });
}
