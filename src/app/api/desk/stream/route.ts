import { requireViewer } from "@/lib/auth";
import { getDesk, snapshotOf } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const desk = await getDesk(viewer.sub);
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const push = () => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(snapshotOf(desk))}\n\n`));
      };
      push();
      timer = setInterval(push, 800);
      request.signal.addEventListener("abort", () => {
        if (timer) clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store",
      connection: "keep-alive",
    },
  });
}
