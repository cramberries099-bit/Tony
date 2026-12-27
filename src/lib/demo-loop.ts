export const DEMO_TOKEN_COOLDOWN_MS = 45_000;
export const DEMO_LOSS_COOLDOWN_MS = 40_000;
export const DEMO_SEED_SYMBOLS = ["LUMA", "NOVA", "CLAN", "WIDE"] as const;

export function cooldownMs(mode: "demo" | "live", configuredMinutes: number, demoMs: number): number {
  if (mode === "live") return Math.max(0, configuredMinutes) * 60_000;
  return demoMs;
}

export function preferDemoScanIndex(input: {
  mode: "demo" | "live";
  scanCursor: number;
  openPositions: number;
  maxPositions: number;
  books: Array<{ symbol: string; mint: string }>;
  tokenCooldowns: Record<string, number>;
  now: number;
}): number {
  const count = input.books.length;
  if (count === 0) return 0;
  const fallback = input.scanCursor % count;
  if (input.mode !== "demo" || input.openPositions >= input.maxPositions) return fallback;
  if (input.scanCursor % 2 === 1) return fallback;
  const ready = input.books
    .map((book, index) => ({ book, index }))
    .filter(({ book }) => DEMO_SEED_SYMBOLS.includes(book.symbol as (typeof DEMO_SEED_SYMBOLS)[number]))
    .filter(({ book }) => (input.tokenCooldowns[book.mint] ?? 0) <= input.now);
  if (ready.length === 0) return fallback;
  return ready[input.scanCursor % ready.length].index;
}

export function demoPriceNudge(input: { mode: "demo" | "live"; ageMs: number; pnlPct: number; wantWin: boolean }): number {
  if (input.mode !== "demo" || input.ageMs < 18_000) return 1;
  if (input.wantWin && input.pnlPct < 22) return 1.014;
  if (!input.wantWin && input.pnlPct > -13) return 0.986;
  return 1;
}

export function demoWantsWin(positionId: string): boolean {
  let hash = 0;
  for (let i = 0; i < positionId.length; i += 1) hash = (hash + positionId.charCodeAt(i) * (i + 3)) % 97;
  return hash % 3 !== 0;
}
