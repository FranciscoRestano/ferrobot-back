import { NotFoundError } from "../../shared/errors";
import {
  actualizarProveedorRepo,
  crearProveedorRepo,
  listarProveedoresRepo,
  obtenerProveedorPorIdRepo,
  type ProveedorRow,
} from "./proveedores.repository";
import type {
  ActualizarProveedorBody,
  CrearProveedorBody,
  ListarProveedoresQuery,
} from "./proveedores.schemas";

export interface ProveedorDto {
  id: number;
  razonSocial: string;
  cuit: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  active: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function mapProveedor(row: ProveedorRow): ProveedorDto {
  return {
    id: row.id,
    razonSocial: row.razon_social,
    cuit: row.cuit,
    telefono: row.telefono,
    email: row.email,
    direccion: row.direccion,
    active: row.activo === 1,
    createdAt: row.creado_en,
    updatedAt: row.actualizado_en,
  };
}

export async function listarProveedores(
  query: ListarProveedoresQuery
): Promise<ProveedorDto[]> {
  const includeInactive =
    query.includeInactive === "1" || query.includeInactive === "true";

  const rows = await listarProveedoresRepo({
    includeInactive,
    ...(query.q ? { q: query.q } : {}),
  });
  return rows.map(mapProveedor);
}

export async function obtenerProveedorPorId(id: number): Promise<ProveedorDto> {
  const row = await obtenerProveedorPorIdRepo(id);
  if (!row) throw new NotFoundError("Proveedor no encontrado.");
  return mapProveedor(row);
}

export async function crearProveedor(
  input: CrearProveedorBody
): Promise<ProveedorDto> {
  const id = await crearProveedorRepo({
    razonSocial: input.razonSocial,
    cuit: input.cuit,
    telefono: input.telefono ?? null,
    email: input.email ?? null,
    direccion: input.direccion ?? null,
  });
  return obtenerProveedorPorId(id);
}

export async function actualizarProveedor(
  id: number,
  input: ActualizarProveedorBody
): Promise<ProveedorDto> {
  const exists = await obtenerProveedorPorIdRepo(id);
  if (!exists) throw new NotFoundError("Proveedor no encontrado.");

  await actualizarProveedorRepo(id, input);
  return obtenerProveedorPorId(id);
}

export async function eliminarProveedor(id: number): Promise<void> {
  const exists = await obtenerProveedorPorIdRepo(id);
  if (!exists) throw new NotFoundError("Proveedor no encontrado.");

  await actualizarProveedorRepo(id, { active: false });
}
