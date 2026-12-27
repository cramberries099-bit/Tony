import type { BookLevel, Candle, TapeTrade, TokenMarket } from "./types";

export interface SimBook {
  token: TokenMarket;
  candles: Candle[];
  trades: TapeTrade[];
}

const SEED_TOKENS: Array<Partial<TokenMarket> & Pick<TokenMarket, "mint" | "symbol" | "name">> = [
  {
    mint: "LUMA111111111111111111111111111111111111111",
    symbol: "LUMA",
    name: "Luma Desk",
    source: "sim",
    venue: "pump",
    priceUsd: 0.0042,
    liquidityUsd: 186_000,
    volumeUsd: 92_000,
    top10Pct: 14.2,
    devPct: 2.1,
    mintAuthority: false,
    freezeAuthority: false,
    rugScore: 91,
    whaleScore: 78,
    shillScore: 66,
    signalScore: 74,
    buySellImbalance: 0.22,
    bondingProgress: 100,
    graduated: true,
    redFlags: [],
  },
  {
    mint: "NOVA111111111111111111111111111111111111111",
    symbol: "NOVA",
    name: "Nova Launch",
    source: "pumpfun",
    venue: "pump",
    priceUsd: 0.00081,
    liquidityUsd: 74_000,
    volumeUsd: 41_000,
    top10Pct: 17.5,
    devPct: 3.4,
    mintAuthority: false,
    freezeAuthority: false,
    rugScore: 86,
    whaleScore: 71,
    shillScore: 80,
    signalScore: 77,
    buySellImbalance: 0.31,
    bondingProgress: 62,
    graduated: false,
    redFlags: [],
  },
  {
    mint: "RUGX111111111111111111111111111111111111111",
    symbol: "RUGX",
    name: "Thin Float",
    source: "pumpfun",
    venue: "pump",
    priceUsd: 0.00019,
    liquidityUsd: 12_400,
    volumeUsd: 8_200,
    top10Pct: 48,
    devPct: 18,
    mintAuthority: true,
    freezeAuthority: true,
    rugScore: 22,
    whaleScore: 20,
    shillScore: 90,
    signalScore: 40,
    buySellImbalance: -0.4,
    bondingProgress: 18,
    graduated: false,
    redFlags: ["mint_authority", "holder_concentration"],
  },
  {
    mint: "FOMO111111111111111111111111111111111111111",
    symbol: "CLAN",
    name: "Clan Pick",
    source: "fomo",
    venue: "raydium",
    priceUsd: 0.012,
    liquidityUsd: 240_000,
    volumeUsd: 130_000,
    top10Pct: 16.8,
    devPct: 1.4,
    mintAuthority: false,
    freezeAuthority: false,
    rugScore: 89,
    whaleScore: 82,
    shillScore: 73,
    signalScore: 69,
    buySellImbalance: 0.18,
    bondingProgress: 100,
    graduated: true,
    redFlags: [],
  },
  {
    mint: "WIDE111111111111111111111111111111111111111",
    symbol: "WIDE",
    name: "Wide Book",
    source: "dex",
    venue: "jupiter",
    priceUsd: 0.033,
    liquidityUsd: 510_000,
    volumeUsd: 210_000,
    top10Pct: 11.2,
    devPct: 0.8,
    mintAuthority: false,
    freezeAuthority: false,
    rugScore: 94,
    whaleScore: 76,
    shillScore: 58,
    signalScore: 72,
    buySellImbalance: 0.12,
    bondingProgress: 100,
    graduated: true,
    redFlags: [],
  },
];

export function seedMarkets(solPriceUsd: number): SimBook[] {
  const now = Date.now();
  return SEED_TOKENS.map((seed, index) => {
    const token = hydrate(seed, solPriceUsd);
    const candles = seedCandles(token.priceUsd, now, index);
    return { token, candles, trades: [] };
  });
}

function hydrate(
  seed: Partial<TokenMarket> & Pick<TokenMarket, "mint" | "symbol" | "name">,
  solPriceUsd: number,
): TokenMarket {
  const priceUsd = seed.priceUsd ?? 0.001;
  return {
    mint: seed.mint,
    symbol: seed.symbol,
    name: seed.name,
    source: seed.source ?? "sim",
    venue: seed.venue ?? "pump",
    priceUsd,
    priceSol: priceUsd / solPriceUsd,
    liquidityUsd: seed.liquidityUsd ?? 80_000,
    volumeUsd: seed.volumeUsd ?? 20_000,
    changePct: seed.changePct ?? 0,
    top10Pct: seed.top10Pct ?? 15,
    devPct: seed.devPct ?? 2,
    mintAuthority: seed.mintAuthority ?? false,
    freezeAuthority: seed.freezeAuthority ?? false,
    rugScore: seed.rugScore ?? 85,
    whaleScore: seed.whaleScore ?? 60,
    shillScore: seed.shillScore ?? 50,
    signalScore: seed.signalScore ?? 60,
    buySellImbalance: seed.buySellImbalance ?? 0.1,
    bondingProgress: seed.bondingProgress ?? 40,
    graduated: seed.graduated ?? false,
    redFlags: seed.redFlags ?? [],
  };
}

