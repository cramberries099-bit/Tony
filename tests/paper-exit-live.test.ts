import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/lib/defaults";
import { manageExit } from "../src/lib/exit";
import { simulatePaperFill } from "../src/lib/paper";
import { bindLiveBuildToTicket, validateLiveTrade } from "../src/lib/live-tx";
import { runConsensus } from "../src/lib/consensus";
import { seedMarkets, upsertExternalToken } from "../src/lib/market";
import type { Position, TokenMarket } from "../src/lib/types";

describe("paper fills and trailing stops", () => {
  it("fills a paper buy with slippage and fees", () => {
    const fill = simulatePaperFill({
      side: "buy",
      notionalUsd: 1_000,
      midPrice: 2,
      liquidityUsd: 200_000,
      maxSlippagePct: 1.5,
      priorityFeeUsd: 0.03,
    });
    expect(fill.filled).toBe(true);
    expect(fill.price).toBeGreaterThan(2);
    expect(fill.qty).toBeGreaterThan(0);
    expect(fill.feeUsd).toBeGreaterThan(0);
  });

  it("partially fills when the order is large versus liquidity", () => {
    const fill = simulatePaperFill({
      side: "buy",
      notionalUsd: 20_000,
      midPrice: 1,
      liquidityUsd: 80_000,
      maxSlippagePct: 1.5,
      priorityFeeUsd: 0.03,
    });
    expect(fill.filled).toBe(true);
    expect(fill.partial).toBe(true);
    expect(fill.notionalUsd).toBeLessThan(20_000);
  });

  it("activates a trailing stop after +20% and exits on the trail", () => {
    const position: Position = {
      id: "p2",
      mint: "m",
      symbol: "LUMA",
      qty: 10,
      entryPrice: 100,
      costUsd: 1_000,
      markPrice: 130,
      peakPrice: 130,
      stopPrice: 88,
      trailActive: false,
      breakEvenArmed: false,
      tpFilled: [],
      openedAt: 1,
      mode: "demo",
    };
    const armed = manageExit({
      position,
      price: 130,
      liquidityUsd: 200_000,
      limits: DEFAULT_LIMITS,
      equityUsd: 1_000_000,
    });
    expect(armed.trailActive).toBe(true);
    expect(armed.stopPrice).toBeCloseTo(130 * 0.92, 5);
    const exit = manageExit({
      position: { ...position, trailActive: true, stopPrice: armed.stopPrice, peakPrice: 130 },
      price: 119,
      liquidityUsd: 200_000,
      limits: DEFAULT_LIMITS,
      equityUsd: 1_000_000,
    });
    expect(exit.kind).toBe("close");
    expect(exit.reason).toBe("trailing_stop");
  });

  it("takes the first staged profit at +35%", () => {
    const position: Position = {
      id: "p3",
      mint: "m",
      symbol: "LUMA",
      qty: 100,
      entryPrice: 1,
      costUsd: 100,
      markPrice: 1.36,
      peakPrice: 1.36,
      stopPrice: 0.88,
      trailActive: true,
      breakEvenArmed: false,
      tpFilled: [],
      openedAt: 1,
      mode: "demo",
    };
    const action = manageExit({
      position,
      price: 1.36,
      liquidityUsd: 200_000,
      limits: DEFAULT_LIMITS,
      equityUsd: 1_000_000,
    });
    expect(action.kind).toBe("partial");
    expect(action.reason).toBe("take_profit_35");
    expect(action.sellQty).toBeGreaterThan(0);
  });
});

