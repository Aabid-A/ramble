// The speech interface. The rest of Ramble talks to this, never to `say`, so a
// neural voice can replace the implementation later without touching callers.

export type SpeechErrorCode =
  "invalid-sentence" | "invalid-voice" | "say-failed" | "convert-failed";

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
