import { describe, expect, it } from "vitest";

import {
  TranscriptionError,
  noLiveModelMessage,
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
  transcribeSoFar: async () => "hi so far",
  liveOff: async () => null,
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

  it("transcribes the audio so far for live text", async () => {
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe?live=1", {
        method: "POST",
        body: "abc",
      }),
      ok,
      read,
    );
    expect(await response.json()).toEqual({ text: "hi so far" });
  });

  it("says live text is off, with the command, when its model is missing", async () => {
    const missing: Transcriber = {
      ...ok,
      transcribeSoFar: async () => {
        throw new TranscriptionError("no-live-model", noLiveModelMessage);
      },
    };
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe?live=1", {
        method: "POST",
        body: "abc",
      }),
      missing,
      read,
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: "no-live-model",
      message: noLiveModelMessage,
    });
  });

  it("answers GET ?live=1 with whether live text is off", async () => {
    const off: Transcriber = {
      ...ok,
      liveOff: async () => noLiveModelMessage,
    };
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe?live=1"),
      off,
      read,
    );
    expect(await response.json()).toEqual({ off: noLiveModelMessage });
  });
});
