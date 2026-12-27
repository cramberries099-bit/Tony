import type { Side } from "./types";

export interface PaperFillInput {
  side: Side;
  notionalUsd: number;
  midPrice: number;
  liquidityUsd: number;
  maxSlippagePct: number;
  priorityFeeUsd: number;
}

export interface PaperFill {
  filled: boolean;
  partial: boolean;
  qty: number;
  price: number;
  notionalUsd: number;
  feeUsd: number;
  slippagePct: number;
  reason: string;
}

export function simulatePaperFill(input: PaperFillInput): PaperFill {
  if (!(input.midPrice > 0) || !(input.notionalUsd > 0)) {
    return empty("invalid_order");
  }
  if (!(input.liquidityUsd > 0)) {
    return empty("no_liquidity");
  }

  const maxImpact = Math.max(0.05, input.maxSlippagePct - 0.08);
  const maxNotional = input.liquidityUsd * (maxImpact / 35);
  const depthCap = input.liquidityUsd * 0.04;
  const filledNotional = Math.min(input.notionalUsd, Math.max(Math.min(depthCap, maxNotional), Math.min(input.notionalUsd, maxNotional)));
  if (!(filledNotional > 0)) return empty("slippage_cap");
  const impactPct = Math.min(25, (filledNotional / input.liquidityUsd) * 100 * 0.35);
  const slipPct = 0.08 + impactPct;
  const partial = filledNotional + 1e-9 < input.notionalUsd;
  const direction = input.side === "buy" ? 1 : -1;
  const price = input.midPrice * (1 + direction * (slipPct / 100));
  const qty = filledNotional / price;
  const feeUsd = input.priorityFeeUsd + filledNotional * 0.003;

  return {
    filled: true,
    partial,
    qty,
    price,
    notionalUsd: filledNotional,
    feeUsd,
    slippagePct: slipPct,
    reason: partial ? "partial_fill" : "filled",
  };
}

function empty(reason: string): PaperFill {
  return {
    filled: false,
    partial: false,
    qty: 0,
    price: 0,
    notionalUsd: 0,
    feeUsd: 0,
    slippagePct: 0,
    reason,
  };
}
