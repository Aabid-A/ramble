import { describe, expect, it, vi } from "vitest";

import { createSaySpeech, type Run } from "./say";
import { SpeechError } from "./speech";

// Only rm fails here. mkdtemp, writeFile and readFile stay real, so the rest of
// the code runs as it does in production.
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    rm: vi.fn(async () => {
      throw new Error("EBUSY: resource busy or locked");
    }),
  };
});

// Writes the files say and afconvert would have written.
const goodRun: Run = async (file, args) => {
  const { writeFile } = await import("node:fs/promises");
  if (file === "say") await writeFile(args[args.indexOf("-o") + 1], "aiff");
  if (file === "afconvert") await writeFile(args[args.length - 1], "RIFFwav");
};

describe("createSaySpeech cleanup", () => {
  it("returns the audio when removing the temporary folder fails", async () => {
    const audio = await createSaySpeech({ run: goodRun }).speak("Hi");
    expect(audio.mimeType).toBe("audio/wav");
    expect(new TextDecoder().decode(audio.bytes)).toBe("RIFFwav");
  });

  it("keeps the say-failed error when removing the temporary folder also fails", async () => {
    const failingSay: Run = async () => {
      throw new Error("boom");
    };
    const error = await createSaySpeech({ run: failingSay })
      .speak("Hi")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechError);
    expect(error).toMatchObject({ code: "say-failed" });
  });
});
