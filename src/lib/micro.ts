import type { RiskLimits } from "./types";
import { cloneLimits } from "./defaults";

export function isMicroCapital(equityUsd: number, thresholdUsd: number): boolean {
  return Number.isFinite(equityUsd) && equityUsd <= thresholdUsd;
}

export function gasReserveUsd(gasReserveSol: number, solPriceUsd: number): number {
  return Math.max(0, gasReserveSol) * Math.max(0, solPriceUsd);
}

export function splitBalance(equityUsd: number, gasReserveSol: number, solPriceUsd: number) {
  const reserveUsd = gasReserveUsd(gasReserveSol, solPriceUsd);
  const tradableUsd = Math.max(0, equityUsd - reserveUsd);
  return { reserveUsd, tradableUsd, equityUsd };
}

export function effectiveLimits(base: RiskLimits, equityUsd: number): RiskLimits {
  const limits = cloneLimits(base);
  if (!isMicroCapital(equityUsd, base.microThresholdUsd)) return limits;
  limits.maxConcurrentPositions = 1;
  limits.maxPositionPct = base.microPositionPct;
  limits.maxOpenExposurePct = base.microPositionPct;
  limits.hardStopPct = base.microHardStopPct;
  limits.maxDailyDrawdownPct = base.microDailyDrawdownPct;
  limits.consecutiveLossLimit = base.microConsecutiveLossLimit;
  limits.minRugScore = base.microMinRugScore;
  limits.trailDistancePct = base.microTrailDistancePct;
  limits.priorityFeeSol = base.microPriorityFeeSol;
  return limits;
}

export function estimateRoundTripFeesUsd(input: {
  priorityFeeSol: number;
  solPriceUsd: number;
  slippagePct: number;
  tradeUsd: number;
  signatures?: number;
}): number {
  const signatures = input.signatures ?? 2;
  const baseFeeSol = 0.000005 * signatures;
  const networkUsd = (baseFeeSol + input.priorityFeeSol * signatures) * input.solPriceUsd;
  const slippageUsd = Math.max(0, input.tradeUsd) * (Math.max(0, input.slippagePct) / 100);
  return networkUsd + slippageUsd;
}

export function feeToSizePct(feeUsd: number, tradeUsd: number): number {
  if (!(tradeUsd > 0)) return Number.POSITIVE_INFINITY;
  return (feeUsd / tradeUsd) * 100;
}

export function microPositionUsd(tradableUsd: number, positionPct: number): number {
  const pct = Math.min(35, Math.max(25, positionPct));
  return Math.max(0, tradableUsd) * (pct / 100);
}
