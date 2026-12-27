import { requireViewer } from "@/lib/auth";
import { applyAction } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = (await request.json().catch(() => null)) as { action?: string; payload?: Record<string, unknown> } | null;
  if (!body?.action) return Response.json({ error: "action_required" }, { status: 400 });
  try {
    const snapshot = await applyAction(viewer.sub, body.action, body.payload ?? {});
    return Response.json(snapshot, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "action_failed";
    return Response.json({ error: message }, { status: 400 });
  }
}
