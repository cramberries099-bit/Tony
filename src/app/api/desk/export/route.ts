import { requireViewer } from "@/lib/auth";
import { getDesk, journalCsv, snapshotOf } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "json";
  const snapshot = snapshotOf(await getDesk(viewer.sub));
  if (format === "csv") {
    return new Response(journalCsv(snapshot), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=desk-journal.csv",
        "cache-control": "private, no-store",
      },
    });
  }
  return Response.json(
    { logs: snapshot.logs, history: snapshot.history, positions: snapshot.positions },
    { headers: { "cache-control": "private, no-store" } },
  );
}
