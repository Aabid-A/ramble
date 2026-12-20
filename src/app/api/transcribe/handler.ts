// One HTTP request, one transcription. POST with the recorded audio as the body
// transcribes it and keeps it; POST ?retry=<audioId> runs the kept audio again;
// POST ?live=1 transcribes the audio so far for live text and keeps nothing, and
// GET ?live=1 says whether live text can run;
// DELETE ?id=<audioId> drops it once the ramble is filed or dropped.

import {
  TranscriptionError,
  maxAudioBytes,
  type Transcriber,
  type TranscriptionErrorCode,
  type VocabularyWords,
} from "@/lib/transcription";

const statusOf: Record<TranscriptionErrorCode, number> = {
  "no-audio": 400,
  "unknown-audio": 404,
  "live-busy": 429, // the page tries again on its next beat
  "no-live-model": 503,
  "not-installed": 500,
  "convert-failed": 500,
  "whisper-failed": 500,
};

export async function handleTranscribe(
  request: Request,
  transcriber: Transcriber,
  readVocabulary: () => Promise<VocabularyWords>,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (request.method === "DELETE") {
      const id = url.searchParams.get("id");
      if (!id) return failure(400, "unknown-audio", "Send ?id=<audio id>.");
      await transcriber.discard(id);
      return new Response(null, { status: 204 });
    }

    if (request.method === "GET") {
      return json({ off: await transcriber.liveOff() });
    }

    const vocabulary = await readVocabulary();
    // ?expect=yes,no,drop: the words an answer is expected to be made of. The prompt
    // holds 600 characters, so more than 40 words could never fit anyway.
    const expected = (url.searchParams.get("expect") ?? "")
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean)
      .slice(0, 40);
    const retry = url.searchParams.get("retry");
    if (retry) {
      return json(await transcriber.retry(retry, vocabulary, expected));
    }

    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxAudioBytes) {
      return failure(413, "no-audio", "The recording is too large.");
    }
    const audio = new Uint8Array(await request.arrayBuffer());
    if (audio.byteLength > maxAudioBytes) {
      return failure(413, "no-audio", "The recording is too large.");
    }
    if (url.searchParams.get("live") === "1") {
      const text = await transcriber.transcribeSoFar(audio, vocabulary);
      return json({ text });
    }
    return json(await transcriber.transcribeNew(audio, vocabulary, expected));
  } catch (error) {
    if (error instanceof TranscriptionError) {
      const status = statusOf[error.code];
      return Response.json(
        { error: error.code, message: error.message, audioId: error.audioId },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw error;
  }
}

function json(body: unknown): Response {
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

function failure(status: number, code: string, message: string): Response {
  return Response.json({ error: code, message }, { status });
}
