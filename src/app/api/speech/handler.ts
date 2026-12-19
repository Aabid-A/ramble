// Turns one HTTP request into one spoken sentence. The page asks for sentences
// one at a time. Whether the first is ready before the rest is not measured yet.

import {
  SpeechError,
  type Speech,
  type SpeechErrorCode,
} from "@/lib/speech/speech";

export async function handleSpeech(
  request: Request,
  speech: Speech,
): Promise<Response> {
  const sentence = await readSentence(request);
  if (sentence === undefined) {
    return failure(400, "invalid-sentence", "Send JSON with a sentence.");
  }

  try {
    const audio = await speech.speak(sentence);
    return new Response(audio.bytes, {
      headers: { "Content-Type": audio.mimeType, "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof SpeechError) {
      const status = error.code === "invalid-sentence" ? 400 : 500;
      return failure(status, error.code, error.message);
    }
    throw error;
  }
}

async function readSentence(request: Request): Promise<string | undefined> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return undefined;
  }
  if (typeof body !== "object" || body === null || !("sentence" in body))
    return undefined;
  return typeof body.sentence === "string" ? body.sentence : undefined;
}

function failure(
  status: number,
  code: SpeechErrorCode,
  message: string,
): Response {
  return Response.json({ error: code, message }, { status });
}
