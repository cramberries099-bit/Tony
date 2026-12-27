import bs58 from "bs58";
import { Connection, PublicKey } from "@solana/web3.js";
import { fetchNewsBrief } from "./news";
import { pumpPortalStatus } from "./pumpportal";
import { assertPublicRpcUrl } from "./safe-url";
import type { DeskSnapshot } from "./types";

export type ConnectorId = "wallet" | "pumpfun" | "fomo" | "rpc" | "news";
export type ConnectorPill = "connected" | "readonly" | "disconnected";

export interface ConnectorProbe {
  testedAt: number | null;
  ok: boolean | null;
  note: string;
}

export interface ConnectorsState {
  pumpProfile: string;
  fomoHandle: string;
  fomoClans: string;
  probes: Record<ConnectorId, ConnectorProbe>;
}

export interface ConnectorSecrets {
  pumpfomo?: string;
  cryptopanic?: string;
  xBearer?: string;
  jupiter?: string;
}

const EMPTY_PROBE: ConnectorProbe = { testedAt: null, ok: null, note: "" };

export function emptyConnectors(): ConnectorsState {
  return {
    pumpProfile: "",
    fomoHandle: "",
    fomoClans: "",
    probes: {
      wallet: { ...EMPTY_PROBE },
      pumpfun: { ...EMPTY_PROBE },
      fomo: { ...EMPTY_PROBE },
      rpc: { ...EMPTY_PROBE },
      news: { ...EMPTY_PROBE },
    },
  };
}

export function looksLikePrivateKey(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 64) return false;
  try {
    return bs58.decode(trimmed).length === 64;
  } catch {
    return false;
  }
}

export function assertWatchAddress(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("address_required");
  if (looksLikePrivateKey(trimmed)) throw new Error("private_key_rejected");
  try {
    return new PublicKey(trimmed).toBase58();
  } catch {
    throw new Error("invalid_public_key");
  }
}

export function cleanHandle(value: string, max = 40): string {
  const trimmed = value.trim().replace(/^@/, "");
  if (!trimmed) return "";
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(trimmed) || trimmed.length > max) throw new Error("invalid_handle");
  return trimmed;
}

export function cleanClans(value: string): string {
  const parts = value
    .split(",")
    .map((part) => cleanHandle(part))
    .filter(Boolean);
  if (parts.length > 8) throw new Error("too_many_clans");
  return parts.join(", ");
}

export function connectorPill(desk: DeskSnapshot, id: ConnectorId): ConnectorPill {
  if (id === "wallet") {
    if (!desk.wallet) return "disconnected";
    return desk.wallet.watchOnly ? "readonly" : "connected";
  }
  if (id === "rpc") return desk.connectors.probes.rpc.ok === false ? "disconnected" : "connected";
  if (id === "pumpfun") {
    if (desk.feed.pumpportal === "live" || desk.connectors.pumpProfile) return desk.feed.pumpportal === "live" ? "connected" : "readonly";
    return "readonly";
  }
  if (id === "fomo") {
    if (desk.feed.fomo === "live") return "connected";
    if (desk.connectors.fomoHandle || desk.integrations.pumpfomo) return "readonly";
    return "disconnected";
  }
  if (desk.news.source === "live" && (desk.integrations.cryptopanic || desk.integrations.xBearer)) return "connected";
  return desk.news.headlines.length > 0 ? "readonly" : "disconnected";
}

export async function probeConnector(
  id: ConnectorId,
  desk: DeskSnapshot,
  secrets: ConnectorSecrets,
): Promise<ConnectorProbe> {
  const testedAt = Date.now();
  try {
    if (id === "rpc") {
      const slot = await new Connection(assertPublicRpcUrl(desk.rpcUrl).toString(), "confirmed").getSlot();
      return { testedAt, ok: true, note: `slot ${slot}` };
    }
    if (id === "wallet") {
      if (!desk.wallet) return { testedAt, ok: false, note: "wallet_disconnected" };
      const connection = new Connection(assertPublicRpcUrl(desk.rpcUrl).toString(), "confirmed");
      const lamports = await connection.getBalance(new PublicKey(desk.wallet.publicKey));
      return { testedAt, ok: true, note: `${(lamports / 1e9).toFixed(4)} SOL` };
    }
    if (id === "pumpfun") {
      const status = pumpPortalStatus();
      return {
        testedAt,
        ok: status === "live",
        note: status === "live" ? "PumpPortal stream live" : "PumpPortal stream fallback",
      };
    }
    if (id === "fomo") {
      const key = secrets.pumpfomo?.trim();
      if (!key) {
        return { testedAt, ok: true, note: "Fomo sample data. No public execution API; trades stay on-chain." };
      }
      const response = await fetch("https://api.pumpfomo.com/v1/fomo/tokens/trending", {
        headers: { Authorization: `Bearer ${key}` },
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      });
      return { testedAt, ok: response.ok, note: response.ok ? "Fomo read-only feed live" : `fomo_http_${response.status}` };
    }
    const brief = await fetchNewsBrief(secrets.cryptopanic);
    let note = `${brief.source} · ${brief.headlines.length} headlines · ${brief.regime}`;
    const bearer = secrets.xBearer?.trim();
    if (bearer) {
      const response = await fetch("https://api.x.com/2/tweets/search/recent?query=solana&max_results=10", {
        headers: { Authorization: `Bearer ${bearer}` },
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      });
      note += response.ok ? " · X live" : ` · x_http_${response.status}`;
      return { testedAt, ok: brief.headlines.length > 0 && response.ok, note };
    }
    return { testedAt, ok: brief.headlines.length > 0, note };
  } catch (error) {
    return { testedAt, ok: false, note: error instanceof Error ? error.message : "probe_failed" };
  }
}
