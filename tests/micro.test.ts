import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/lib/defaults";
import { manageExit, initialStop } from "../src/lib/exit";
import { effectiveLimits, isMicroCapital, splitBalance } from "../src/lib/micro";
import { evaluateEntryRisk } from "../src/lib/risk";
import type { Position, TokenMarket } from "../src/lib/types";

const clean: TokenMarket = {
  mint: "MicroMint11111111111111111111111111111111",
  symbol: "MICRO",
  name: "Micro",
  source: "sim",
  venue: "pump",
  priceUsd: 0.01,
  priceSol: 0.00006,
  liquidityUsd: 180_000,
  volumeUsd: 40_000,
  changePct: 4,
  top10Pct: 12,
  devPct: 1,
  mintAuthority: false,
  freezeAuthority: false,
  rugScore: 90,
  whaleScore: 80,
  shillScore: 70,
  signalScore: 80,
  buySellImbalance: 0.3,
  bondingProgress: 70,
  graduated: false,
  redFlags: [],
};

describe("Micro-Capital Guard", () => {
  it("activates at or below the $100 threshold", () => {
    expect(isMicroCapital(100, 100)).toBe(true);
    expect(isMicroCapital(10, 100)).toBe(true);
    expect(isMicroCapital(5, 100)).toBe(true);
    expect(isMicroCapital(100.01, 100)).toBe(false);
    const limits = effectiveLimits(DEFAULT_LIMITS, 10);
    expect(limits.maxConcurrentPositions).toBe(1);
    expect(limits.hardStopPct).toBe(-8);
    expect(limits.minRugScore).toBe(88);
    expect(limits.maxDailyDrawdownPct).toBe(-5);
    expect(limits.consecutiveLossLimit).toBe(2);
  });

  it("vetoes a trade whose fees and slippage exceed 2% of size", () => {
    const decision = evaluateEntryRisk({
      equityUsd: 10,
      cashUsd: 10,
      solPriceUsd: 150,
      openPositions: 0,
      openExposureUsd: 0,
      dailyDrawdownPct: 0,
      weeklyDrawdownPct: 0,
      consecutiveLosses: 0,
      cooldownUntil: 0,
      now: 1,
      tokenCooldownUntil: 0,
      circuitBreaker: false,
      killSwitch: false,
      tradeUsd: 1.2,
      slippagePct: 1.5,
      simulationOk: true,
      mode: "demo",
      token: clean,
      limits: { ...DEFAULT_LIMITS, microPriorityFeeSol: 0.002 },
    });
    expect(decision.microGuard).toBe(true);
    expect(decision.allowed).toBe(false);
    expect(decision.vetoes).toContain("fee_to_size");
  });

  it("keeps a gas reserve so the account can still exit", () => {
    const split = splitBalance(5, DEFAULT_LIMITS.gasReserveSol, 150);
    expect(split.reserveUsd).toBeCloseTo(0.45, 5);
    expect(split.tradableUsd).toBeCloseTo(4.55, 5);
    const decision = evaluateEntryRisk({
      equityUsd: 5,
      cashUsd: 5,
      solPriceUsd: 150,
      openPositions: 0,
      openExposureUsd: 0,
      dailyDrawdownPct: 0,
      weeklyDrawdownPct: 0,
      consecutiveLosses: 0,
      cooldownUntil: 0,
      now: 1,
      tokenCooldownUntil: 0,
      circuitBreaker: false,
      killSwitch: false,
      tradeUsd: 4.8,
      slippagePct: 0.3,
      simulationOk: true,
      mode: "demo",
      token: clean,
      limits: DEFAULT_LIMITS,
    });
    expect(decision.vetoes).toContain("gas_reserve");
  });

  it("ratchets the stop to break-even after +15%", () => {
    const position: Position = {
      id: "p1",
      mint: clean.mint,
      symbol: "MICRO",
      qty: 100,
      entryPrice: 1,
      costUsd: 100,
      markPrice: 1.16,
      peakPrice: 1.16,
      stopPrice: initialStop(1, DEFAULT_LIMITS, 10),
      trailActive: false,
      breakEvenArmed: false,
      tpFilled: [],
      openedAt: 1,
      mode: "demo",
    };
    expect(position.stopPrice).toBeCloseTo(0.92, 5);
    const action = manageExit({
      position,
      price: 1.16,
      liquidityUsd: 180_000,
      limits: DEFAULT_LIMITS,
      equityUsd: 10,
    });
    expect(action.breakEvenArmed).toBe(true);
    expect(action.stopPrice).toBeGreaterThanOrEqual(1.015);
    const stopped = manageExit({
      position: { ...position, stopPrice: action.stopPrice, breakEvenArmed: true, peakPrice: 1.16 },
      price: 1.01,
      liquidityUsd: 180_000,
      limits: DEFAULT_LIMITS,
      equityUsd: 10,
    });
    expect(stopped.kind).toBe("close");
    expect(stopped.reason).toBe("break_even_stop");
  });

  it("requires the stricter micro rug score", () => {
    const decision = evaluateEntryRisk({
      equityUsd: 10,
      cashUsd: 10,
      solPriceUsd: 150,
      openPositions: 0,
      openExposureUsd: 0,
      dailyDrawdownPct: 0,
      weeklyDrawdownPct: 0,
      consecutiveLosses: 0,
      cooldownUntil: 0,
      now: 1,
      tokenCooldownUntil: 0,
      circuitBreaker: false,
      killSwitch: false,
      tradeUsd: 1.3,
      slippagePct: 0.2,
      simulationOk: true,
      mode: "demo",
      token: { ...clean, rugScore: 84 },
      limits: DEFAULT_LIMITS,
    });
    expect(decision.vetoes).toContain("rug_score");
  });
});
