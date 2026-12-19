import { writeFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { createSaySpeech, type Run } from "./say";
import { SpeechError } from "./speech";

// A fake runner that records each call and writes the files `say` and
// afconvert would have written, so the rest of the code runs unchanged.
function fakeRun(options: { failOn?: string } = {}) {
  const calls: { file: string; args: readonly string[] }[] = [];
  const run: Run = async (file, args) => {
    calls.push({ file, args });
    if (file === options.failOn) throw new Error("boom");
    if (file === "say") await writeFile(args[args.indexOf("-o") + 1], "aiff");
    if (file === "afconvert") await writeFile(args[args.length - 1], "RIFFwav");
  };
  return { run, calls };
}

describe("createSaySpeech", () => {
  it("passes the sentence as one argument, never through a shell", async () => {
    const { run, calls } = fakeRun();
    const speech = createSaySpeech({ run });

    await speech.speak("Hello; rm -rf ~ $HOME");

    const say = calls.find((c) => c.file === "say");
    expect(say?.args.slice(-2)).toEqual(["--", "Hello; rm -rf ~ $HOME"]);
    expect(calls.every((c) => !c.file.includes(" "))).toBe(true);
  });

  it("uses the system voice when no voice is set", async () => {
    const { run, calls } = fakeRun();
    await createSaySpeech({ run }).speak("Hi");
    expect(calls.find((c) => c.file === "say")?.args).not.toContain("-v");
  });

  it("passes the voice from settings", async () => {
    const { run, calls } = fakeRun();
    await createSaySpeech({ run, voice: "Samantha" }).speak("Hi");
    expect(calls.find((c) => c.file === "say")?.args.slice(0, 2)).toEqual([
      "-v",
      "Samantha",
    ]);
  });

  it("returns WAV bytes the browser can play", async () => {
    const { run } = fakeRun();
    const audio = await createSaySpeech({ run }).speak("Hi");
    expect(audio.mimeType).toBe("audio/wav");
    expect(new TextDecoder().decode(audio.bytes)).toBe("RIFFwav");
  });

  it("returns a typed error when say fails, not a crash", async () => {
    const { run } = fakeRun({ failOn: "say" });
    const error = await createSaySpeech({ run })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechError);
    expect(error).toMatchObject({ code: "say-failed" });
  });

  it("returns a typed error when the conversion fails", async () => {
    const { run } = fakeRun({ failOn: "afconvert" });
    const error = await createSaySpeech({ run })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "convert-failed" });
  });

  it("keeps the original error as the cause and names a missing program", async () => {
    const missing = Object.assign(new Error("spawn say ENOENT"), {
      code: "ENOENT",
    });
    const run: Run = async () => {
      throw missing;
    };
    const error = await createSaySpeech({ run })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "say-failed", cause: missing });
    expect((error as Error).message).toMatch(
      /was not found.*run Ramble on the Mac/,
    );
  });

  it("gives a failing program a message with a next step", async () => {
    const { run } = fakeRun({ failOn: "say" });
    const error = await createSaySpeech({ run })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect((error as Error).message).toMatch(
      /could not finish.*run "say hello"/,
    );
  });

  it("rejects a voice name that starts with a dash, before running say", async () => {
    const { run, calls } = fakeRun();
    const error = await createSaySpeech({ run, voice: "-x" })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "invalid-voice" });
    expect(calls).toHaveLength(0);
  });

  it("wraps a converted file that cannot be read as convert-failed, keeping the cause", async () => {
    // This run writes nothing, so reading the WAV fails.
    const run: Run = async () => {};
    const error = await createSaySpeech({ run })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "convert-failed",
      cause: expect.any(Error),
    });
  });

  it("rejects an empty or over-long sentence before running anything", async () => {
    const { run, calls } = fakeRun();
    const speech = createSaySpeech({ run });
    await expect(speech.speak("   ")).rejects.toMatchObject({
      code: "invalid-sentence",
    });
    await expect(speech.speak("a".repeat(2001))).rejects.toMatchObject({
      code: "invalid-sentence",
    });
    expect(calls).toHaveLength(0);
  });
});
