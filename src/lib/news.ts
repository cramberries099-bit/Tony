import type { AgentId } from "./types";

export type MarketRegime = "RISK_ON" | "NEUTRAL" | "CAUTION" | "BLACK_SWAN";
export type NewsImpact = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type NewsCategory = "solana_outage" | "exploit" | "listing" | "macro" | "general";

export interface Headline {
  id: string;
  ts: number;
  source: string;
  title: string;
  url: string;
  sentiment: number;
  impact: NewsImpact;
  category: NewsCategory;
  tokens: string[];
  sectors: string[];
  sample: boolean;
}

export interface NewsBrief {
  generatedAt: number;
  regime: MarketRegime;
  headlines: Headline[];
  catalysts: Headline[];
  tokenFlags: Record<string, string[]>;
  criticalNegative: boolean;
  recipients: AgentId[];
  source: "live" | "fallback";
  note: string;
}

export const NEWS_RECIPIENTS: AgentId[] = [
  "SCOUT",
  "RUG",
  "WHALE",
  "SHILL",
  "SIGNAL",
  "CHIEF",
  "COMPOUND",
  "CASHFLOW",
  "EXIT",
  "RISK",
  "SNIPER",
  "JOURNAL",
];

const NEWS_HOSTS = new Set([
  "www.coindesk.com",
  "cointelegraph.com",
  "decrypt.co",
  "solana.com",
  "cryptopanic.com",
]);

export function analyzeHeadline(input: {
  title: string;
  source: string;
  url?: string;
  ts?: number;
  sample?: boolean;
}): Headline {
  const title = input.title.trim();
  const text = title.toLowerCase();
  const category = categorize(text);
  const sentiment = scoreSentiment(text, category);
  const impact = scoreImpact(text, category, sentiment);
  return {
    id: `${input.source}-${hash(title)}`,
    ts: input.ts ?? Date.now(),
    source: input.source,
    title,
    url: input.url ?? "",
    sentiment,
    impact,
    category,
    tokens: extractTokens(title),
    sectors: extractSectors(text),
    sample: input.sample === true,
  };
}

const FRESH_MS = 48 * 60 * 60 * 1000;

export function buildNewsBrief(headlines: Headline[], source: "live" | "fallback", now = Date.now()): NewsBrief {
  const ranked = [...headlines].sort((a, b) => b.ts - a.ts).slice(0, 24);
  const basis = ranked.filter((item) => item.sample || now - item.ts <= FRESH_MS);
  const criticalNegative = basis.some(
    (item) => item.impact === "CRITICAL" && item.sentiment <= -40 && (item.category === "exploit" || item.category === "solana_outage" || item.category === "macro"),
  );
  const highNegative = basis.some((item) => item.sentiment <= -35 && (item.impact === "HIGH" || item.impact === "CRITICAL"));
  const avg = basis.length === 0 ? 0 : basis.reduce((sum, item) => sum + item.sentiment, 0) / basis.length;
  const regime: MarketRegime = criticalNegative ? "BLACK_SWAN" : highNegative || avg < -15 ? "CAUTION" : avg > 22 ? "RISK_ON" : "NEUTRAL";
  const catalysts = ranked.filter((item) => item.impact === "HIGH" || item.impact === "CRITICAL" || Math.abs(item.sentiment) >= 40);
  const tokenFlags: Record<string, string[]> = {};
  for (const item of ranked) {
    for (const token of item.tokens) {
      tokenFlags[token] ??= [];
      if (item.sentiment <= -40) tokenFlags[token].push(`${item.impact}:${item.category}`);
      if (item.sentiment >= 40) tokenFlags[token].push(`catalyst:${item.category}`);
    }
  }
  return {
    generatedAt: now,
    regime,
    headlines: ranked,
    catalysts,
    tokenFlags,
    criticalNegative,
    recipients: [...NEWS_RECIPIENTS],
    source,
    note:
      source === "fallback"
        ? "Demo catalyst fallback. Headlines are labeled sample data until a live feed responds."
        : "Live public headlines scored by NEWS before any trade decision.",
  };
}

