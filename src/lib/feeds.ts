import type { FeedStatus, TokenMarket } from "./types";
import { fetchJson } from "./safe-url";

export interface FeedPull {
  tokens: TokenMarket[];
  status: FeedStatus;
}

export async function pullPublicFeeds(fomoKey = process.env.PUMPFOMO_API_KEY?.trim()): Promise<FeedPull> {
  const status: FeedStatus = {
    dexscreener: "idle",
    pumpportal: "idle",
    fomo: fomoKey ? "idle" : "sample",
    simulator: true,
    note: "",
  };
  const tokens: TokenMarket[] = [];

  try {
    const boosts = (await fetchJson("https://api.dexscreener.com/token-boosts/top/v1")) as Array<{
      chainId?: string;
      tokenAddress?: string;
    }>;
    const mints = boosts
      .filter((row) => row.chainId === "solana" && row.tokenAddress)
      .slice(0, 6)
      .map((row) => row.tokenAddress as string);
    for (const mint of mints) {
      const payload = (await fetchJson(`https://api.dexscreener.com/latest/dex/tokens/${mint}`)) as {
        pairs?: DexPair[];
      };
      const pair = (payload.pairs ?? []).find((item) => item.chainId === "solana");
      if (pair) tokens.push(fromDexPair(pair));
    }
    status.dexscreener = tokens.length > 0 ? "live" : "fallback";
  } catch {
    status.dexscreener = "fallback";
  }

  if (fomoKey) {
    try {
      const payload = (await fetchJson("https://api.pumpfomo.com/v1/fomo/tokens/trending", {
        headers: { Authorization: `Bearer ${fomoKey}` },
      })) as { data?: unknown };
      const rows = extractFomoRows(payload.data);
      tokens.push(...rows);
      status.fomo = rows.length > 0 ? "live" : "sample";
    } catch {
      status.fomo = "sample";
    }
  } else {
    status.fomo = "sample";
    status.note = "Fomo live boards need PUMPFOMO_API_KEY. Showing labeled sample clan picks until then.";
  }

  status.simulator = status.dexscreener !== "live";
  return { tokens, status };
}

interface DexPair {
  chainId?: string;
  dexId?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  priceChange?: { h24?: number };
}

function fromDexPair(pair: DexPair): TokenMarket {
  const priceUsd = Number(pair.priceUsd ?? 0) || 0.0001;
  const liquidityUsd = Number(pair.liquidity?.usd ?? 0);
  const graduated = pair.dexId !== "pumpfun";
  return {
    mint: pair.baseToken?.address ?? "",
    symbol: (pair.baseToken?.symbol ?? "UNK").slice(0, 12),
    name: pair.baseToken?.name ?? "Solana token",
    source: pair.dexId === "pumpfun" ? "pumpfun" : "dex",
    venue: pair.dexId === "pumpswap" ? "pump-amm" : graduated ? "jupiter" : "pump",
    priceUsd,
    priceSol: 0,
    liquidityUsd,
    volumeUsd: Number(pair.volume?.h24 ?? 0),
    changePct: Number(pair.priceChange?.h24 ?? 0),
    top10Pct: 18,
    devPct: 3,
    mintAuthority: true,
    freezeAuthority: true,
    rugScore: 55,
    whaleScore: 62,
    shillScore: 55,
    signalScore: 60,
    buySellImbalance: 0.05,
    bondingProgress: graduated ? 100 : 55,
    graduated,
    redFlags: ["unverified_safety", ...(liquidityUsd < 50_000 ? ["thin_liquidity"] : [])],
  };
}

function extractFomoRows(data: unknown): TokenMarket[] {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as { tokens?: unknown[] }).tokens)
      ? ((data as { tokens: unknown[] }).tokens)
      : [];
  return list.slice(0, 6).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const mint = String(item.address ?? item.mint ?? item.tokenAddress ?? "");
    if (!mint) return [];
    const priceUsd = Number(item.priceUsd ?? item.price ?? 0) || 0.0001;
    const liquidityUsd = Number(item.liquidityUsd ?? item.liquidity ?? 0);
    return [
      {
        mint,
        symbol: String(item.symbol ?? "FOMO").slice(0, 12),
        name: String(item.name ?? "Fomo token"),
        source: "fomo" as const,
        venue: "jupiter" as const,
        priceUsd,
        priceSol: 0,
        liquidityUsd,
        volumeUsd: Number(item.volumeUsd ?? item.volume ?? 0),
        changePct: Number(item.change24h ?? item.priceChange ?? 0),
        top10Pct: Number(item.top10Pct ?? 18),
        devPct: Number(item.devPct ?? 2),
        mintAuthority: item.mintAuthority === false ? false : true,
        freezeAuthority: item.freezeAuthority === false ? false : true,
        rugScore: Number(item.rugScore ?? 55),
        whaleScore: 70,
        shillScore: 74,
        signalScore: 66,
        buySellImbalance: 0.1,
        bondingProgress: 100,
        graduated: true,
        redFlags: item.mintAuthority === false && item.freezeAuthority === false ? [] : ["unverified_safety"],
      },
    ];
  });
}

export async function fetchSolPriceUsd(): Promise<number | null> {
  try {
    const payload = (await fetchJson(
      "https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112",
    )) as { pairs?: DexPair[] };
    const pair = (payload.pairs ?? []).find((item) => item.chainId === "solana" && Number(item.priceUsd) > 0);
    const price = Number(pair?.priceUsd ?? 0);
    return price > 0 ? price : null;
  } catch {
    return null;
  }
}
