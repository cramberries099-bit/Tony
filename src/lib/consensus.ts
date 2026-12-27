import type { AgentDecision, RiskLimits, TokenMarket, Vote } from "./types";
import { evaluateEntryRisk, type RiskContext, type RiskDecision } from "./risk";
import { effectiveLimits, isMicroCapital } from "./micro";
import { neutralBrief, positiveCatalystBoost, type NewsBrief } from "./news";

export interface ConsensusResult {
  votes: AgentDecision[];
  chief: Vote;
  risk: RiskDecision;
  execute: boolean;
  reason: string;
  news: NewsBrief;
}

export function runConsensus(input: {
  token: TokenMarket;
  risk: Omit<RiskContext, "token" | "limits" | "tradeUsd" | "slippagePct" | "simulationOk"> & {
    tradeUsd: number;
    slippagePct: number;
    simulationOk: boolean;
  };
  limits: RiskLimits;
  news?: NewsBrief;
  now?: number;
}): ConsensusResult {
  const now = input.now ?? Date.now();
  const news = input.news ?? neutralBrief(now);
  const limits = effectiveLimits(input.limits, input.risk.equityUsd);
  const micro = isMicroCapital(input.risk.equityUsd, input.limits.microThresholdUsd);
  const boost = positiveCatalystBoost(news, input.token.symbol);
  const token = {
    ...input.token,
    shillScore: Math.min(99, input.token.shillScore + boost),
    signalScore: Math.min(99, input.token.signalScore + (boost > 0 ? 4 : 0)),
  };

  const newsVote: AgentDecision = {
    agent: "NEWS",
    vote: news.criticalNegative ? "BLOCK" : "PASS",
    summary: `NEWS ${news.regime}`,
    detail: `broadcast to ${news.recipients.join(", ")}`,
    ts: now,
  };

  const scout: AgentDecision = {
    agent: "SCOUT",
    vote: token.volumeUsd > 0 || token.source !== "sim" ? "PASS" : "HOLD",
    summary: `${token.symbol} ${token.source}`,
    detail: `liquidity ${token.liquidityUsd.toFixed(0)} bonding ${token.bondingProgress.toFixed(0)}%${boost > 0 ? ` · catalyst +${boost}` : ""}`,
    ts: now,
  };

  const rugBlocked =
    token.top10Pct >= limits.maxTop10Pct ||
    token.devPct >= limits.maxDevPct ||
    token.mintAuthority ||
    token.freezeAuthority ||
    token.rugScore < limits.minRugScore ||
    token.redFlags.length > 0;
  const rug: AgentDecision = {
    agent: "RUG",
    vote: rugBlocked ? "BLOCK" : "PASS",
    summary: rugBlocked ? "RUG block" : `RUG ${token.rugScore}/100`,
    detail: `top10 ${token.top10Pct.toFixed(1)}% dev ${token.devPct.toFixed(1)}% mint ${token.mintAuthority ? "live" : "revoked"}`,
    ts: now,
  };

  const whale: AgentDecision = {
    agent: "WHALE",
    vote: token.whaleScore >= (micro ? 70 : 55) ? "BUY" : "HOLD",
    summary: `cluster ${token.whaleScore}`,
    detail: "smart-money cluster scan",
    ts: now,
  };

  const shill: AgentDecision = {
    agent: "SHILL",
    vote: token.shillScore >= 50 ? "BUY" : "HOLD",
    summary: `hype ${token.shillScore}`,
    detail: "narrative velocity",
    ts: now,
  };

  const signal: AgentDecision = {
    agent: "SIGNAL",
    vote: token.signalScore >= (micro ? 70 : 55) && token.buySellImbalance > 0 ? "BUY" : "HOLD",
    summary: `flow ${token.signalScore}`,
    detail: `imbalance ${token.buySellImbalance.toFixed(2)}`,
    ts: now,
  };

  const bullish = [whale, shill, signal].filter((vote) => vote.vote === "BUY").length;
  const evidencePass = scout.vote === "PASS" && rug.vote === "PASS" && bullish >= (micro ? 2 : 2);
  const microAligned = !micro || (whale.vote === "BUY" && signal.vote === "BUY" && token.rugScore >= limits.minRugScore);
  const chiefBuy = evidencePass && microAligned;

  const chief: AgentDecision = {
    agent: "CHIEF",
    vote: chiefBuy ? "BUY" : "HOLD",
    summary: chiefBuy ? "consensus BUY" : "no consensus",
    detail: `${micro ? "micro high-conviction bar" : "desk consensus"} · news ${news.regime}`,
    ts: now,
  };

  const tokenFlags = news.tokenFlags[token.symbol.toUpperCase()] ?? [];
  const tokenCritical = tokenFlags.some((flag) => flag.startsWith("CRITICAL:"));
  const risk = evaluateEntryRisk({
    ...input.risk,
    token,
    limits: input.limits,
    newsCritical: news.criticalNegative || tokenCritical,
  });

  const riskVote: AgentDecision = {
    agent: "RISK",
    vote: risk.allowed ? "PASS" : "VETO",
    summary: risk.allowed ? "RISK PASS" : `RISK VETO ${risk.vetoes[0] ?? ""}`,
    detail: risk.vetoes.join(", ") || "limits clear",
    ts: now,
  };

  const sniper: AgentDecision = {
    agent: "SNIPER",
    vote: chiefBuy && risk.allowed ? "BUY" : "HOLD",
    summary: chiefBuy && risk.allowed ? "route ready" : "stand down",
    detail: "slippage guard + simulation",
    ts: now,
  };

  const cashflowVote: AgentDecision = {
    agent: "CASHFLOW",
    vote: input.risk.cashUsd >= input.risk.tradeUsd ? "PASS" : "BLOCK",
    summary: input.risk.cashUsd >= input.risk.tradeUsd ? "working capital covers size" : "working capital short",
    detail: `cash ${input.risk.cashUsd.toFixed(2)} · size ${input.risk.tradeUsd.toFixed(2)}`,
    ts: now,
  };

  const compoundVote: AgentDecision = {
    agent: "COMPOUND",
    vote: input.risk.tradeUsd > 0 ? "PASS" : "HOLD",
    summary: input.risk.tradeUsd > 0 ? "ladder size ready" : "size held",
    detail: "size stays inside RISK and the compounding ladder",
    ts: now,
  };

  const votes = [newsVote, scout, rug, whale, shill, signal, cashflowVote, compoundVote, riskVote, chief, sniper];
  const execute = chiefBuy && risk.allowed && cashflowVote.vote === "PASS" && compoundVote.vote === "PASS" && !news.criticalNegative;
  return {
    votes,
    chief: chief.vote,
    risk,
    execute,
    news,
    reason: execute ? "approved_by_risk" : risk.allowed ? "no_consensus" : `veto:${risk.vetoes.join(",")}`,
  };
}
