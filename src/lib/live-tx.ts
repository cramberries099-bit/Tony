import { PublicKey } from "@solana/web3.js";

export const ALLOWED_POOLS = ["pump", "pump-amm", "raydium", "raydium-cpmm", "auto", "jupiter"] as const;
export type LivePool = (typeof ALLOWED_POOLS)[number];

export interface LiveTradeRequest {
  publicKey: string;
  action: "buy" | "sell";
  mint: string;
  amount: number;
  denominatedInSol: boolean;
  slippagePct: number;
  priorityFeeSol: number;
  pool: string;
  maxSlippagePct: number;
}

export interface LiveTradeValidation {
  ok: boolean;
  errors: string[];
  normalized?: LiveTradeRequest;
}

export function isSolanaAddress(value: string): boolean {
  try {
    const key = new PublicKey(value);
    return key.toBase58() === value;
  } catch {
    return false;
  }
}

export function validateLiveTrade(input: LiveTradeRequest): LiveTradeValidation {
  const errors: string[] = [];
  if (!isSolanaAddress(input.publicKey)) errors.push("invalid_public_key");
  if (!isSolanaAddress(input.mint)) errors.push("invalid_mint");
  if (input.action !== "buy" && input.action !== "sell") errors.push("invalid_action");
  if (!(input.amount > 0) || !Number.isFinite(input.amount)) errors.push("invalid_amount");
  if (!(input.slippagePct > 0) || input.slippagePct > input.maxSlippagePct) errors.push("slippage_cap");
  if (!(input.priorityFeeSol >= 0) || input.priorityFeeSol > 0.01) errors.push("priority_fee_cap");
  if (!ALLOWED_POOLS.includes(input.pool as LivePool)) errors.push("invalid_pool");
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    normalized: {
      ...input,
      slippagePct: Number(input.slippagePct.toFixed(4)),
      priorityFeeSol: Number(input.priorityFeeSol.toFixed(8)),
    },
  };
}

export function poolForVenue(venue: string): LivePool {
  if (venue === "raydium") return "raydium";
  if (venue === "jupiter") return "jupiter";
  if (venue === "pump-amm") return "pump-amm";
  return "pump";
}

export function bindLiveBuildToTicket(input: {
  ticket: {
    mint: string;
    side: "buy" | "sell";
    notionalUsd: number;
    qty: number;
    slippagePct: number;
    pool?: string;
    expiresAt: number;
  };
  request: {
    action: "buy" | "sell";
    mint: string;
    amount: number;
    denominatedInSol: boolean;
    slippagePct: number;
    pool: string;
  };
  solPriceUsd: number;
  now?: number;
}): { ok: true } | { ok: false; error: string } {
  const now = input.now ?? Date.now();
  if (now > input.ticket.expiresAt) return { ok: false, error: "ticket_expired" };
  if (input.request.mint !== input.ticket.mint) return { ok: false, error: "ticket_mismatch" };
  if (input.request.action !== input.ticket.side) return { ok: false, error: "ticket_mismatch" };
  if (input.request.denominatedInSol !== (input.ticket.side === "buy")) return { ok: false, error: "ticket_mismatch" };
  const expected = input.ticket.side === "buy" ? input.ticket.notionalUsd / input.solPriceUsd : input.ticket.qty;
  if (!(expected > 0) || !(input.solPriceUsd > 0) || Math.abs(input.request.amount - expected) / expected > 0.02) {
    return { ok: false, error: "ticket_mismatch" };
  }
  if (Math.abs(input.request.slippagePct - input.ticket.slippagePct) > 1e-6) return { ok: false, error: "ticket_mismatch" };
  const ticketPool = input.ticket.pool || "auto";
  if (input.request.pool !== "auto" && input.request.pool !== ticketPool) return { ok: false, error: "ticket_mismatch" };
  return { ok: true };
}

export function pumpPortalBody(req: LiveTradeRequest) {
  return {
    publicKey: req.publicKey,
    action: req.action,
    mint: req.mint,
    amount: req.amount,
    denominatedInSol: req.denominatedInSol ? "true" : "false",
    slippage: req.slippagePct,
    priorityFee: req.priorityFeeSol,
    pool: req.pool === "jupiter" ? "auto" : req.pool,
  };
}
