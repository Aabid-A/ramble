import { describe, expect, it } from "vitest";

import {
  TranscriptionError,
  noLiveModel,
  type Transcriber,
  type VocabularyWords,
} from "@/lib/transcription";

import { expectedWords } from "@/app/_components/main/expected";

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
        throw new TranscriptionError("live-off", noLiveModel.message);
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
      error: "live-off",
      message: noLiveModel.message,
    });
  });

  it("answers GET ?live=1 with whether live text is off", async () => {
    const off: Transcriber = {
      ...ok,
      liveOff: async () => noLiveModel,
    };
    const response = await handleTranscribe(
      new Request("http://x/api/transcribe?live=1"),
      off,
      read,
    );
    expect(await response.json()).toEqual({ off: noLiveModel });
  });

  // Enough repos named in the question to take a drafts answer past 40 words.
  const repos = Array.from({ length: 30 }, (_, i) => `repo-${i + 1}`);
  const cases: [string, string[]][] = [
    ["an update", expectedWords({ kind: "update" }, repos)],
    [
      "a reply",
      expectedWords(
        {
          kind: "reply",
          action: {} as never,
          item: {} as never,
          request: {} as never,
        },
        repos,
      ),
    ],
    [
      "a drafts answer",
      expectedWords(
        { kind: "ramble-answer", question: `File for ${repos.join(", ")}?` },
        repos,
      ),
    ],
    ["a retry", expectedWords({ kind: "ramble-answer", failed: true }, repos)],
  ];

  it("covers long lists in the answer kinds that have them", () => {
    expect(cases.find(([k]) => k === "an update")![1].length).toBeGreaterThan(
      40,
    );
    expect(
      cases.find(([k]) => k === "a drafts answer")![1].length,
    ).toBeGreaterThan(40);
  });

  it.each(cases)(
    "hands every expected word of %s to the transcriber",
    async (_kind, words) => {
      const seen: string[][] = [];
      const capture: Transcriber = {
        ...ok,
        transcribeNew: async (_audio, _vocabulary, expected = []) => {
          seen.push([...expected]);
          return result;
        },
        retry: async (_id, _vocabulary, expected = []) => {
          seen.push([...expected]);
          return result;
        },
      };
      const query = `?expect=${encodeURIComponent(words.join(","))}`;
      await handleTranscribe(
        new Request(`http://x/api/transcribe${query}`, {
          method: "POST",
          body: "abc",
        }),
        capture,
        read,
      );
      await handleTranscribe(
        new Request(`http://x/api/transcribe${query}&retry=a`, {
          method: "POST",
        }),
        capture,
        read,
      );
      expect(seen).toHaveLength(2);
      for (const expected of seen) {
        expect(expected).toEqual(words);
      }
    },
  );
});
