// One ramble over HTTP. POST with audio streams one JSON line per stage as it
// finishes, then the read-back. POST JSON {text} answers the open question or
// read-back. POST JSON {rerun: {audioId, transcription, heard, meant}} saves a
// word edited in the stage panel and streams the stages again from cleaning.
// GET returns the ramble kept since the last visit.
import {
  answerRamble,
  currentRamble,
  rerunRamble,
  runRamble,
  type Deps,
  type RambleEvent,
} from "@/lib/rambles";
import { maxAudioBytes } from "@/lib/transcription";

const noStore = { "Cache-Control": "no-store" };

export async function handleRambles(
  request: Request,
  deps: Deps,
): Promise<Response> {
  if (request.method === "GET") {
    return Response.json(
      { ramble: await currentRamble(deps) },
      { headers: noStore },
    );
  }
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    const body: unknown = await request.json().catch(() => null);
    const rerun = editOf(body);
    if (rerun) return streamed(rerunRamble(rerun, deps));
    const text =
      typeof body === "object" && body !== null && "text" in body
        ? (body as { text: unknown }).text
        : null;
    if (typeof text !== "string") {
      return Response.json({ error: "Send {text}." }, { status: 400 });
    }
    return Response.json(await answerRamble(text, deps), { headers: noStore });
  }
  const audio = new Uint8Array(await request.arrayBuffer());
  if (audio.byteLength === 0 || audio.byteLength > maxAudioBytes) {
    return Response.json(
      { error: "The recording was empty or too large." },
      { status: 400 },
    );
  }
  return streamed(runRamble(audio, deps));
}

/** The word edit in a {rerun} body, or null when the body isn't one. */
function editOf(body: unknown) {
  if (typeof body !== "object" || body === null || !("rerun" in body))
    return null;
  const r = (body as { rerun: unknown }).rerun as Record<string, unknown>;
  const fields = ["audioId", "transcription", "heard", "meant"] as const;
  if (!r || fields.some((f) => typeof r[f] !== "string")) return null;
  const [audioId, transcription, heard, meant] = fields.map(
    (f) => r[f] as string,
  );
  return { audioId, transcription, heard, meant };
}

/** One JSON line per event, sent as each arrives. */
function streamed(events: AsyncGenerator<RambleEvent>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of events) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed.";
        controller.enqueue(
          encoder.encode(`${JSON.stringify({ type: "error", message })}\n`),
        );
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { ...noStore, "Content-Type": "application/x-ndjson" },
  });
}
