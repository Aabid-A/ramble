import { describe, expect, it } from "vitest";

import { SpeechError, type Speech } from "@/lib/speech/speech";

import { handleSpeech } from "./handler";

function post(body: unknown) {
  return new Request("http://localhost/api/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const fakeSpeech: Speech = {
  async speak(sentence) {
    return {
      bytes: new TextEncoder().encode(`audio for ${sentence}`),
      mimeType: "audio/wav",
    };
  },
};

describe("handleSpeech", () => {
  it("returns the audio for one sentence as WAV", async () => {
    const response = await handleSpeech(
      post({ sentence: "Hello" }),
      fakeSpeech,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("audio/wav");
    expect(await response.text()).toBe("audio for Hello");
  });

  it("rejects a body without a sentence", async () => {
    const response = await handleSpeech(post({ words: "Hello" }), fakeSpeech);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid-sentence" });
  });

  it("rejects a body that is not JSON", async () => {
    const response = await handleSpeech(post("not json {"), fakeSpeech);
    expect(response.status).toBe(400);
  });

  it("answers an invalid sentence from speech with a 400 and its code", async () => {
    const rejecting: Speech = {
      async speak() {
        throw new SpeechError(
          "invalid-sentence",
          "A sentence must have 1 to 2000 characters.",
        );
      },
    };
    const response = await handleSpeech(post({ sentence: "Hello" }), rejecting);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid-sentence" });
  });

  it("answers an invalid voice from speech with a typed 500", async () => {
    const badVoice: Speech = {
      async speak() {
        throw new SpeechError(
          "invalid-voice",
          "The voice name must not start with '-'. Check the voice in settings.",
        );
      },
    };
    const response = await handleSpeech(post({ sentence: "Hello" }), badVoice);
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "invalid-voice" });
  });

  it("answers a failed say with a typed 500, not a crash", async () => {
    const failing: Speech = {
      async speak() {
        throw new SpeechError("say-failed", "say could not finish.");
      },
    };
    const response = await handleSpeech(post({ sentence: "Hello" }), failing);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "say-failed",
      message: "say could not finish.",
    });
  });
});
