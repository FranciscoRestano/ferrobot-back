import { toCsv } from "../../shared/csv";
import { toExcelWithLogo } from "../../shared/excel";
import {
  obtenerDashboardKpisRepo,
  obtenerReporteInventarioValoradoRepo,
  obtenerReporteReposicionRepo,
  obtenerReporteVentasRepo,
} from "./reportes.repository";
import type {
  ReporteInventarioQuery,
  ReporteReposicionQuery,
  ReporteVentasQuery,
} from "./reportes.schemas";

export async function obtenerDashboardKpis() {
  const kpi = await obtenerDashboardKpisRepo();
  return {
    ventasHoy: Number(kpi.ventas_hoy),
    recaudacionHoy: Number(kpi.recaudacion_hoy),
    ventasMes: Number(kpi.ventas_mes),
    recaudacionMes: Number(kpi.recaudacion_mes),
    alertasPendientes: Number(kpi.alertas_pendientes),
    variantesSinStock: Number(kpi.variantes_sin_stock),
    variantesBajoMinimo: Number(kpi.variantes_bajo_minimo),
    valorInventarioCosto: Number(kpi.valor_inventario_costo),
    valorInventarioVenta: Number(kpi.valor_inventario_venta),
  };
}

export async function generarReporteVentas(query: ReporteVentasQuery) {
  const rows = await obtenerReporteVentasRepo({
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    ...(query.formaPago ? { formaPago: query.formaPago } : {}),
  });

  const items = rows.map((r) => ({
    id: r.id,
    remito: r.numero_remito,
    fecha: r.fecha,
    formaPago: r.forma_pago,
    vendedor: r.vendedor,
    cantidadItems: Number(r.cantidad_items),
    total: Number(r.total),
  }));

  const totalesPorPago: Record<string, number> = {};
  let totalGeneral = 0;

  for (const item of items) {
    totalGeneral = Number((totalGeneral + item.total).toFixed(2));
    totalesPorPago[item.formaPago] = Number(
      ((totalesPorPago[item.formaPago] ?? 0) + item.total).toFixed(2)
    );
  }

  if (query.format === "csv" || query.format === "xls") {
    const headers = [
      "Remito",
      "Fecha",
      "Forma de Pago",
      "Vendedor",
      "Items",
      "Total",
    ];
    const rows = items.map((item) => [
      item.remito,
      item.fecha instanceof Date
        ? item.fecha.toISOString()
        : String(item.fecha),
      item.formaPago,
      item.vendedor,
      item.cantidadItems,
      item.total.toFixed(2),
    ]);

    if (query.format === "xls") {
      const xls = toExcelWithLogo({
        title: "Reporte de Ventas por Período",
        subtitle: `Filtro: ${query.from ?? "inicio"} a ${query.to ?? "hoy"}${
          query.formaPago ? ` · Forma de pago: ${query.formaPago}` : ""
        }`,
        summary: [
          { label: "Ventas Confirmadas", value: String(items.length) },
          { label: "Total Recaudado", value: `$${totalGeneral.toFixed(2)}` },
        ],
        headers,
        rows,
      });
      return { format: "xls" as const, filename: "reporte-ventas.xls", xls };
    }

    const csv = toCsv(headers, rows);
    return { format: "csv" as const, filename: "reporte-ventas.csv", csv };
  }

  return {
    format: "json" as const,
    data: {
      resumen: {
        cantidadVentas: items.length,
        totalGeneral,
        totalesPorPago,
      },
      items,
    },
  };
}

