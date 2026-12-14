import type { AuthUser } from "../../middlewares/auth";
import { ConflictError, NotFoundError } from "../../shared/errors";
import {
  listarAlertasRepo,
  marcarAlertaAtendidaRepo,
  obtenerAlertaPorIdRepo,
  type AlertaEstado,
  type AlertaStockRow,
} from "./alertas.repository";
import type { ListarAlertasQuery } from "./alertas.schemas";

export interface AlertaStockDto {
  id: number;
  variantId: number;
  sku: string;
  productId: number;
  productName: string;
  brand: string;
  variantLabel: string;
  providerId: number;
  providerName: string;
  currentStock: number;
  minStock: number;
  stockWhenTriggered: number;
  minStockRef: number;
  status: AlertaEstado;
  createdAt: Date | string;
  resolvedAt: Date | string | null;
  resolvedBy: { id: number; name: string } | null;
}

function mapAlerta(row: AlertaStockRow): AlertaStockDto {
  return {
    id: row.id,
    variantId: row.variante_id,
    sku: row.sku,
    productId: row.producto_id,
    productName: row.producto_nombre,
    brand: row.marca_nombre,
    variantLabel: row.atributo,
    providerId: row.proveedor_id,
    providerName: row.proveedor_razon_social,
    currentStock: row.stock_actual,
    minStock: row.stock_minimo,
    stockWhenTriggered: row.stock_al_disparar,
    minStockRef: row.stock_minimo_ref,
    status: row.estado,
    createdAt: row.fecha_creacion,
    resolvedAt: row.fecha_resolucion,
    resolvedBy:
      row.atendida_por !== null && row.atendida_por_nombre
        ? { id: row.atendida_por, name: row.atendida_por_nombre }
        : null,
  };
}

export async function listarAlertas(
  query: ListarAlertasQuery
): Promise<AlertaStockDto[]> {
  const rows = await listarAlertasRepo(query.estado);
  return rows.map(mapAlerta);
}

export async function atenderAlerta(
  id: number,
  actor: AuthUser
): Promise<AlertaStockDto> {
  const current = await obtenerAlertaPorIdRepo(id);
  if (!current) {
    throw new NotFoundError("Alerta no encontrada.");
  }
  if (current.estado === "ATENDIDA") {
    throw new ConflictError("La alerta ya fue atendida.");
  }

  await marcarAlertaAtendidaRepo(id, actor.id);
  const updated = await obtenerAlertaPorIdRepo(id);
  if (!updated) {
    throw new NotFoundError("Alerta no encontrada.");
  }
  return mapAlerta(updated);
}
