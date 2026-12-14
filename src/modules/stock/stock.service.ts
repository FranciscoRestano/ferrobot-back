import { withTransaction } from "../../db/pool";
import type { AuthUser } from "../../middlewares/auth";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../shared/errors";
import { parsePagination } from "../../shared/pagination";
import { sincronizarAlertaStockTx } from "../catalogo/catalogo.repository";
import { invalidarCacheAgente } from "../ferreteria-agent";
import {
  actualizarStockYRegistrarMovimientoTx,
  bloquearVarianteParaStockTx,
  listarMovimientosRepo,
  obtenerMovimientoPorIdRepo,
  type MovimientoStockRow,
  type TipoMovimientoStock,
} from "./stock.repository";
import type {
  CrearMovimientoBody,
  ListarMovimientosQuery,
} from "./stock.schemas";

export interface MovimientoStockDto {
  id: number;
  variantId: number;
  sku: string;
  productName: string;
  variantLabel: string;
  userId: number;
  userName: string;
  type: TipoMovimientoStock;
  qty: number;
  previousStock: number;
  newStock: number;
  reason: string;
  saleId: number | null;
  at: Date | string;
}

function mapMovimiento(row: MovimientoStockRow): MovimientoStockDto {
  return {
    id: row.id,
    variantId: row.variante_id,
    sku: row.sku,
    productName: row.producto_nombre,
    variantLabel: row.atributo,
    userId: row.usuario_id,
    userName: row.usuario_nombre,
    type: row.tipo,
    qty: row.cantidad,
    previousStock: row.stock_anterior,
    newStock: row.stock_posterior,
    reason: row.motivo,
    saleId: row.venta_id,
    at: row.fecha,
  };
}

export async function listarMovimientosStock(
  query: ListarMovimientosQuery
): Promise<{
  items: MovimientoStockDto[];
  pagination: { page: number; limit: number; total: number };
}> {
  const { page, limit, offset } = parsePagination(query.page, query.limit);

  const { rows, total } = await listarMovimientosRepo({
    ...(query.varianteId !== undefined ? { varianteId: query.varianteId } : {}),
    ...(query.tipo ? { tipo: query.tipo } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    limit,
    offset,
  });

  return {
    items: rows.map(mapMovimiento),
    pagination: { page, limit, total },
  };
}

export async function registrarMovimientoStock(
  input: CrearMovimientoBody,
  actor: AuthUser
): Promise<MovimientoStockDto> {
  const movId = await withTransaction(async (conn) => {
    const variante = await bloquearVarianteParaStockTx(conn, input.variantId);
    if (!variante) {
      throw new NotFoundError("Variante no encontrada.");
    }
    if (variante.activo !== 1) {
      throw new ConflictError(
        `La variante ${variante.sku} está inactiva.`,
        "INACTIVE_VARIANT"
      );
    }

    const stockAnterior = variante.stock_actual;
    let stockPosterior = stockAnterior;
    let cantidadMovimiento = 0;

    if (input.type === "INGRESO") {
      cantidadMovimiento = input.qty!;
      stockPosterior = stockAnterior + cantidadMovimiento;
    } else if (input.type === "EGRESO") {
      cantidadMovimiento = input.qty!;
      stockPosterior = stockAnterior - cantidadMovimiento;
      if (stockPosterior < 0) {
        throw new ConflictError(
          `El egreso dejaría stock negativo (${stockPosterior}) para ${variante.sku}.`,
          "NEGATIVE_STOCK"
        );
      }
    } else {
      stockPosterior = input.newStock!;
      const diff = Math.abs(stockPosterior - stockAnterior);
      if (diff === 0) {
        throw new BadRequestError(
          "El stock contado coincide con el stock actual; no hay ajuste que registrar."
        );
      }
      cantidadMovimiento = diff;
    }

    const newMovId = await actualizarStockYRegistrarMovimientoTx(conn, {
      varianteId: variante.id,
      usuarioId: actor.id,
      tipo: input.type,
      cantidad: cantidadMovimiento,
      stockAnterior,
      stockPosterior,
      motivo: input.reason,
    });

    await sincronizarAlertaStockTx(
      conn,
      variante.id,
      stockPosterior,
      variante.stock_minimo,
      actor.id
    );

    return newMovId;
  });

  invalidarCacheAgente();

  const created = await obtenerMovimientoPorIdRepo(movId);
  if (!created) {
    throw new NotFoundError("No se pudo recuperar el movimiento de stock.");
  }
  return mapMovimiento(created);
}
