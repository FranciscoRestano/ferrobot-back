import crypto from "node:crypto";
import { withTransaction } from "../../db/pool";
import type { AuthUser } from "../../middlewares/auth";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors";
import { parsePagination } from "../../shared/pagination";
import { sincronizarAlertaStockTx } from "../catalogo/catalogo.repository";
import { invalidarCacheAgente } from "../ferreteria-agent";
import {
  calcularLiquidacionPago,
  construirNotaPago,
  obtenerReglasMediosPago,
  type PaymentBreakdown,
  type PaymentRulesDto,
} from "./ventas.pricing";
import {
  actualizarRemitoVentaTx,
  actualizarStockVarianteTx,
  bloquearVariantesParaVentaTx,
  insertarDetalleVentaTx,
  insertarMovimientoVentaTx,
  insertarVentaTx,
  listarVentasRepo,
  marcarVentaAnuladaTx,
  obtenerArqueoCajaRepo,
  obtenerDetallesVentaRepo,
  obtenerVariantesParaCotizacionRepo,
  obtenerVentaCabeceraRepo,
  type DetalleVentaRow,
  type VarianteBloqueadaRow,
  type VentaCabeceraRow,
} from "./ventas.repository";
import type {
  CierreCajaQuery,
  CotizarVentaBody,
  CrearVentaBody,
  ListarVentasQuery,
} from "./ventas.schemas";
import type {
  CierreCajaDto,
  PaymentMethodDb,
  PaymentMethodFront,
  QuoteSaleResponseDto,
  SaleDto,
  SaleLineDto,
  SaleSummaryDto,
} from "./ventas.types";

function toFrontPayment(payment: PaymentMethodDb): PaymentMethodFront {
  return payment.toLowerCase() as PaymentMethodFront;
}

function mapSaleSummary(row: VentaCabeceraRow): SaleSummaryDto {
  return {
    id: row.id,
    number: row.numero_remito,
    at: row.fecha,
    payment: toFrontPayment(row.forma_pago),
    status: row.estado,
    total: Number(row.total),
    notes: row.observaciones,
    seller: {
      id: row.usuario_id,
      name: row.vendedor_nombre,
    },
  };
}

function mapSaleLine(row: DetalleVentaRow): SaleLineDto {
  return {
    variantId: row.variante_id,
    productId: row.producto_id,
    sku: row.sku,
    productCode: row.codigo_base,
    productName: row.producto_nombre,
    brand: row.marca_nombre,
    variantLabel: row.atributo,
    qty: row.cantidad,
    unitPrice: Number(row.precio_unitario),
    subtotal: Number(row.subtotal),
  };
}

function validarYPrepararLineas(
  items: Array<{ variantId: number; qty: number }>,
  lockedRows: VarianteBloqueadaRow[]
) {
  const byId = new Map(lockedRows.map((row) => [row.variante_id, row]));
  let subtotalBase = 0;

  const preparedLines: Array<{
    variantId: number;
    productId: number;
    sku: string;
    productCode: string;
    productName: string;
    brand: string;
    variantLabel: string;
    qty: number;
    unitPrice: number;
    subtotal: number;
    stockAnterior: number;
    stockPosterior: number;
    stockMinimo: number;
  }> = [];

  for (const item of items) {
    const row = byId.get(item.variantId);
    if (!row) {
      throw new BadRequestError(`La variante #${item.variantId} no existe.`);
    }
    if (
      row.variante_activa !== 1 ||
      row.producto_activo !== 1 ||
      row.marca_activo !== 1 ||
      row.categoria_activo !== 1
    ) {
      throw new ConflictError(
        `El producto ${row.producto_nombre} (${row.sku}) no está activo para la venta.`,
        "INACTIVE_VARIANT"
      );
    }
    if (row.stock_actual < item.qty) {
      throw new ConflictError(
        `Stock insuficiente para ${row.producto_nombre} (${row.sku}): disponible ${row.stock_actual}, solicitado ${item.qty}.`,
        "INSUFFICIENT_STOCK",
        {
          variantId: row.variante_id,
          sku: row.sku,
          available: row.stock_actual,
          requested: item.qty,
        }
      );
    }

    const unitPrice = Number(row.precio_venta);
    const subtotal = Number((unitPrice * item.qty).toFixed(2));
    subtotalBase = Number((subtotalBase + subtotal).toFixed(2));

    preparedLines.push({
      variantId: row.variante_id,
      productId: row.producto_id,
      sku: row.sku,
      productCode: row.codigo_base,
      productName: row.producto_nombre,
      brand: row.marca_nombre,
      variantLabel: row.atributo,
      qty: item.qty,
      unitPrice,
      subtotal,
      stockAnterior: row.stock_actual,
      stockPosterior: row.stock_actual - item.qty,
      stockMinimo: row.stock_minimo,
    });
  }

  return { subtotalBase, preparedLines };
}