export function fallbackHeadlines(now = Date.now()): Headline[] {
  const samples = [
    ["Solana", "Solana validators publish a routine client upgrade window"],
    ["CoinDesk", "Bitcoin steadies as traders weigh ETF flow data into the weekly close"],
    ["Decrypt", "A Solana meme narrative picks up after a high-profile listing rumor"],
    ["Cointelegraph", "Macro desk flags a cautious tone ahead of the next inflation print"],
  ] as const;
  return samples.map(([source, title], index) =>
    analyzeHeadline({ title, source, ts: now - index * 60_000, sample: true }),
  );
}

export function neutralBrief(now = Date.now()): NewsBrief {
  return buildNewsBrief(fallbackHeadlines(now), "fallback", now);
}

export function positiveCatalystBoost(brief: NewsBrief, symbol: string): number {
  if (brief.criticalNegative || brief.regime === "BLACK_SWAN" || brief.regime === "CAUTION") return 0;
  const hit = brief.catalysts.some(
    (item) =>
      item.sentiment >= 35 &&
      (item.tokens.includes(symbol.toUpperCase()) || item.sectors.includes("solana") || item.category === "listing"),
  );
  if (brief.regime === "RISK_ON" || hit) return 8;
  return 0;
}

export async function fetchNewsBrief(panicKey = process.env.CRYPTOPANIC_API_KEY?.trim()): Promise<NewsBrief> {
  const collected: Headline[] = [];
  const feeds = [
    ["CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
    ["Cointelegraph", "https://cointelegraph.com/rss"],
    ["Decrypt", "https://decrypt.co/feed"],
    ["Solana", "https://solana.com/news/rss.xml"],
  ] as const;

  for (const [source, url] of feeds) {
    try {
      const xml = await fetchNewsText(url);
      for (const item of parseRss(xml).slice(0, 6)) {
        collected.push(analyzeHeadline({ title: item.title, source, url: item.link, ts: item.ts }));
      }
    } catch {
      /* keep going; fallback covers a total miss */
    }
  }

  if (panicKey) {
    try {
      const payload = await fetchNewsJson(
        `https://cryptopanic.com/api/v1/posts/?auth_token=${encodeURIComponent(panicKey)}&public=true`,
      );
      const results = Array.isArray((payload as { results?: unknown[] }).results) ? (payload as { results: Array<Record<string, unknown>> }).results : [];
      for (const row of results.slice(0, 8)) {
        const title = String(row.title ?? "");
        if (!title) continue;
        collected.push(
          analyzeHeadline({
            title,
            source: "CryptoPanic",
            url: String(row.url ?? ""),
            ts: Date.parse(String(row.published_at ?? "")) || Date.now(),
          }),
        );
      }
    } catch {
      /* optional feed */
    }
  }

  if (collected.length === 0) return buildNewsBrief(fallbackHeadlines(), "fallback");
  return buildNewsBrief(collected, "live");
}

async function fetchNewsText(url: string): Promise<string> {
  assertNewsUrl(url);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error(`news_http_${response.status}`);
  return await response.text();
}

async function fetchNewsJson(url: string): Promise<unknown> {
  assertNewsUrl(url);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error(`news_http_${response.status}`);
  return await response.json();
}

function assertNewsUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || !NEWS_HOSTS.has(url.hostname)) throw new Error("news_host_blocked");
}

function parseRss(xml: string): Array<{ title: string; link: string; ts: number }> {
  const items = [...xml.matchAll(/<item[\s\S]*?<\/item>/gi)].slice(0, 12);
  return items.flatMap((match) => {
    const block = match[0];
    const title = decode(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    if (!title) return [];
    const link = decode(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
    const date = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "";
    return [{ title, link, ts: Date.parse(date) || Date.now() }];
  });
}

function hasTerm(text: string, terms: string[]): boolean {
  return terms.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(text);
  });
}

function negatedHalt(text: string): boolean {
  return /(no halt|without a halt|not halted|halt expected)/.test(text);
}

