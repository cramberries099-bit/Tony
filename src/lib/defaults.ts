import type { RiskLimits } from "./types";

export const DEMO_STARTING_EQUITY = 1_000_000;
export const CAPITAL_PRESETS = [1_000_000, 100_000, 10_000, 1_000, 110, 25, 10, 5] as const;
export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";
export const AGENT_IDS = [
  "CHIEF",
  "SCOUT",
  "RUG",
  "WHALE",
  "SNIPER",
  "RISK",
  "EXIT",
  "SHILL",
  "SIGNAL",
  "JOURNAL",
  "CASHFLOW",
  "COMPOUND",
  "NEWS",
] as const;

export const DEFAULT_LIMITS: RiskLimits = {
  maxPositionPct: 1,
  maxOpenExposurePct: 10,
  maxConcurrentPositions: 5,
  hardStopPct: -12,
  trailActivatePct: 20,
  trailDistancePct: 8,
  takeProfits: [
    { pct: 35, sellPct: 30 },
    { pct: 80, sellPct: 35 },
    { pct: 150, sellPct: 35 },
  ],
  maxDailyDrawdownPct: -3,
  maxWeeklyDrawdownPct: -8,
  consecutiveLossLimit: 3,
  cooldownMinutes: 15,
  tokenCooldownMinutes: 30,
  minLiquidityUsd: 50_000,
  maxSlippagePct: 1.5,
  maxTop10Pct: 20,
  maxDevPct: 5,
  minRugScore: 80,
  requireMintRevoked: true,
  requireFreezeRevoked: true,
  requirePreTradeSim: true,
  microThresholdUsd: 100,
  microPositionPct: 30,
  microHardStopPct: -8,
  microDailyDrawdownPct: -5,
  microConsecutiveLossLimit: 2,
  microMinRugScore: 88,
  feeToSizeMaxPct: 2,
  gasReserveSol: 0.003,
  breakEvenTriggerPct: 15,
  breakEvenLockPct: 1.5,
  microPartialLockPct: 35,
  microTrailDistancePct: 5,
  priorityFeeSol: 0.0002,
  microPriorityFeeSol: 0.00005,
  profitSkimPct: 30,
  compoundBaseFactor: 0.7,
  compoundStepFactor: 0.1,
  compoundMilestones: [25, 100, 500, 1_000, 10_000],
};

export function cloneLimits(limits: RiskLimits = DEFAULT_LIMITS): RiskLimits {
  return {
    ...limits,
    takeProfits: limits.takeProfits.map((stage) => ({ ...stage })),
    compoundMilestones: [...(limits.compoundMilestones ?? [25, 100, 500, 1_000, 10_000])],
  };
}
