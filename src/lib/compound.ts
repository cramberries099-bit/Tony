export const DEFAULT_MILESTONES = [25, 100, 500, 1_000, 10_000];

export interface CompoundState {
  milestones: number[];
  startEquity: number;
  floorUsd: number;
  nextUsd: number | null;
  cleared: number;
  progressPct: number;
  sizeFactor: number;
  winsNeededSim: number | null;
  note: string;
}

export function ladderTargets(startEquity: number, milestones: number[] = DEFAULT_MILESTONES): number[] {
  return [...milestones].filter((value) => value > startEquity + 1e-9).sort((a, b) => a - b);
}

export function evaluateLadder(input: {
  equityUsd: number;
  startEquity: number;
  milestones?: number[];
  baseFactor?: number;
  stepFactor?: number;
  assumedWinPct?: number;
  positionUsd?: number;
}): CompoundState {
  const milestones = input.milestones ?? DEFAULT_MILESTONES;
  const targets = ladderTargets(input.startEquity, milestones);
  let cleared = 0;
  for (const target of targets) {
    if (input.equityUsd + 1e-9 >= target) cleared += 1;
    else break;
  }
  const floorUsd = cleared === 0 ? input.startEquity : targets[cleared - 1];
  const nextUsd = targets[cleared] ?? null;
  const span = nextUsd == null ? 1 : Math.max(nextUsd - floorUsd, 1e-9);
  const progressPct = nextUsd == null ? 100 : Math.max(0, Math.min(100, ((input.equityUsd - floorUsd) / span) * 100));
  const base = input.baseFactor ?? 0.7;
  const step = input.stepFactor ?? 0.1;
  const sizeFactor = targets.length === 0 ? 1 : Math.min(1, base + cleared * step);
  const assumedWinPct = input.assumedWinPct ?? 12;
  const positionUsd = input.positionUsd ?? Math.max(1, input.equityUsd * 0.01);
  const gainPerWin = positionUsd * (assumedWinPct / 100);
  const remaining = nextUsd == null ? 0 : Math.max(0, nextUsd - input.equityUsd);
  const winsNeededSim = nextUsd == null || gainPerWin <= 0 ? null : Math.ceil(remaining / gainPerWin);

  return {
    milestones,
    startEquity: input.startEquity,
    floorUsd,
    nextUsd,
    cleared,
    progressPct,
    sizeFactor,
    winsNeededSim,
    note: "Strategy target / simulation only. Not a forecast or guarantee.",
  };
}

export function applyCompoundSize(riskCappedUsd: number, sizeFactor: number): number {
  return Math.max(0, riskCappedUsd) * Math.min(1, Math.max(0, sizeFactor));
}