function retrospective(text: string): boolean {
  return /(year in|year-end|in review|history of|what we learned)/.test(text);
}

function incidentExploit(text: string): boolean {
  return hasTerm(text, ["hack", "hacked", "hacks", "exploit", "exploited", "exploits", "drain", "drained", "drains", "breach", "breached", "rug", "rugged", "stolen", "compromised"]);
}

function categorize(text: string): NewsCategory {
  if (!negatedHalt(text) && (hasTerm(text, ["outage", "halt", "halts", "halted", "congestion", "downtime"]) || /(validator stall|network stall)/.test(text))) {
    return "solana_outage";
  }
  if (incidentExploit(text)) return "exploit";
  if (hasTerm(text, ["sec", "cftc", "lawsuit", "lawsuits", "ban", "banned", "regulator", "regulators", "inflation"]) || /(rate hike|\bmacro\b)/.test(text)) return "macro";
  if (hasTerm(text, ["list", "lists", "listed", "listing", "etf", "partnership", "launch", "launched"]) || /integrat/.test(text)) return "listing";
  return "general";
}

function scoreSentiment(text: string, category: NewsCategory): number {
  let score = 0;
  if (hasTerm(text, ["surge", "surges", "rally", "rallies", "record", "approval", "inflow", "inflows", "upgrade", "partnership", "listing", "listed"])) score += 42;
  if (incidentExploit(text) || hasTerm(text, ["outage", "ban", "banned", "lawsuit", "lawsuits", "crash", "crashed", "crashes"])) score -= 78;
  if (!negatedHalt(text) && hasTerm(text, ["halt", "halts", "halted"])) score -= 78;
  if (hasTerm(text, ["hacking"]) && !incidentExploit(text)) score -= 18;
  if (hasTerm(text, ["cautious", "risk", "probe", "delay", "warning"])) score -= 18;
  if (retrospective(text)) score = Math.round(score * 0.35);
  if (category === "listing") score += 16;
  if ((category === "exploit" || category === "solana_outage") && !retrospective(text)) score -= 20;
  return Math.max(-100, Math.min(100, score));
}

function severeIncident(text: string): boolean {
  if (hasTerm(text, ["hack", "hacked", "hacks", "exploit", "exploited", "exploits", "drain", "drained", "drains", "stolen", "rug", "rugged", "compromised"])) return true;
  return hasTerm(text, ["breach", "breached"]) && hasTerm(text, ["funds", "wallet", "wallets", "bridge", "exchange", "protocol", "treasury"]);
}

function scoreImpact(text: string, category: NewsCategory, sentiment: number): NewsImpact {
  const activeIncident = !retrospective(text);
  if (activeIncident && category === "solana_outage" && sentiment <= -40) return "CRITICAL";
  if (activeIncident && category === "exploit" && severeIncident(text) && sentiment <= -40) return "CRITICAL";
  if (activeIncident && category === "macro" && sentiment <= -50) return "CRITICAL";
  if (Math.abs(sentiment) >= 50 || (category === "macro" && activeIncident)) return "HIGH";
  if (Math.abs(sentiment) >= 20 || category === "listing") return "MEDIUM";
  return "LOW";
}

function extractTokens(title: string): string[] {
  const known = ["SOL", "BTC", "ETH", "BONK", "WIF", "JUP", "PYTH", "JTO"];
  const upper = title.toUpperCase();
  const found = known.filter((token) => upper.includes(token));
  const cashtags = [...title.matchAll(/\$([A-Za-z]{2,10})/g)].map((match) => match[1].toUpperCase());
  return Array.from(new Set([...found, ...cashtags]));
}

function extractSectors(text: string): string[] {
  const sectors: string[] = [];
  if (text.includes("solana") || text.includes(" sol ")) sectors.push("solana");
  if (text.includes("meme")) sectors.push("memecoin");
  if (text.includes("bitcoin") || text.includes("btc")) sectors.push("btc");
  if (text.includes("etf") || text.includes("macro") || text.includes("inflation")) sectors.push("macro");
  return sectors;
}

function decode(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function hash(value: string): string {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
