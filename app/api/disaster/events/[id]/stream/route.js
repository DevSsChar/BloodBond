import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import { getEventSnapshot } from "@/lib/disasterService.js";

export const dynamic = "force-dynamic";

// Lightweight SSE stream (works on Next.js standalone/Vercel without a custom Socket.IO server).
export async function GET(req, { params }) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = async () => {
        if (closed) return;
        try {
          const snapshot = await getEventSnapshot(id);
          if (!snapshot) {
            controller.enqueue(encoder.encode(`event: error\ndata: {"error":"not_found"}\n\n`));
            return;
          }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(snapshot)}\n\n`));
        } catch {
          controller.enqueue(encoder.encode(`event: error\ndata: {"error":"stream_failed"}\n\n`));
        }
      };

      await send();
      const timer = setInterval(send, 4000);
      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(timer);
        try { controller.close(); } catch {}
      });
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}
