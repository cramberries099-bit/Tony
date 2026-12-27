export interface CashFlowState {
  workingUsd: number;
  vaultUsd: number;
  gasReserveUsd: number;
  inflowsUsd: number;
  realizedProfitUsd: number;
  skimmedUsd: number;
  reserveRatio: number;
  velocityUsd: number;
  rotations: CashRotation[];
}

export interface CashRotation {
  id: string;
  ts: number;
  kind: "inflow" | "skim" | "gas" | "working";
  amountUsd: number;
  note: string;
}

export function emptyCashFlow(workingUsd: number, gasReserveUsd: number): CashFlowState {
  return {
    workingUsd,
    vaultUsd: 0,
    gasReserveUsd,
    inflowsUsd: 0,
    realizedProfitUsd: 0,
    skimmedUsd: 0,
    reserveRatio: workingUsd > 0 ? gasReserveUsd / workingUsd : 0,
    velocityUsd: 0,
    rotations: [],
  };
}

export function skimWinningProfit(pnlUsd: number, skimPct: number): { skimUsd: number; keptUsd: number } {
  if (!(pnlUsd > 0) || !(skimPct > 0)) return { skimUsd: 0, keptUsd: Math.max(0, pnlUsd) };
  const pct = Math.min(90, Math.max(0, skimPct));
  const skimUsd = pnlUsd * (pct / 100);
  return { skimUsd, keptUsd: pnlUsd - skimUsd };
}

export function applySkim(input: {
  cashUsd: number;
  vaultUsd: number;
  pnlUsd: number;
  skimPct: number;
}): { cashUsd: number; vaultUsd: number; skimUsd: number } {
  const { skimUsd } = skimWinningProfit(input.pnlUsd, input.skimPct);
  const moved = Math.min(Math.max(0, input.cashUsd), skimUsd);
  return {
    cashUsd: input.cashUsd - moved,
    vaultUsd: input.vaultUsd + moved,
    skimUsd: moved,
  };
}

export function reserveRatio(vaultUsd: number, equityUsd: number): number {
  if (!(equityUsd > 0)) return 0;
  return vaultUsd / equityUsd;
}
