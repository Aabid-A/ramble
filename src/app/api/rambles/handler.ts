// One ramble over HTTP. POST with audio streams one JSON line per stage as it
// finishes, then the read-back. POST JSON {text} answers the open question or
// read-back. GET returns the ramble kept since the last visit.
import {
  answerRamble,
  currentRamble,
  runRamble,
  type Deps,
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
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runRamble(audio, deps)) {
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
