import type { AgentId, AgentState, RiskLimits } from "./types";
import { AGENT_IDS } from "./defaults";

const META: Record<
  AgentId,
  { rules: string[]; skills: string[]; params: (limits: RiskLimits) => Record<string, string | number | boolean> }
> = {
  CHIEF: {
    rules: [
      "Owns the trade lifecycle: idea, evidence, risk, approval, execution, reconciliation, review.",
      "Never treats agent agreement as evidence.",
      "Demo may auto sign-off. Live stays approval-by-default.",
    ],
    skills: ["desk-operating-model", "desk-trade-lifecycle", "desk-monitoring", "hypergrok-bootstrap"],
    params: () => ({ approvalByDefault: true, lifecycleStages: 7 }),
  },
  SCOUT: {
    rules: [
      "Discovers pump.fun launches, bonding-curve movers, and graduating tokens.",
      "Reads Fomo trending, clans, and leaderboards when the read-only key is present.",
      "Falls back to the live simulator so the desk never goes blank.",
    ],
    skills: ["hyperliquid-market-data", "hyperliquid-websocket", "desk-monitoring"],
    params: () => ({ venues: "pump.fun, PumpSwap, Fomo, DexScreener" }),
  },
  RUG: {
    rules: [
      "Top-10 holders must stay under the configured cap.",
      "Mint and freeze authority must be revoked.",
      "Dev wallet and rug score gate every candidate.",
    ],
    skills: ["desk-risk-limits", "desk-monitoring"],
    params: (limits) => ({
      maxTop10Pct: limits.maxTop10Pct,
      maxDevPct: limits.maxDevPct,
      minRugScore: limits.minRugScore,
    }),
  },
  WHALE: {
    rules: ["Tracks smart-money clusters and high-PnL wallets.", "Micro-capital entries need whale confirmation."],
    skills: ["hyperliquid-account", "desk-monitoring"],
    params: () => ({ minClusterScore: 55, microMinClusterScore: 70 }),
  },
  SNIPER: {
    rules: [
      "Only SNIPER builds a swap, and only after RISK PASS.",
      "Live transactions are unsigned until the browser wallet signs.",
      "Pre-trade simulation and slippage caps are mandatory.",
    ],
    skills: ["desk-execution-protocol", "hyperliquid-orders", "hyperliquid-setup"],
    params: (limits) => ({ maxSlippagePct: limits.maxSlippagePct, priorityFeeSol: limits.priorityFeeSol }),
  },
  RISK: {
    rules: [
      "Absolute veto over any new entry.",
      "Circuit breaker trips on daily or weekly drawdown and needs a manual reset.",
      "Micro-Capital Guard locks gas, caps fee-to-size, and tightens stops.",
    ],
    skills: ["desk-risk-limits", "desk-incident-response", "desk-trade-lifecycle"],
    params: (limits) => ({
      maxPositionPct: limits.maxPositionPct,
      hardStopPct: limits.hardStopPct,
      minLiquidityUsd: limits.minLiquidityUsd,
      maxDailyDrawdownPct: limits.maxDailyDrawdownPct,
    }),
  },
  EXIT: {
    rules: [
      "Hard stop, trailing stop, and staged take-profits.",
      "Micro mode ratchets the stop to break-even after +15%.",
      "A liquidity vanish can gap through the stop; RISK then halts new entries.",
    ],
    skills: ["hyperliquid-positions", "hyperliquid-advanced", "desk-monitoring"],
    params: (limits) => ({
      hardStopPct: limits.hardStopPct,
      trailActivatePct: limits.trailActivatePct,
      trailDistancePct: limits.trailDistancePct,
    }),
  },
  SHILL: {
    rules: ["Scores social hype and narrative velocity.", "Hype alone never overrides RUG or RISK."],
    skills: ["desk-monitoring"],
    params: () => ({ source: "X / social callouts + Fomo theses" }),
  },
  SIGNAL: {
    rules: ["Watches volume spikes, tape imbalance, and bonding-curve velocity."],
    skills: ["hyperliquid-market-data", "hyperliquid-websocket"],
    params: () => ({ imbalanceGate: 0 }),
  },
  JOURNAL: {
    rules: [
      "Persists every decision, fill, veto, and incident.",
      "Grades process separately from outcome.",
      "Exports CSV and JSON.",
    ],
    skills: ["desk-post-trade-review", "desk-incident-response"],
    params: () => ({ export: "csv,json" }),
  },
  CASHFLOW: {
    rules: [
      "Splits capital into Working Capital, Protected Profit Vault, and Gas Reserve.",
      "Skims a configured share of realized winning profit into the vault.",
      "Never releases vault funds into a new entry, and never overrides RISK or RUG.",
    ],
    skills: ["desk-monitoring", "desk-post-trade-review"],
    params: (limits) => ({ profitSkimPct: limits.profitSkimPct, gasReserveSol: limits.gasReserveSol }),
  },
  NEWS: {
    rules: [
      "Runs first on every evaluation cycle and broadcasts a NewsBrief before any vote.",
      "Scores sentiment, impact, category, and affected tokens.",
      "A CRITICAL negative alert tells RISK to veto new entries and tells EXIT to tighten trails.",
    ],
    skills: ["desk-monitoring", "desk-incident-response"],
    params: () => ({ regimeBus: "RISK_ON / NEUTRAL / CAUTION / BLACK_SWAN", feeds: "RSS + optional CryptoPanic" }),
  },
  COMPOUND: {
    rules: [
      "Steps position size up only after a verified equity milestone is cleared.",
      "Steps size back down if equity falls below the milestone floor.",
      "Proposes size only. RISK veto, liquidity floors, and RUG checks still decide.",
    ],
    skills: ["desk-strategy-lab", "desk-risk-limits"],
    params: (limits) => ({
      baseFactor: limits.compoundBaseFactor,
      stepFactor: limits.compoundStepFactor,
      milestones: limits.compoundMilestones.join(" → "),
    }),
  },
};

export function initialAgents(limits: RiskLimits): AgentState[] {
  return AGENT_IDS.map((id) => ({
    id,
    status: "online",
    lastAction: "online",
    rules: META[id].rules,
    skills: META[id].skills,
    params: META[id].params(limits),
    decisions: [],
  }));
}

export function refreshAgentParams(agents: AgentState[], limits: RiskLimits) {
  for (const agent of agents) {
    agent.params = META[agent.id].params(limits);
    agent.rules = META[agent.id].rules;
    agent.skills = META[agent.id].skills;
  }
}
