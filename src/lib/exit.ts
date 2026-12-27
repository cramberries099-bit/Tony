import type { Position, RiskLimits } from "./types";
import { effectiveLimits, isMicroCapital } from "./micro";

export interface ExitAction {
  kind: "hold" | "partial" | "close";
  sellQty: number;
  reason: string;
  stopPrice: number;
  trailActive: boolean;
  breakEvenArmed: boolean;
  tpFilled: number[];
}

export function initialStop(entryPrice: number, limits: RiskLimits, equityUsd: number): number {
  const effective = effectiveLimits(limits, equityUsd);
  return entryPrice * (1 + effective.hardStopPct / 100);
}

export function manageExit(input: {
  position: Position;
  price: number;
  liquidityUsd: number;
  limits: RiskLimits;
  equityUsd: number;
}): ExitAction {
  const limits = effectiveLimits(input.limits, input.equityUsd);
  const micro = isMicroCapital(input.equityUsd, input.limits.microThresholdUsd);
  const pos = input.position;
  const price = input.price;
  const peak = Math.max(pos.peakPrice, price);
  const pnlPct = ((price - pos.entryPrice) / pos.entryPrice) * 100;
  let stopPrice = pos.stopPrice;
  let trailActive = pos.trailActive;
  let breakEvenArmed = pos.breakEvenArmed;
  const tpFilled = [...pos.tpFilled];

  if (micro && pnlPct >= limits.breakEvenTriggerPct) {
    const locked = pos.entryPrice * (1 + limits.breakEvenLockPct / 100);
    stopPrice = Math.max(stopPrice, locked);
    breakEvenArmed = true;
  }

  const trailTrigger = micro ? limits.breakEvenTriggerPct : limits.trailActivatePct;
  if (pnlPct >= trailTrigger || peak >= pos.entryPrice * (1 + limits.trailActivatePct / 100)) {
    trailActive = true;
    const trailStop = peak * (1 - limits.trailDistancePct / 100);
    stopPrice = Math.max(stopPrice, trailStop);
  }

  if (input.liquidityUsd < input.limits.minLiquidityUsd * 0.15) {
    return {
      kind: "close",
      sellQty: pos.qty,
      reason: "liquidity_vanish",
      stopPrice,
      trailActive,
      breakEvenArmed,
      tpFilled,
    };
  }

  if (price <= stopPrice) {
    const reason = breakEvenArmed && stopPrice >= pos.entryPrice ? "break_even_stop" : trailActive ? "trailing_stop" : "hard_stop";
    return {
      kind: "close",
      sellQty: pos.qty,
      reason,
      stopPrice,
      trailActive,
      breakEvenArmed,
      tpFilled,
    };
  }

  if (micro && pnlPct >= limits.microPartialLockPct && !tpFilled.includes(limits.microPartialLockPct)) {
    tpFilled.push(limits.microPartialLockPct);
    return {
      kind: "partial",
      sellQty: pos.qty * 0.4,
      reason: "micro_partial_lock",
      stopPrice,
      trailActive: true,
      breakEvenArmed: true,
      tpFilled,
    };
  }

  if (!micro) {
    for (const stage of limits.takeProfits) {
      if (pnlPct >= stage.pct && !tpFilled.includes(stage.pct)) {
        tpFilled.push(stage.pct);
        const sellQty = Math.min(pos.qty, (pos.qty / remainingFraction(pos.tpFilled, limits)) * (stage.sellPct / 100));
        const moonbag = stage.pct >= 150;
        return {
          kind: moonbag && sellQty >= pos.qty * 0.98 ? "close" : "partial",
          sellQty: Math.min(pos.qty, Math.max(0, sellQty)),
          reason: moonbag ? "take_profit_moonbag" : `take_profit_${stage.pct}`,
          stopPrice,
          trailActive: true,
          breakEvenArmed,
          tpFilled,
        };
      }
    }
  }

  return {
    kind: "hold",
    sellQty: 0,
    reason: "hold",
    stopPrice,
    trailActive,
    breakEvenArmed,
    tpFilled,
  };
}

function remainingFraction(filled: number[], limits: RiskLimits): number {
  const sold = limits.takeProfits.filter((stage) => filled.includes(stage.pct)).reduce((sum, stage) => sum + stage.sellPct, 0);
  return Math.max(0.01, (100 - sold) / 100);
}
