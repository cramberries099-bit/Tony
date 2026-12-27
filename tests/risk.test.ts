import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/lib/defaults";
import { evaluateEntryRisk, shouldTripCircuit } from "../src/lib/risk";
import { runConsensus } from "../src/lib/consensus";
import type { TokenMarket } from "../src/lib/types";

const clean: TokenMarket = {
  mint: "CleanMint111111111111111111111111111111111",
  symbol: "CLEAN",
  name: "Clean",
  source: "sim",
  venue: "pump",
  priceUsd: 0.01,
  priceSol: 0.00006,
  liquidityUsd: 180_000,
  volumeUsd: 40_000,
  changePct: 4,
  top10Pct: 14,
  devPct: 2,
  mintAuthority: false,
  freezeAuthority: false,
  rugScore: 92,
  whaleScore: 80,
  shillScore: 70,
  signalScore: 78,
  buySellImbalance: 0.2,
  bondingProgress: 80,
  graduated: false,
  redFlags: [],
};

function baseRisk(overrides: Partial<Parameters<typeof evaluateEntryRisk>[0]> = {}) {
  return evaluateEntryRisk({
    equityUsd: 1_000_000,
    cashUsd: 1_000_000,
    solPriceUsd: 150,
    openPositions: 0,
    openExposureUsd: 0,
    dailyDrawdownPct: 0,
    weeklyDrawdownPct: 0,
    consecutiveLosses: 0,
    cooldownUntil: 0,
    now: 1_000,
    tokenCooldownUntil: 0,
    circuitBreaker: false,
    killSwitch: false,
    tradeUsd: 10_000,
    slippagePct: 0.4,
    simulationOk: true,
    mode: "demo",
    token: clean,
    limits: DEFAULT_LIMITS,
    ...overrides,
  });
}

describe("RISK hard veto", () => {
  it("passes a clean institutional ticket inside the 1% cap", () => {
    const decision = baseRisk();
    expect(decision.allowed).toBe(true);
    expect(decision.microGuard).toBe(false);
  });

  it("vetoes position size above 1% of equity", () => {
    const decision = baseRisk({ tradeUsd: 10_000.01 });
    expect(decision.allowed).toBe(false);
    expect(decision.vetoes).toContain("max_position");
  });

  it("vetoes liquidity below $50,000", () => {
    const decision = baseRisk({ token: { ...clean, liquidityUsd: 49_999 } });
    expect(decision.vetoes).toContain("liquidity_floor");
  });

  it("vetoes rug score, top-10, mint authority, and dev wallet", () => {
    expect(baseRisk({ token: { ...clean, rugScore: 79 } }).vetoes).toContain("rug_score");
    expect(baseRisk({ token: { ...clean, top10Pct: 20 } }).vetoes).toContain("top10");
    expect(baseRisk({ token: { ...clean, mintAuthority: true } }).vetoes).toContain("mint_authority");
    expect(baseRisk({ token: { ...clean, freezeAuthority: true } }).vetoes).toContain("freeze_authority");
    expect(baseRisk({ token: { ...clean, devPct: 5 } }).vetoes).toContain("dev_wallet");
  });

  it("vetoes daily drawdown, weekly drawdown, slippage, and missing simulation", () => {
    expect(baseRisk({ dailyDrawdownPct: -3 }).vetoes).toContain("daily_drawdown");
    expect(baseRisk({ weeklyDrawdownPct: -8 }).vetoes).toContain("weekly_drawdown");
    expect(baseRisk({ slippagePct: 1.51 }).vetoes).toContain("slippage");
    expect(baseRisk({ simulationOk: false }).vetoes).toContain("simulation");
  });

  it("blocks execution even when every other agent votes buy", () => {
    const result = runConsensus({
      token: { ...clean, liquidityUsd: 10_000 },
      limits: DEFAULT_LIMITS,
      risk: {
        equityUsd: 1_000_000,
        cashUsd: 1_000_000,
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
        tradeUsd: 5_000,
        slippagePct: 0.4,
        simulationOk: true,
        mode: "demo",
      },
    });
    expect(result.chief).toBe("BUY");
    expect(result.risk.allowed).toBe(false);
    expect(result.execute).toBe(false);
    expect(result.risk.vetoes).toContain("liquidity_floor");
  });

  it("trips the circuit breaker at the institutional drawdown limits", () => {
    expect(
      shouldTripCircuit({
        dailyDrawdownPct: -3,
        weeklyDrawdownPct: 0,
        limits: DEFAULT_LIMITS,
        equityUsd: 1_000_000,
      }),
    ).toBe("daily_drawdown");
    expect(
      shouldTripCircuit({
        dailyDrawdownPct: -1,
        weeklyDrawdownPct: -8,
        limits: DEFAULT_LIMITS,
        equityUsd: 1_000_000,
      }),
    ).toBe("weekly_drawdown");
  });
});
