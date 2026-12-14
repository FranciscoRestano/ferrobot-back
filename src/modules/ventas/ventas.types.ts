import type { PaymentBreakdown } from "./ventas.pricing";

export type PaymentMethodFront = "efectivo" | "transferencia" | "tarjeta";
export type PaymentMethodDb = "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
export type VentaEstado = "CONFIRMADA" | "ANULADA";

export interface SaleLineDto {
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
}

export interface SaleDto {
  id: number;
  number: string;
  at: Date | string;
  payment: PaymentMethodFront;
  status: VentaEstado;
  total: number;
  notes: string | null;
  seller: {
    id: number;
    name: string;
  };
  lines: SaleLineDto[];
  pricing?: PaymentBreakdown;
}

export interface SaleSummaryDto {
  id: number;
  number: string;
  at: Date | string;
  payment: PaymentMethodFront;
  status: VentaEstado;
  total: number;
  notes: string | null;
  seller: {
    id: number;
    name: string;
  };
}

export interface QuoteSaleResponseDto {
  lines: SaleLineDto[];
  pricing: PaymentBreakdown;
  comparativa: {
    subtotalBase: number;
    efectivo: number;
    transferencia: number;
    tarjeta1: number;
    tarjeta3: number;
    tarjeta6: number;
  };
}

export interface CierreCajaMethodSummary {
  count: number;
  total: number;
}

export interface CierreCajaDto {
  from: string;
  to: string;
  cantidadConfirmadas: number;
  totalConfirmado: number;
  cantidadAnuladas: number;
  totalAnulado: number;
  porFormaPago: {
    efectivo: CierreCajaMethodSummary;
    transferencia: CierreCajaMethodSummary;
    tarjeta: CierreCajaMethodSummary;
  };
  porVendedor?: Array<{
    userId: number;
    name: string;
    count: number;
    total: number;
  }>;
}
