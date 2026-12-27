import type { RiskLimits, TokenMarket } from "./types";
import {
  effectiveLimits,
  estimateRoundTripFeesUsd,
  feeToSizePct,
  isMicroCapital,
  splitBalance,
} from "./micro";

export interface RiskContext {
  equityUsd: number;
  cashUsd: number;
  solPriceUsd: number;
  openPositions: number;
  openExposureUsd: number;
  dailyDrawdownPct: number;
  weeklyDrawdownPct: number;
  consecutiveLosses: number;
  cooldownUntil: number;
  now: number;
  tokenCooldownUntil: number;
  circuitBreaker: boolean;
  killSwitch: boolean;
  tradeUsd: number;
  slippagePct: number;
  simulationOk: boolean;
  mode: "demo" | "live";
  token: TokenMarket;
  limits: RiskLimits;
  newsCritical?: boolean;
}

export interface RiskDecision {
  allowed: boolean;
  vetoes: string[];
  microGuard: boolean;
  sizedUsd: number;
  feeUsd: number;
  feeToSizePct: number;
  tradableUsd: number;
  gasReserveUsd: number;
}

export function evaluateEntryRisk(ctx: RiskContext): RiskDecision {
  const limits = effectiveLimits(ctx.limits, ctx.equityUsd);
  const microGuard = isMicroCapital(ctx.equityUsd, ctx.limits.microThresholdUsd);
  const { reserveUsd, tradableUsd } = splitBalance(ctx.equityUsd, limits.gasReserveSol, ctx.solPriceUsd);
  const vetoes: string[] = [];

  if (ctx.killSwitch) vetoes.push("kill_switch");
  if (ctx.circuitBreaker) vetoes.push("circuit_breaker");
  if (ctx.newsCritical) vetoes.push("news_critical");
  if (ctx.dailyDrawdownPct <= limits.maxDailyDrawdownPct) vetoes.push("daily_drawdown");
  if (ctx.weeklyDrawdownPct <= ctx.limits.maxWeeklyDrawdownPct) vetoes.push("weekly_drawdown");
  if (ctx.consecutiveLosses >= limits.consecutiveLossLimit && ctx.now < ctx.cooldownUntil) {
    vetoes.push("loss_cooldown");
  }
  if (ctx.now < ctx.tokenCooldownUntil) vetoes.push("token_cooldown");
  if (ctx.openPositions >= limits.maxConcurrentPositions) vetoes.push("max_positions");

  const maxPositionUsd = microGuard
    ? tradableUsd * (limits.maxPositionPct / 100)
    : ctx.equityUsd * (limits.maxPositionPct / 100);
  const sizedUsd = Math.min(ctx.tradeUsd, maxPositionUsd);
  if (ctx.tradeUsd - maxPositionUsd > 1e-6) vetoes.push("max_position");

  const exposureCap = microGuard
    ? tradableUsd * (limits.maxOpenExposurePct / 100)
    : ctx.equityUsd * (ctx.limits.maxOpenExposurePct / 100);
  if (ctx.openExposureUsd + ctx.tradeUsd - exposureCap > 1e-6) vetoes.push("max_exposure");

  if (ctx.token.liquidityUsd < limits.minLiquidityUsd) vetoes.push("liquidity_floor");
  if (ctx.slippagePct > limits.maxSlippagePct) vetoes.push("slippage");
  if (ctx.token.top10Pct >= limits.maxTop10Pct) vetoes.push("top10");
  if (limits.requireMintRevoked && ctx.token.mintAuthority) vetoes.push("mint_authority");
  if (limits.requireFreezeRevoked && ctx.token.freezeAuthority) vetoes.push("freeze_authority");
  if (ctx.token.devPct >= limits.maxDevPct) vetoes.push("dev_wallet");
  if (ctx.token.rugScore < limits.minRugScore) vetoes.push("rug_score");
  if (ctx.token.redFlags.length > 0) vetoes.push("rug_red_flag");
  if (limits.requirePreTradeSim && !ctx.simulationOk) vetoes.push("simulation");

  const feeUsd = estimateRoundTripFeesUsd({
    priorityFeeSol: limits.priorityFeeSol,
    solPriceUsd: ctx.solPriceUsd,
    slippagePct: ctx.slippagePct,
    tradeUsd: ctx.tradeUsd,
  });
  const feePct = feeToSizePct(feeUsd, ctx.tradeUsd);
  if (microGuard && feePct > limits.feeToSizeMaxPct) vetoes.push("fee_to_size");

  const cashAfter = ctx.cashUsd - ctx.tradeUsd;
  if (cashAfter + 1e-9 < reserveUsd) vetoes.push("gas_reserve");
  if (ctx.tradeUsd > tradableUsd + 1e-9) vetoes.push("gas_reserve");

  if (microGuard) {
    if (ctx.token.whaleScore < 70) vetoes.push("whale_confirm");
    if (ctx.token.signalScore < 70) vetoes.push("signal_confirm");
  }

  return {
    allowed: vetoes.length === 0,
    vetoes,
    microGuard,
    sizedUsd,
    feeUsd,
    feeToSizePct: feePct,
    tradableUsd,
    gasReserveUsd: reserveUsd,
  };
}

export function drawdownPct(equity: number, start: number): number {
  if (!(start > 0)) return 0;
  return ((equity - start) / start) * 100;
}

export function shouldTripCircuit(input: {
  dailyDrawdownPct: number;
  weeklyDrawdownPct: number;
  limits: RiskLimits;
  equityUsd: number;
}): string | null {
  const limits = effectiveLimits(input.limits, input.equityUsd);
  if (input.dailyDrawdownPct <= limits.maxDailyDrawdownPct) return "daily_drawdown";
  if (input.weeklyDrawdownPct <= input.limits.maxWeeklyDrawdownPct) return "weekly_drawdown";
  return null;
}