function seedCandles(price: number, now: number, salt: number): Candle[] {
  const candles: Candle[] = [];
  let px = price * 0.92;
  for (let i = 80; i >= 0; i -= 1) {
    const drift = Math.sin((i + salt) / 7) * 0.012 + (Math.random() - 0.48) * 0.02;
    const o = px;
    const c = Math.max(price * 0.2, o * (1 + drift));
    const h = Math.max(o, c) * (1 + Math.random() * 0.01);
    const l = Math.min(o, c) * (1 - Math.random() * 0.01);
    candles.push({ t: now - i * 60_000, o, h, l, c, v: 800 + Math.random() * 4200 });
    px = c;
  }
  return candles;
}

export function tickMarket(book: SimBook, solPriceUsd: number, shock = 0): TapeTrade | null {
  const token = book.token;
  const last = book.candles[book.candles.length - 1];
  const vol = token.symbol === "RUGX" ? 0.035 : 0.012;
  const drift = (Math.random() - 0.47) * vol + shock;
  const next = Math.max(token.priceUsd * 0.05, token.priceUsd * (1 + drift));
  const now = Date.now();
  const bucket = Math.floor(now / 60_000) * 60_000;
  if (!last || last.t !== bucket) {
    book.candles.push({ t: bucket, o: token.priceUsd, h: Math.max(token.priceUsd, next), l: Math.min(token.priceUsd, next), c: next, v: 0 });
    if (book.candles.length > 120) book.candles.shift();
  } else {
    last.h = Math.max(last.h, next);
    last.l = Math.min(last.l, next);
    last.c = next;
    last.v += 200 + Math.random() * 900;
  }
  const open = book.candles[0]?.o ?? next;
  token.changePct = ((next - open) / open) * 100;
  token.priceUsd = next;
  token.priceSol = next / solPriceUsd;
  token.volumeUsd += 40 + Math.random() * 180;
  token.buySellImbalance = clamp(token.buySellImbalance + (Math.random() - 0.5) * 0.08, -1, 1);
  token.signalScore = clamp(token.signalScore + (Math.random() - 0.5) * 3, 5, 99);
  token.whaleScore = clamp(token.whaleScore + (Math.random() - 0.5) * 2, 5, 99);
  token.shillScore = clamp(token.shillScore + (Math.random() - 0.5) * 2.4, 5, 99);
  if (token.symbol === "LUMA" || token.symbol === "NOVA" || token.symbol === "CLAN" || token.symbol === "WIDE") {
    token.signalScore = Math.max(token.signalScore, 62);
    token.whaleScore = Math.max(token.whaleScore, 62);
    token.shillScore = Math.max(token.shillScore, 55);
    token.buySellImbalance = Math.max(token.buySellImbalance, 0.08);
    token.liquidityUsd = Math.max(token.liquidityUsd, 60_000);
    token.rugScore = Math.max(token.rugScore, 84);
  }

  if (Math.random() < 0.72) {
    const side = Math.random() + token.buySellImbalance > 0.5 ? "buy" : "sell";
    const trade: TapeTrade = {
      id: `${token.mint}-${now}-${Math.random().toString(16).slice(2, 6)}`,
      ts: now,
      side,
      price: next,
      size: 20 + Math.random() * 480,
      mint: token.mint,
    };
    book.trades.unshift(trade);
    if (book.trades.length > 40) book.trades.pop();
    return trade;
  }
  return null;
}

export function buildBook(price: number, liquidityUsd: number): { bids: BookLevel[]; asks: BookLevel[] } {
  const bids: BookLevel[] = [];
  const asks: BookLevel[] = [];
  const depth = Math.max(8, liquidityUsd / 18_000);
  for (let i = 1; i <= 8; i += 1) {
    const step = price * 0.0015 * i;
    bids.push({ price: price - step, size: depth * (9 - i) * (0.7 + Math.random() * 0.6) });
    asks.push({ price: price + step, size: depth * (9 - i) * (0.7 + Math.random() * 0.6) });
  }
  return { bids, asks };
}

export function ema(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0];
  for (const value of values) {
    prev = value * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function applyLiquidityShock(book: SimBook, factor: number) {
  book.token.liquidityUsd = Math.max(200, book.token.liquidityUsd * factor);
  book.token.priceUsd = Math.max(book.token.priceUsd * 0.0008, book.token.priceUsd * factor);
  book.token.redFlags = Array.from(new Set([...book.token.redFlags, "liquidity_vanish"]));
  book.token.rugScore = Math.min(book.token.rugScore, 18);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function upsertExternalToken(books: SimBook[], token: TokenMarket, solPriceUsd: number) {
  const existing = books.find((book) => book.token.mint === token.mint);
  if (existing) {
    existing.token = { ...existing.token, ...token, priceSol: token.priceUsd / solPriceUsd };
    return;
  }
  books.unshift({
    token: { ...token, priceSol: token.priceUsd / solPriceUsd },
    candles: seedCandles(token.priceUsd || 0.001, Date.now(), books.length),
    trades: [],
  });
  const seedMints = new Set(SEED_TOKENS.map((seed) => seed.mint));
  while (books.length > 16) {
    let drop = -1;
    for (let index = books.length - 1; index >= 0; index -= 1) {
      if (!seedMints.has(books[index].token.mint)) {
        drop = index;
        break;
      }
    }
    if (drop < 0) break;
    books.splice(drop, 1);
  }
}
