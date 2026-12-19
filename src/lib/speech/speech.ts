// The speech interface. The rest of Ramble talks to this, never to `say`, so a
// neural voice can replace the implementation later without touching callers.

export type SpeechErrorCode =
  "invalid-sentence" | "say-failed" | "convert-failed";

export class SpeechError extends Error {
  readonly code: SpeechErrorCode;

  constructor(
    code: SpeechErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "SpeechError";
    this.code = code;
  }
}

export type SpeechAudio = {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: "audio/wav";
};

export interface Speech {
  speak(sentence: string): Promise<SpeechAudio>;
}

// Longest sentence Ramble will render in one call. A sentence is spoken
// aloud, so anything longer is a mistake in the caller, not a real sentence.
export const maxSentenceLength = 2000;