export async function generarReporteReposicion(query: ReporteReposicionQuery) {
  const rows = await obtenerReporteReposicionRepo({
    ...(query.proveedorId !== undefined ? { proveedorId: query.proveedorId } : {}),
  });

  const items = rows.map((r) => ({
    varianteId: r.variante_id,
    sku: r.sku,
    producto: r.producto,
    marca: r.marca,
    atributo: r.atributo,
    proveedorId: r.proveedor_id,
    proveedor: r.proveedor,
    proveedorTelefono: r.proveedor_telefono,
    proveedorEmail: r.proveedor_email,
    stockActual: r.stock_actual,
    stockMinimo: r.stock_minimo,
    sugeridoReponer: Number(r.sugerido_reponer),
    costoUnitario: Number(r.costo_unitario),
    costoEstimadoReposicion: Number(r.costo_estimado_reposicion),
  }));

  const costoTotalEstimado = Number(
    items
      .reduce((acc, item) => acc + item.costoEstimadoReposicion, 0)
      .toFixed(2)
  );

  if (query.format === "csv" || query.format === "xls") {
    const headers = [
      "SKU",
      "Producto",
      "Marca",
      "Medida/Variante",
      "Proveedor",
      "Teléfono",
      "Email",
      "Stock Actual",
      "Stock Mínimo",
      "Sugerido Reponer",
      "Costo Unitario",
      "Costo Estimado",
    ];
    const rows = items.map((item) => [
      item.sku,
      item.producto,
      item.marca,
      item.atributo,
      item.proveedor,
      item.proveedorTelefono ?? "",
      item.proveedorEmail ?? "",
      item.stockActual,
      item.stockMinimo,
      item.sugeridoReponer,
      item.costoUnitario.toFixed(2),
      item.costoEstimadoReposicion.toFixed(2),
    ]);

    if (query.format === "xls") {
      const xls = toExcelWithLogo({
        title: "Reporte de Reposición a Proveedores",
        subtitle:
          query.proveedorId !== undefined
            ? `Proveedor #${query.proveedorId} · Variantes en o por debajo de stock mínimo`
            : "Todas las variantes activas en o por debajo de stock mínimo",
        summary: [
          { label: "Variantes a Reponer", value: String(items.length) },
          {
            label: "Costo Estimado Total",
            value: `$${costoTotalEstimado.toFixed(2)}`,
          },
        ],
        headers,
        rows,
      });
      return {
        format: "xls" as const,
        filename: "reporte-reposicion.xls",
        xls,
      };
    }

    const csv = toCsv(headers, rows);
    return { format: "csv" as const, filename: "reporte-reposicion.csv", csv };
  }

  return {
    format: "json" as const,
    data: {
      resumen: {
        cantidadVariantes: items.length,
        costoTotalEstimado,
      },
      items,
    },
  };
}

export async function generarReporteInventarioValorado(
  query: ReporteInventarioQuery
) {
  const rows = await obtenerReporteInventarioValoradoRepo({
    ...(query.categoriaId !== undefined ? { categoriaId: query.categoriaId } : {}),
  });

  const items = rows.map((r) => ({
    varianteId: r.variante_id,
    sku: r.sku,
    categoria: r.categoria,
    producto: r.producto,
    marca: r.marca,
    atributo: r.atributo,
    stockActual: r.stock_actual,
    costo: Number(r.costo),
    precioVenta: Number(r.precio_venta),
    valorCosto: Number(r.valor_costo),
    valorVenta: Number(r.valor_venta),
    margenEstimado: Number(r.margen_estimado),
  }));

  let valorTotalCosto = 0;
  let valorTotalVenta = 0;
  let margenTotalEstimado = 0;

  for (const item of items) {
    valorTotalCosto = Number((valorTotalCosto + item.valorCosto).toFixed(2));
    valorTotalVenta = Number((valorTotalVenta + item.valorVenta).toFixed(2));
    margenTotalEstimado = Number(
      (margenTotalEstimado + item.margenEstimado).toFixed(2)
    );
  }

  if (query.format === "csv" || query.format === "xls") {
    const headers = [
      "SKU",
      "Categoría",
      "Producto",
      "Marca",
      "Variante",
      "Stock Actual",
      "Costo Unitario",
      "Precio Venta",
      "Valor Costo",
      "Valor Venta",
      "Margen Estimado",
    ];
    const rows = items.map((item) => [
      item.sku,
      item.categoria,
      item.producto,
      item.marca,
      item.atributo,
      item.stockActual,
      item.costo.toFixed(2),
      item.precioVenta.toFixed(2),
      item.valorCosto.toFixed(2),
      item.valorVenta.toFixed(2),
      item.margenEstimado.toFixed(2),
    ]);

    if (query.format === "xls") {
      const xls = toExcelWithLogo({
        title: "Reporte de Inventario Valorado",
        subtitle:
          query.categoriaId !== undefined
            ? `Categoría #${query.categoriaId} · Valuación a costo y precio de venta`
            : "Valuación consolidada de stock activo a costo y precio de venta",
        summary: [
          { label: "Variantes Activas", value: String(items.length) },
          { label: "Valor a Costo", value: `$${valorTotalCosto.toFixed(2)}` },
          { label: "Valor a Venta", value: `$${valorTotalVenta.toFixed(2)}` },
          {
            label: "Margen Estimado",
            value: `$${margenTotalEstimado.toFixed(2)}`,
          },
        ],
        headers,
        rows,
      });
      return {
        format: "xls" as const,
        filename: "reporte-inventario-valorado.xls",
        xls,
      };
    }

    const csv = toCsv(headers, rows);
    return {
      format: "csv" as const,
      filename: "reporte-inventario-valorado.csv",
      csv,
    };
  }

  return {
    format: "json" as const,
    data: {
      resumen: {
        cantidadVariantes: items.length,
        valorTotalCosto,
        valorTotalVenta,
        margenTotalEstimado,
      },
      items,
    },
  };
}