describe("live transaction builder validation", () => {
  const valid = {
    publicKey: "11111111111111111111111111111111",
    action: "buy" as const,
    mint: "So11111111111111111111111111111111111111112",
    amount: 0.05,
    denominatedInSol: true,
    slippagePct: 1,
    priorityFeeSol: 0.0002,
    pool: "pump",
    maxSlippagePct: 1.5,
  };

  it("accepts a well-formed unsigned swap request", () => {
    const result = validateLiveTrade(valid);
    expect(result.ok).toBe(true);
  });

  it("rejects bad keys, oversized slippage, and unknown pools", () => {
    expect(validateLiveTrade({ ...valid, publicKey: "not-a-key" }).errors).toContain("invalid_public_key");
    expect(validateLiveTrade({ ...valid, mint: "bad" }).errors).toContain("invalid_mint");
    expect(validateLiveTrade({ ...valid, slippagePct: 2 }).errors).toContain("slippage_cap");
    expect(validateLiveTrade({ ...valid, pool: "unknown" }).errors).toContain("invalid_pool");
    expect(validateLiveTrade({ ...valid, amount: 0 }).errors).toContain("invalid_amount");
  });

  it("binds a live build to the approved ticket side, size, slippage, and pool", () => {
    const ticket = {
      mint: valid.mint,
      side: "buy" as const,
      notionalUsd: 150,
      qty: 10,
      slippagePct: 0.6,
      pool: "pump",
      expiresAt: Date.now() + 60_000,
    };
    const request = {
      action: "buy" as const,
      mint: valid.mint,
      amount: 1,
      denominatedInSol: true,
      slippagePct: 0.6,
      pool: "auto",
    };
    expect(bindLiveBuildToTicket({ ticket, request, solPriceUsd: 150 }).ok).toBe(true);
    expect(bindLiveBuildToTicket({ ticket, request: { ...request, action: "sell", denominatedInSol: false, amount: 10 }, solPriceUsd: 150 }).ok).toBe(false);
    expect(bindLiveBuildToTicket({ ticket, request: { ...request, amount: 4 }, solPriceUsd: 150 }).ok).toBe(false);
    expect(bindLiveBuildToTicket({ ticket, request: { ...request, slippagePct: 1.2 }, solPriceUsd: 150 }).ok).toBe(false);
    expect(bindLiveBuildToTicket({ ticket, request: { ...request, pool: "jupiter" }, solPriceUsd: 150 }).ok).toBe(false);
  });
});

describe("consensus pipeline", () => {
  it("lets a clean high-conviction token through when RISK passes", () => {
    const token: TokenMarket = {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "LUMA",
      name: "Luma",
      source: "sim",
      venue: "pump",
      priceUsd: 0.01,
      priceSol: 0.00006,
      liquidityUsd: 200_000,
      volumeUsd: 50_000,
      changePct: 3,
      top10Pct: 12,
      devPct: 1,
      mintAuthority: false,
      freezeAuthority: false,
      rugScore: 93,
      whaleScore: 82,
      shillScore: 70,
      signalScore: 80,
      buySellImbalance: 0.25,
      bondingProgress: 90,
      graduated: true,
      redFlags: [],
    };
    const result = runConsensus({
      token,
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
        tradeUsd: 8_000,
        slippagePct: 0.4,
        simulationOk: true,
        mode: "demo",
      },
    });
    expect(result.execute).toBe(true);
    expect(result.votes).toHaveLength(11);
    expect(result.votes.map((vote) => vote.agent)).toEqual([
      "NEWS",
      "SCOUT",
      "RUG",
      "WHALE",
      "SHILL",
      "SIGNAL",
      "CASHFLOW",
      "COMPOUND",
      "RISK",
      "CHIEF",
      "SNIPER",
    ]);
    expect(result.votes[0]?.agent).toBe("NEWS");
  });

  it("keeps demo seed tokens when live feeds fill the watchlist", () => {
    const books = seedMarkets(150);
    const seeds = books.map((book) => book.token.symbol);
    for (let index = 0; index < 20; index += 1) {
      upsertExternalToken(
        books,
        {
          ...books[0].token,
          mint: `EXT${index}`,
          symbol: `EXT${index}`,
          source: "dex",
          rugScore: 55,
          redFlags: ["unverified_safety"],
        },
        150,
      );
    }
    expect(seeds.every((symbol) => books.some((book) => book.token.symbol === symbol))).toBe(true);
    expect(books.length).toBeLessThanOrEqual(16);
  });
});
