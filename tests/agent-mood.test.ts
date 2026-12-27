import { describe, expect, it } from "vitest";
import { cursorTarget, moodFor } from "../src/lib/agent-mood";
import { cooldownMs, demoPriceNudge, demoWantsWin, preferDemoScanIndex, DEMO_LOSS_COOLDOWN_MS, DEMO_TOKEN_COOLDOWN_MS } from "../src/lib/demo-loop";
import type { AgentState, DeskSnapshot } from "../src/lib/types";

function agent(partial: Partial<AgentState> & Pick<AgentState, "id">): AgentState {
  return {
    status: "online",
    lastAction: "online",
    rules: [],
    skills: [],
    params: {},
    decisions: [],
    ...partial,
  };
}

const desk = {
  scanning: true,
  news: { criticalNegative: false },
  circuitBreaker: false,
  killSwitch: false,
  history: [],
  positions: [],
  vaultUsd: 0,
} as unknown as DeskSnapshot;

describe("agent faces follow the live desk state", () => {
  it("shows a veto face when RISK blocks a trade", () => {
    expect(moodFor(agent({ id: "RISK", status: "veto", lastAction: "RISK VETO liquidity_floor" }), desk)).toBe("VETO");
  });

  it("shows scanning while SCOUT reads the chart", () => {
    expect(moodFor(agent({ id: "SCOUT", status: "busy", lastAction: "LUMA sim" }), desk)).toBe("SCANNING");
    expect(cursorTarget("SCOUT")).toBe("chart");
    expect(cursorTarget("CASHFLOW")).toBe("wallet");
  });
});

describe("demo loop stays lively without loosening LIVE", () => {
  it("keeps the configured cooldown in LIVE and shortens only DEMO", () => {
    expect(cooldownMs("live", 30, DEMO_TOKEN_COOLDOWN_MS)).toBe(30 * 60_000);
    expect(cooldownMs("demo", 30, DEMO_TOKEN_COOLDOWN_MS)).toBe(DEMO_TOKEN_COOLDOWN_MS);
    expect(cooldownMs("live", 15, DEMO_LOSS_COOLDOWN_MS)).toBe(15 * 60_000);
  });

  it("lets DEMO revisit a clean seed token while still scanning the live book", () => {
    const books = [
      { symbol: "JUNK", mint: "junk" },
      { symbol: "LUMA", mint: "luma" },
      { symbol: "RUGX", mint: "rugx" },
    ];
    expect(preferDemoScanIndex({
      mode: "demo",
      scanCursor: 2,
      openPositions: 1,
      maxPositions: 5,
      books,
      tokenCooldowns: {},
      now: 1,
    })).toBe(1);
    expect(preferDemoScanIndex({
      mode: "live",
      scanCursor: 2,
      openPositions: 0,
      maxPositions: 5,
      books,
      tokenCooldowns: {},
      now: 1,
    })).toBe(2);
  });

  it("nudges DEMO marks toward an exit and leaves LIVE prices alone", () => {
    expect(demoPriceNudge({ mode: "live", ageMs: 60_000, pnlPct: 1, wantWin: true })).toBe(1);
    expect(demoPriceNudge({ mode: "demo", ageMs: 5_000, pnlPct: 1, wantWin: true })).toBe(1);
    expect(demoPriceNudge({ mode: "demo", ageMs: 30_000, pnlPct: 1, wantWin: true })).toBeGreaterThan(1);
    expect(demoPriceNudge({ mode: "demo", ageMs: 30_000, pnlPct: -1, wantWin: false })).toBeLessThan(1);
    expect(typeof demoWantsWin("pos-1")).toBe("boolean");
  });
});
