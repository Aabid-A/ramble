import { describe, expect, it } from "vitest";

import {
  TranscriptionError,
  type Transcriber,
  type VocabularyWords,
} from "@/lib/transcription";

import { handleTranscribe } from "./handler";

const vocabulary: VocabularyWords = {
  seeds: [],
  corrections: {},
  nicknames: {},
};
const result = { audioId: "a", text: "hi", words: [] };
const ok: Transcriber = {
  transcribeNew: async () => result,
  retry: async () => result,
  discard: async () => undefined,
};
const read = async () => vocabulary;

describe("handleTranscribe", () => {
  it("transcribes the posted audio", async () => {
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe", { method: "POST", body: "abc" }),
      ok,
      read,
    );
    expect(await response.json()).toEqual(result);
  });

  it("retries kept audio and drops it on DELETE", async () => {
    const retry = await handleTranscribe(
      new Request("http://x/api/transcribe?retry=a", { method: "POST" }),
      ok,
      read,
    );
    expect(retry.status).toBe(200);
    const drop = await handleTranscribe(
      new Request("http://x/api/transcribe?id=a", { method: "DELETE" }),
      ok,
      read,
    );
    expect(drop.status).toBe(204);
  });

  it("returns the typed error with the audio id", async () => {
    const failing: Transcriber = {
      ...ok,
      transcribeNew: async () => {
        throw new TranscriptionError("not-installed", "msg", { audioId: "a" });
      },
    };
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe", { method: "POST", body: "abc" }),
      failing,
      read,
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "not-installed",
      message: "msg",
      audioId: "a",
    });
  });
});
