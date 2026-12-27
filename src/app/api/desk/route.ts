import { requireViewer } from "@/lib/auth";
import { getDesk, snapshotOf } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const desk = await getDesk(viewer.sub);
  return Response.json(snapshotOf(desk), { headers: { "cache-control": "private, no-store" } });
}