export function obtenerConfigMediosPago(): PaymentRulesDto {
  return obtenerReglasMediosPago();
}

export async function cotizarVenta(
  input: CotizarVentaBody
): Promise<QuoteSaleResponseDto> {
  const variantIds = input.items.map((i) => i.variantId);
  const rows = await obtenerVariantesParaCotizacionRepo(variantIds);
  const { subtotalBase, preparedLines } = validarYPrepararLineas(
    input.items,
    rows
  );

  const pricing = calcularLiquidacionPago({
    subtotalBase,
    payment: input.payment,
    installments: input.installments,
    amountReceived: input.amountReceived,
  });

  const efectivo = calcularLiquidacionPago({
    subtotalBase,
    payment: "EFECTIVO",
    installments: 1,
  }).total;
  const transferencia = calcularLiquidacionPago({
    subtotalBase,
    payment: "TRANSFERENCIA",
    installments: 1,
  }).total;
  const tarjeta1 = calcularLiquidacionPago({
    subtotalBase,
    payment: "TARJETA",
    installments: 1,
  }).total;
  const tarjeta3 = calcularLiquidacionPago({
    subtotalBase,
    payment: "TARJETA",
    installments: 3,
  }).total;
  const tarjeta6 = calcularLiquidacionPago({
    subtotalBase,
    payment: "TARJETA",
    installments: 6,
  }).total;

  return {
    lines: preparedLines.map((line) => ({
      variantId: line.variantId,
      productId: line.productId,
      sku: line.sku,
      productCode: line.productCode,
      productName: line.productName,
      brand: line.brand,
      variantLabel: line.variantLabel,
      qty: line.qty,
      unitPrice: line.unitPrice,
      subtotal: line.subtotal,
    })),
    pricing,
    comparativa: {
      subtotalBase,
      efectivo,
      transferencia,
      tarjeta1,
      tarjeta3,
      tarjeta6,
    },
  };
}

export async function registrarVenta(
  input: CrearVentaBody,
  actor: AuthUser
): Promise<SaleDto> {
  let pricingApplied: PaymentBreakdown | undefined;

  const ventaId = await withTransaction(async (conn) => {
    const variantIds = input.items.map((i) => i.variantId);
    const lockedRows = await bloquearVariantesParaVentaTx(conn, variantIds);
    const { subtotalBase, preparedLines } = validarYPrepararLineas(
      input.items,
      lockedRows
    );

    const pricing = calcularLiquidacionPago({
      subtotalBase,
      payment: input.payment,
      installments: input.installments,
      amountReceived: input.amountReceived,
    });
    pricingApplied = pricing;

    const observaciones = construirNotaPago(pricing, input.notes);
    const tempRemito = `TMP-${crypto.randomUUID().slice(0, 16)}`;
    const newVentaId = await insertarVentaTx(conn, {
      tempRemito,
      usuarioId: actor.id,
      formaPago: input.payment,
      total: pricing.total,
      observaciones,
    });

    const numeroRemito = `REM-${String(newVentaId).padStart(6, "0")}`;
    await actualizarRemitoVentaTx(conn, newVentaId, numeroRemito);

    for (const line of preparedLines) {
      await insertarDetalleVentaTx(conn, {
        ventaId: newVentaId,
        varianteId: line.variantId,
        cantidad: line.qty,
        precioUnitario: line.unitPrice,
        subtotal: line.subtotal,
      });

      await actualizarStockVarianteTx(
        conn,
        line.variantId,
        line.stockPosterior
      );

      await insertarMovimientoVentaTx(conn, {
        varianteId: line.variantId,
        usuarioId: actor.id,
        tipo: "EGRESO",
        cantidad: line.qty,
        stockAnterior: line.stockAnterior,
        stockPosterior: line.stockPosterior,
        motivo: `Venta ${numeroRemito}`,
        ventaId: newVentaId,
      });

      await sincronizarAlertaStockTx(
        conn,
        line.variantId,
        line.stockPosterior,
        line.stockMinimo,
        actor.id
      );
    }

    return newVentaId;
  });

  invalidarCacheAgente();

  const cabecera = await obtenerVentaCabeceraRepo(ventaId);
  const detalles = await obtenerDetallesVentaRepo(ventaId);
  if (!cabecera) {
    throw new NotFoundError("No se pudo recuperar la venta registrada.");
  }

  return {
    ...mapSaleSummary(cabecera),
    lines: detalles.map(mapSaleLine),
    ...(pricingApplied ? { pricing: pricingApplied } : {}),
  };
}

