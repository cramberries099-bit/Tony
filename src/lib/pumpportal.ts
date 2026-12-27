import type { TokenMarket } from "./types";

type Listener = (token: TokenMarket) => void;

const state = globalThis as unknown as {
  pumpSocket?: WebSocket;
  pumpListeners?: Set<Listener>;
  pumpStatus?: "live" | "fallback";
};

export function pumpPortalStatus(): "live" | "fallback" {
  return state.pumpStatus ?? "fallback";
}

export function onPumpToken(listener: Listener) {
  state.pumpListeners ??= new Set();
  state.pumpListeners.add(listener);
  ensureSocket();
  return () => state.pumpListeners?.delete(listener);
}

function ensureSocket() {
  if (state.pumpSocket && (state.pumpSocket.readyState === WebSocket.OPEN || state.pumpSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  try {
    const socket = new WebSocket("wss://pumpportal.fun/api/data");
    state.pumpSocket = socket;
    socket.addEventListener("open", () => {
      state.pumpStatus = "live";
      socket.send(JSON.stringify({ method: "subscribeNewToken" }));
      socket.send(JSON.stringify({ method: "subscribeMigration" }));
    });
    socket.addEventListener("message", (event) => {
      try {
        const payload = JSON.parse(String(event.data)) as Record<string, unknown>;
        const mint = String(payload.mint ?? "");
        if (!mint) return;
        const symbol = String(payload.symbol ?? "PUMP").slice(0, 12);
        const marketCapSol = Number(payload.marketCapSol ?? 0);
        const priceUsd = marketCapSol > 0 ? (marketCapSol * 150) / 1_000_000_000 : 0.00005;
        const token: TokenMarket = {
          mint,
          symbol,
          name: String(payload.name ?? symbol),
          source: "pumpfun",
          venue: payload.txType === "migrate" ? "pump-amm" : "pump",
          priceUsd,
          priceSol: priceUsd / 150,
          liquidityUsd: Math.max(0, marketCapSol * 150 * 0.2),
          volumeUsd: Number(payload.solAmount ?? 0) * 150,
          changePct: 0,
          top10Pct: 18,
          devPct: 3,
          mintAuthority: true,
          freezeAuthority: true,
          rugScore: 55,
          whaleScore: 58,
          shillScore: 60,
          signalScore: 62,
          buySellImbalance: 0.1,
          bondingProgress: payload.txType === "migrate" ? 100 : 25,
          graduated: payload.txType === "migrate",
          redFlags: ["unverified_safety"],
        };
        for (const listener of state.pumpListeners ?? []) listener(token);
      } catch {
        /* ignore malformed frames */
      }
    });
    socket.addEventListener("close", () => {
      state.pumpStatus = "fallback";
      state.pumpSocket = undefined;
    });
    socket.addEventListener("error", () => {
      state.pumpStatus = "fallback";
    });
  } catch {
    state.pumpStatus = "fallback";
  }
}
