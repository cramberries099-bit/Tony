import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { assertWatchAddress, cleanClans, cleanHandle, connectorPill, emptyConnectors, looksLikePrivateKey } from "../src/lib/connectors";
import type { DeskSnapshot } from "../src/lib/types";

const watch = "So11111111111111111111111111111111111111112";

function desk(partial: Partial<DeskSnapshot> = {}): DeskSnapshot {
  return {
    wallet: null,
    rpcUrl: "https://api.mainnet-beta.solana.com",
    feed: { dexscreener: "live", pumpportal: "fallback", fomo: "sample", simulator: false, note: "" },
    news: { source: "fallback", headlines: [{ id: "1" }], regime: "NEUTRAL" },
    integrations: { pumpfomo: false, jupiter: false, helius: false, cryptopanic: false, xBearer: false },
    connectors: emptyConnectors(),
    ...partial,
  } as DeskSnapshot;
}

describe("connector hub", () => {
  it("accepts a public watch address and rejects a private key", () => {
    expect(assertWatchAddress(watch)).toBe(watch);
    const secret = bs58.encode(Uint8Array.from({ length: 64 }, (_, index) => index + 1));
    expect(looksLikePrivateKey(secret)).toBe(true);
    expect(() => assertWatchAddress(secret)).toThrow(/private_key_rejected/);
    expect(() => assertWatchAddress("not-a-key")).toThrow(/invalid_public_key/);
  });

  it("marks a signing wallet connected and a watch-only wallet read only", () => {
    const signing = desk({
      wallet: {
        publicKey: watch,
        sol: 1,
        usdc: 2,
        solPriceUsd: 150,
        equityUsd: 152,
        gasReserveSol: 0.003,
        gasReserveUsd: 0.45,
        tradableUsd: 151,
        watchOnly: false,
        provider: "phantom",
      },
    });
    const watching = desk({ wallet: { ...signing.wallet!, watchOnly: true, provider: "watch" } });
    expect(connectorPill(signing, "wallet")).toBe("connected");
    expect(connectorPill(watching, "wallet")).toBe("readonly");
    expect(connectorPill(desk(), "wallet")).toBe("disconnected");
  });

  it("keeps public news read only until an optional feed key is configured", () => {
    expect(connectorPill(desk(), "news")).toBe("readonly");
    expect(connectorPill(desk({ news: { source: "live", headlines: [{ id: "1" }] } as DeskSnapshot["news"], integrations: { pumpfomo: false, jupiter: false, helius: false, cryptopanic: true, xBearer: false } }), "news")).toBe("connected");
    expect(connectorPill(desk(), "fomo")).toBe("disconnected");
    expect(cleanHandle("@desk")).toBe("desk");
    expect(cleanClans("alpha, beta")).toBe("alpha, beta");
  });
});
