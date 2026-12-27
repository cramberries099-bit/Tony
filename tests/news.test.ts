import { describe, expect, it } from "vitest";
import { runConsensus } from "../src/lib/consensus";
import { DEFAULT_LIMITS } from "../src/lib/defaults";
import { analyzeHeadline, buildNewsBrief, neutralBrief, NEWS_RECIPIENTS } from "../src/lib/news";
import type { TokenMarket } from "../src/lib/types";

const clean: TokenMarket = {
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

const risk = {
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
  mode: "demo" as const,
};

describe("NEWS pre-decision broadcast", () => {
  it("scores a critical exploit headline and marks a black-swan regime", () => {
    const headline = analyzeHeadline({
      title: "Solana bridge exploit drains funds after validator outage",
      source: "Test",
      sample: true,
    });
    expect(headline.sentiment).toBeLessThanOrEqual(-40);
    expect(headline.impact).toBe("CRITICAL");
    expect(["exploit", "solana_outage"]).toContain(headline.category);
    const brief = buildNewsBrief([headline], "fallback");
    expect(brief.regime).toBe("BLACK_SWAN");
    expect(brief.criticalNegative).toBe(true);
    expect(brief.recipients).toEqual(NEWS_RECIPIENTS);
  });

  it("runs NEWS before consensus and attaches the brief to downstream agents", () => {
    const brief = buildNewsBrief(
      [analyzeHeadline({ title: "Solana meme listing lifts ecosystem narrative", source: "Test", sample: true })],
      "fallback",
    );
    const result = runConsensus({ token: clean, limits: DEFAULT_LIMITS, risk, news: brief });
    expect(result.votes[0]?.agent).toBe("NEWS");
    expect(result.news.recipients).toContain("SCOUT");
    expect(result.news.recipients).toContain("RISK");
    expect(result.news.recipients).toContain("EXIT");
    expect(result.news.recipients).toContain("COMPOUND");
    expect(result.execute).toBe(true);
  });

  it("makes RISK veto new entries on a CRITICAL negative news alert", () => {
    const brief = buildNewsBrief(
      [analyzeHeadline({ title: "Critical Solana outage halts trading after exchange hack", source: "Test", sample: true })],
      "fallback",
    );
    const result = runConsensus({ token: clean, limits: DEFAULT_LIMITS, risk, news: brief });
    expect(result.votes[0]?.agent).toBe("NEWS");
    expect(result.risk.allowed).toBe(false);
    expect(result.risk.vetoes).toContain("news_critical");
    expect(result.execute).toBe(false);
  });

  it("does not treat bank, hacking roundups, or the demo fallback as a black swan", () => {
    const bank = analyzeHeadline({ title: "Ripple Becomes a Bank as XRP Breaks Below $1", source: "Test", sample: true });
    const roundup = analyzeHeadline({ title: "The Year in AI Security 2026: The Machines Start Hacking on Their Own", source: "Test", sample: true });
    const breach = analyzeHeadline({ title: "Lido operator Launchnodes to exit Ethereum validators following security breach", source: "Test", sample: true });
    expect(bank.sentiment).toBeGreaterThan(-40);
    expect(bank.impact).not.toBe("CRITICAL");
    expect(roundup.impact).not.toBe("CRITICAL");
    expect(breach.category).toBe("exploit");
    expect(breach.impact).not.toBe("CRITICAL");
    const brief = neutralBrief();
    expect(brief.criticalNegative).toBe(false);
    expect(brief.regime).not.toBe("BLACK_SWAN");
    const stale = buildNewsBrief(
      [analyzeHeadline({ title: "Critical Solana outage halts trading after exchange hack", source: "Test", ts: 1, sample: false })],
      "live",
      48 * 60 * 60 * 1000 + 10,
    );
    expect(stale.criticalNegative).toBe(false);
  });
});