export async function listarVentas(
  query: ListarVentasQuery,
  actor: AuthUser
): Promise<{
  items: SaleSummaryDto[];
  pagination: { page: number; limit: number; total: number };
}> {
  const { page, limit, offset } = parsePagination(query.page, query.limit);

  // El Vendedor solo accede a sus propias ventas (docs/seguridad.md §3.3).
  const usuarioId = actor.rol === "ADMIN" ? query.usuarioId : actor.id;

  const { rows, total } = await listarVentasRepo({
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    ...(query.estado ? { estado: query.estado } : {}),
    ...(query.formaPago ? { formaPago: query.formaPago } : {}),
    ...(usuarioId !== undefined ? { usuarioId } : {}),
    limit,
    offset,
  });

  return {
    items: rows.map(mapSaleSummary),
    pagination: { page, limit, total },
  };
}

export async function obtenerVentaPorId(
  ventaId: number,
  actor: AuthUser
): Promise<SaleDto> {
  const cabecera = await obtenerVentaCabeceraRepo(ventaId);
  if (!cabecera) {
    throw new NotFoundError("Venta no encontrada.");
  }

  if (actor.rol !== "ADMIN" && cabecera.usuario_id !== actor.id) {
    throw new ForbiddenError("No podés consultar ventas de otro usuario.");
  }

  const detalles = await obtenerDetallesVentaRepo(ventaId);
  return {
    ...mapSaleSummary(cabecera),
    lines: detalles.map(mapSaleLine),
  };
}

export async function anularVenta(
  ventaId: number,
  actor: AuthUser
): Promise<SaleDto> {
  await withTransaction(async (conn) => {
    const cabecera = await obtenerVentaCabeceraRepo(ventaId, conn, true);
    if (!cabecera) {
      throw new NotFoundError("Venta no encontrada.");
    }
    if (cabecera.estado === "ANULADA") {
      throw new ConflictError(
        `La venta ${cabecera.numero_remito} ya fue anulada.`
      );
    }

    const detalles = await obtenerDetallesVentaRepo(ventaId, conn);
    const variantIds = detalles.map((d) => d.variante_id);
    const lockedVars = await bloquearVariantesParaVentaTx(conn, variantIds);
    const byId = new Map(lockedVars.map((v) => [v.variante_id, v]));

    await marcarVentaAnuladaTx(conn, ventaId);

    for (const det of detalles) {
      const variante = byId.get(det.variante_id);
      if (!variante) continue;

      const stockAnterior = variante.stock_actual;
      const stockPosterior = stockAnterior + det.cantidad;

      await actualizarStockVarianteTx(conn, det.variante_id, stockPosterior);

      await insertarMovimientoVentaTx(conn, {
        varianteId: det.variante_id,
        usuarioId: actor.id,
        tipo: "INGRESO",
        cantidad: det.cantidad,
        stockAnterior,
        stockPosterior,
        motivo: `Anulación de venta ${cabecera.numero_remito}`,
        ventaId,
      });

      await sincronizarAlertaStockTx(
        conn,
        det.variante_id,
        stockPosterior,
        variante.stock_minimo,
        actor.id
      );
    }
  });

  invalidarCacheAgente();
  return obtenerVentaPorId(ventaId, actor);
}

export async function obtenerCierreCaja(
  query: CierreCajaQuery,
  actor: AuthUser
): Promise<CierreCajaDto> {
  const hoy = new Date().toISOString().slice(0, 10);
  const from = query.from ?? query.date ?? hoy;
  const to = query.to ?? query.date ?? hoy;

  if (from > to) {
    throw new BadRequestError("La fecha 'from' no puede ser posterior a 'to'.");
  }

  const usuarioId = actor.rol === "ADMIN" ? undefined : actor.id;
  const { porFormaPago, porVendedor } = await obtenerArqueoCajaRepo({
    from,
    to,
    ...(usuarioId !== undefined ? { usuarioId } : {}),
  });

  const porMetodo = {
    efectivo: { count: 0, total: 0 },
    transferencia: { count: 0, total: 0 },
    tarjeta: { count: 0, total: 0 },
  };

  let cantidadConfirmadas = 0;
  let totalConfirmado = 0;
  let cantidadAnuladas = 0;
  let totalAnulado = 0;

  for (const row of porFormaPago) {
    const count = Number(row.cantidad);
    const total = Number(row.total);
    if (row.estado === "ANULADA") {
      cantidadAnuladas += count;
      totalAnulado = Number((totalAnulado + total).toFixed(2));
      continue;
    }

    cantidadConfirmadas += count;
    totalConfirmado = Number((totalConfirmado + total).toFixed(2));
    const key = toFrontPayment(row.forma_pago);
    porMetodo[key] = {
      count: porMetodo[key].count + count,
      total: Number((porMetodo[key].total + total).toFixed(2)),
    };
  }

  return {
    from,
    to,
    cantidadConfirmadas,
    totalConfirmado,
    cantidadAnuladas,
    totalAnulado,
    porFormaPago: porMetodo,
    ...(actor.rol === "ADMIN"
      ? {
          porVendedor: porVendedor.map((v) => ({
            userId: v.usuario_id,
            name: v.vendedor_nombre,
            count: Number(v.cantidad),
            total: Number(v.total),
          })),
        }
      : {}),
  };
}
