import { Connection, VersionedTransaction } from "@solana/web3.js";
import { requireViewer } from "@/lib/auth";
import { getDesk } from "@/lib/engine";
import { assertPublicRpcUrl } from "@/lib/safe-url";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const desk = await getDesk(viewer.sub);
  const body = (await request.json().catch(() => null)) as { transaction?: string } | null;
  if (!body?.transaction) return Response.json({ error: "transaction_required" }, { status: 400 });
  if (body.transaction.length > 4000) return Response.json({ error: "transaction_too_large" }, { status: 400 });

  const rpc = assertPublicRpcUrl(desk.state.rpcUrl).toString();
  const connection = new Connection(rpc, "confirmed");
  const tx = VersionedTransaction.deserialize(Buffer.from(body.transaction, "base64"));
  const simulated = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const ok = !simulated.value.err;
  return Response.json(
    {
      ok,
      err: simulated.value.err,
      units: simulated.value.unitsConsumed ?? null,
      logs: (simulated.value.logs ?? []).slice(-12),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
