import { requireViewer } from "@/lib/auth";
import { getDesk } from "@/lib/engine";
import { bindLiveBuildToTicket, pumpPortalBody, validateLiveTrade } from "@/lib/live-tx";
import { assertMarketUrl } from "@/lib/safe-url";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const desk = await getDesk(viewer.sub);
  if (desk.state.mode !== "live") {
    return Response.json({ error: "live_mode_required" }, { status: 400 });
  }
  if (desk.state.circuitBreaker || desk.state.killSwitch) {
    return Response.json({ error: "risk_halt" }, { status: 409 });
  }
  if (!desk.state.liveArmed) {
    return Response.json({ error: "live_disarmed" }, { status: 409 });
  }
  const ticketId = String((await request.clone().json().catch(() => ({})) as { ticketId?: string }).ticketId ?? "");
  const ticket = desk.state.pending.find((item) => item.id === ticketId && item.status === "approved");
  if (!ticket) {
    return Response.json({ error: "explicit_approval_required" }, { status: 409 });
  }
  if (!desk.state.wallet || desk.state.wallet.watchOnly) {
    return Response.json({ error: "watch_only_cannot_sign" }, { status: 409 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const checked = validateLiveTrade({
    publicKey: String(body?.publicKey ?? ""),
    action: body?.action === "sell" ? "sell" : "buy",
    mint: String(body?.mint ?? ""),
    amount: Number(body?.amount ?? 0),
    denominatedInSol: body?.denominatedInSol !== false,
    slippagePct: Number(body?.slippagePct ?? 0),
    priorityFeeSol: Number(body?.priorityFeeSol ?? desk.state.effective.priorityFeeSol),
    pool: String(body?.pool ?? "auto"),
    maxSlippagePct: desk.state.limits.maxSlippagePct,
  });
  if (!checked.ok || !checked.normalized) {
    return Response.json({ error: "invalid_trade", details: checked.errors }, { status: 400 });
  }
  if (checked.normalized.publicKey !== desk.state.wallet.publicKey) {
    return Response.json({ error: "wallet_mismatch" }, { status: 409 });
  }
  const bound = bindLiveBuildToTicket({
    ticket,
    request: checked.normalized,
    solPriceUsd: desk.state.solPriceUsd,
  });
  if (!bound.ok) {
    return Response.json({ error: bound.error }, { status: 409 });
  }

  ticket.status = "filled";
  const trade = {
    ...checked.normalized,
    action: ticket.side,
    mint: ticket.mint,
    amount: ticket.side === "buy" ? ticket.notionalUsd / desk.state.solPriceUsd : ticket.qty,
    denominatedInSol: ticket.side === "buy",
    slippagePct: ticket.slippagePct,
    pool: checked.normalized.pool === "auto" ? (ticket.pool ?? "auto") : checked.normalized.pool,
  };
  try {
    if (trade.pool === "jupiter" || trade.pool === "raydium") {
      const built = await buildJupiter(trade.publicKey, trade.mint, trade.amount, trade.slippagePct, trade.action);
      if ("error" in built) {
        ticket.status = "approved";
        return Response.json(built, { status: 502, headers: { "cache-control": "private, no-store" } });
      }
      desk.state.pending = desk.state.pending.filter((item) => item.id !== ticket.id);
      return Response.json(built, { headers: { "cache-control": "private, no-store" } });
    }

    const endpoint = assertMarketUrl("https://pumpportal.fun/api/trade-local").toString();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(pumpPortalBody(trade)),
      cache: "no-store",
    });
    if (!response.ok) {
      ticket.status = "approved";
      const text = await response.text();
      return Response.json({ error: "pumpportal_build_failed", detail: text.slice(0, 240) }, { status: 502 });
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    desk.state.pending = desk.state.pending.filter((item) => item.id !== ticket.id);
    return Response.json(
      { venue: "pumpportal", transaction: bytes.toString("base64"), encoding: "base64" },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    ticket.status = "approved";
    throw error;
  }
}

async function buildJupiter(
  publicKey: string,
  mint: string,
  amountSol: number,
  slippagePct: number,
  action: "buy" | "sell",
) {
  const sol = "So11111111111111111111111111111111111111112";
  const inputMint = action === "buy" ? sol : mint;
  const outputMint = action === "buy" ? mint : sol;
  const amount = action === "buy" ? Math.round(amountSol * 1e9) : Math.round(amountSol);
  const slippageBps = Math.round(slippagePct * 100);
  const headers: Record<string, string> = {};
  const key = process.env.JUPITER_API_KEY?.trim();
  if (key) headers["x-api-key"] = key;
  const quoteUrl = assertMarketUrl(
    `https://api.jup.ag/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}`,
  ).toString();
  const quoteResponse = await fetch(quoteUrl, { headers, cache: "no-store" });
  if (!quoteResponse.ok) {
    return { error: "jupiter_quote_failed", status: quoteResponse.status };
  }
  const quote = await quoteResponse.json();
  const swapUrl = assertMarketUrl("https://api.jup.ag/swap/v1/swap").toString();
  const swapResponse = await fetch(swapUrl, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: publicKey,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
    cache: "no-store",
  });
  if (!swapResponse.ok) {
    return { error: "jupiter_swap_failed", status: swapResponse.status };
  }
  const swap = (await swapResponse.json()) as { swapTransaction?: string };
  return { venue: "jupiter", transaction: swap.swapTransaction ?? "", encoding: "base64", quote };
}
