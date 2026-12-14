import { env } from "../../config/env";
import { BadRequestError } from "../../shared/errors";
import type { PaymentMethodDb, PaymentMethodFront } from "./ventas.types";

export type AllowedInstallments = 1 | 3 | 6;

export interface PaymentBreakdown {
  payment: PaymentMethodFront;
  subtotalBase: number;
  adjustmentPct: number;
  adjustmentAmount: number;
  total: number;
  installments: AllowedInstallments;
  installmentAmount: number;
  amountReceived: number | null;
  change: number | null;
}

export interface PaymentRulesDto {
  efectivo: {
    discountPct: number;
    supportsChange: boolean;
  };
  transferencia: {
    adjustmentPct: number;
  };
  tarjeta: {
    installments: Array<{
      count: AllowedInstallments;
      surchargePct: number;
    }>;
  };
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

export function obtenerReglasMediosPago(): PaymentRulesDto {
  return {
    efectivo: {
      discountPct: env.payments.cashDiscountPct,
      supportsChange: true,
    },
    transferencia: {
      adjustmentPct: env.payments.transferAdjustmentPct,
    },
    tarjeta: {
      installments: [
        { count: 1, surchargePct: env.payments.cardSurchargeByInstallments[1] },
        { count: 3, surchargePct: env.payments.cardSurchargeByInstallments[3] },
        { count: 6, surchargePct: env.payments.cardSurchargeByInstallments[6] },
      ],
    },
  };
}

export function calcularLiquidacionPago(params: {
  subtotalBase: number;
  payment: PaymentMethodDb;
  installments: AllowedInstallments;
  amountReceived?: number;
}): PaymentBreakdown {
  const { subtotalBase, payment, installments, amountReceived } = params;

  if (payment !== "TARJETA" && installments !== 1) {
    throw new BadRequestError(
      "Las cuotas solo aplican a pagos con tarjeta."
    );
  }

  if (payment !== "EFECTIVO" && amountReceived !== undefined) {
    throw new BadRequestError(
      "El monto recibido para calcular vuelto solo aplica a pagos en efectivo."
    );
  }

  let adjustmentPct = 0;
  if (payment === "EFECTIVO") {
    adjustmentPct = -env.payments.cashDiscountPct;
  } else if (payment === "TRANSFERENCIA") {
    adjustmentPct = env.payments.transferAdjustmentPct;
  } else {
    adjustmentPct = env.payments.cardSurchargeByInstallments[installments];
  }

  const adjustmentAmount = round2(subtotalBase * (adjustmentPct / 100));
  const total = round2(Math.max(0, subtotalBase + adjustmentAmount));
  const installmentAmount = round2(total / installments);

  let resolvedAmountReceived: number | null = null;
  let change: number | null = null;

  if (payment === "EFECTIVO" && amountReceived !== undefined) {
    const received = round2(amountReceived);
    if (received < total) {
      throw new BadRequestError(
        `El monto recibido ($${received.toFixed(2)}) es menor al total a cobrar ($${total.toFixed(2)}).`
      );
    }
    resolvedAmountReceived = received;
    change = round2(received - total);
  }

  return {
    payment: payment.toLowerCase() as PaymentMethodFront,
    subtotalBase: round2(subtotalBase),
    adjustmentPct,
    adjustmentAmount,
    total,
    installments,
    installmentAmount,
    amountReceived: resolvedAmountReceived,
    change,
  };
}

export function construirNotaPago(
  breakdown: PaymentBreakdown,
  userNotes: string | null | undefined
): string | null {
  const parts: string[] = [];

  if (breakdown.adjustmentPct < 0) {
    parts.push(
      `Desc. ${Math.abs(breakdown.adjustmentPct)}% (-$${Math.abs(
        breakdown.adjustmentAmount
      ).toFixed(2)})`
    );
  } else if (breakdown.adjustmentPct > 0) {
    parts.push(
      `Recargo ${breakdown.adjustmentPct}% (+$${breakdown.adjustmentAmount.toFixed(
        2
      )})`
    );
  }

  if (breakdown.payment === "tarjeta") {
    parts.push(
      `${breakdown.installments} cuota(s) de $${breakdown.installmentAmount.toFixed(
        2
      )}`
    );
  }

  if (breakdown.amountReceived !== null && breakdown.change !== null) {
    parts.push(
      `Recibido $${breakdown.amountReceived.toFixed(2)}, vuelto $${breakdown.change.toFixed(
        2
      )}`
    );
  }

  const summary = parts.join(" | ");
  const cleanUserNotes = userNotes?.trim() || "";

  if (!cleanUserNotes && !summary) {
    return null;
  }

  const combined =
    cleanUserNotes && summary
      ? `${cleanUserNotes} · ${summary}`
      : cleanUserNotes || summary;

  return combined.slice(0, 255);
}
