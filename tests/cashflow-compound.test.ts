import { describe, expect, it } from "vitest";
import { applySkim, skimWinningProfit } from "../src/lib/cashflow";
import { applyCompoundSize, evaluateLadder } from "../src/lib/compound";
import { DEFAULT_LIMITS } from "../src/lib/defaults";
import { evaluateEntryRisk } from "../src/lib/risk";
import type { TokenMarket } from "../src/lib/types";

describe("CASHFLOW profit skim", () => {
  it("moves the default 30% of a winning realized profit into the protected vault", () => {
    const skim = skimWinningProfit(100, DEFAULT_LIMITS.profitSkimPct);
    expect(skim.skimUsd).toBeCloseTo(30, 8);
    expect(skim.keptUsd).toBeCloseTo(70, 8);

    const moved = applySkim({ cashUsd: 1_070, vaultUsd: 0, pnlUsd: 100, skimPct: 30 });
    expect(moved.skimUsd).toBeCloseTo(30, 8);
    expect(moved.vaultUsd).toBeCloseTo(30, 8);
    expect(moved.cashUsd).toBeCloseTo(1_040, 8);
  });

  it("does not skim a losing trade", () => {
    const moved = applySkim({ cashUsd: 900, vaultUsd: 40, pnlUsd: -25, skimPct: 30 });
    expect(moved.skimUsd).toBe(0);
    expect(moved.vaultUsd).toBe(40);
    expect(moved.cashUsd).toBe(900);
  });
});

describe("COMPOUND milestone ladder", () => {
  it("steps size up only after a milestone is cleared", () => {
    const start = evaluateLadder({ equityUsd: 25, startEquity: 25, positionUsd: 5 });
    expect(start.cleared).toBe(0);
    expect(start.floorUsd).toBe(25);
    expect(start.nextUsd).toBe(100);
    expect(start.sizeFactor).toBeCloseTo(0.7, 8);

    const stepped = evaluateLadder({ equityUsd: 100, startEquity: 25, positionUsd: 8 });
    expect(stepped.cleared).toBe(1);
    expect(stepped.floorUsd).toBe(100);
    expect(stepped.nextUsd).toBe(500);
    expect(stepped.sizeFactor).toBeCloseTo(0.8, 8);
    expect(applyCompoundSize(10, stepped.sizeFactor)).toBeCloseTo(8, 8);
  });

  it("uses the full RISK-capped size when the starting deposit is already above the ladder", () => {
    const ladder = evaluateLadder({ equityUsd: 1_000_000, startEquity: 1_000_000 });
    expect(ladder.nextUsd).toBeNull();
    expect(ladder.sizeFactor).toBe(1);
  });

  it("steps size back down when equity falls below the milestone floor", () => {
    const up = evaluateLadder({ equityUsd: 520, startEquity: 25 });
    expect(up.cleared).toBe(2);
    expect(up.sizeFactor).toBeCloseTo(0.9, 8);

    const down = evaluateLadder({ equityUsd: 480, startEquity: 25 });
    expect(down.cleared).toBe(1);
    expect(down.floorUsd).toBe(100);
    expect(down.sizeFactor).toBeCloseTo(0.8, 8);
    expect(down.sizeFactor).toBeLessThan(up.sizeFactor);
  });

  it("still lets RISK veto a compounded ticket that breaks a hard limit", () => {
    const token: TokenMarket = {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "LUMA",
      name: "Luma",
      source: "sim",
      venue: "pump",
      priceUsd: 0.01,
      priceSol: 0.00006,
      liquidityUsd: 12_000,
      volumeUsd: 4_000,
      changePct: 2,
      top10Pct: 12,
      devPct: 1,
      mintAuthority: false,
      freezeAuthority: false,
      rugScore: 94,
      whaleScore: 80,
      shillScore: 70,
      signalScore: 80,
      buySellImbalance: 0.2,
      bondingProgress: 90,
      graduated: true,
      redFlags: [],
    };
    const ladder = evaluateLadder({ equityUsd: 1_000, startEquity: 25 });
    const proposed = applyCompoundSize(10, ladder.sizeFactor);
    const decision = evaluateEntryRisk({
      equityUsd: 1_000,
      cashUsd: 1_000,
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
      tradeUsd: proposed,
      slippagePct: 0.4,
      simulationOk: true,
      mode: "demo",
      token,
      limits: DEFAULT_LIMITS,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.vetoes).toContain("liquidity_floor");
  });
});
