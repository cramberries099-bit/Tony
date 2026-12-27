const MARKET_HOSTS = new Set([
  "api.dexscreener.com",
  "pumpportal.fun",
  "api.pumpfomo.com",
  "api.jup.ag",
  "lite-api.jup.ag",
]);

export function assertMarketUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("https_required");
  if (!MARKET_HOSTS.has(url.hostname)) throw new Error("host_not_allowed");
  return url;
}

export function assertPublicRpcUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("rpc_https_required");
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    isPrivateHost(host)
  ) {
    throw new Error("rpc_host_blocked");
  }
  return url;
}

function isPrivateHost(host: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

export async function fetchJson(url: string, init?: RequestInit, timeoutMs = 8000): Promise<unknown> {
  assertMarketUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`http_${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
