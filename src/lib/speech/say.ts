// The macOS `say` implementation of Speech. `say` writes AIFF; afconvert (also
// part of macOS) turns it into WAV, which every browser plays.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import {
  maxSentenceLength,
  SpeechError,
  type Speech,
  type SpeechAudio,
} from "./speech";

// Runs one program with an argument array. Tests pass a fake in its place.
export type Run = (file: string, args: readonly string[]) => Promise<void>;

const execFileAsync = promisify(execFile);

export const runProgram: Run = async (file, args) => {
  await execFileAsync(file, [...args]);
};

export type SaySettings = {
  // The voice name from settings. Undefined means the system voice.
  voice?: string;
  run?: Run;
};

export function createSaySpeech(settings: SaySettings = {}): Speech {
  const run = settings.run ?? runProgram;

  return {
    async speak(sentence: string): Promise<SpeechAudio> {
      if (sentence.trim() === "" || sentence.length > maxSentenceLength) {
        throw new SpeechError(
          "invalid-sentence",
          `A sentence must have 1 to ${maxSentenceLength} characters.`,
        );
      }

      const dir = await mkdtemp(join(tmpdir(), "ramble-speech-"));
      try {
        const aiff = join(dir, "speech.aiff");
        const wav = join(dir, "speech.wav");
        // "--" ends the options, so a sentence that starts with "-" is still text.
        const voiceArgs = settings.voice ? ["-v", settings.voice] : [];

        await step("say-failed", run, "say", [
          ...voiceArgs,
          "-o",
          aiff,
          "--",
          sentence,
        ]);
        await step("convert-failed", run, "afconvert", [
          "-f",
          "WAVE",
          "-d",
          "LEI16",
          aiff,
          wav,
        ]);

        return {
          bytes: Uint8Array.from(await readFile(wav)),
          mimeType: "audio/wav",
        };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

async function step(
  code: "say-failed" | "convert-failed",
  run: Run,
  file: string,
  args: readonly string[],
) {
  try {
    await run(file, args);
  } catch {
    // The sentence is left out of the message: it is the owner's speech.
    throw new SpeechError(code, `${file} could not finish.`);
  }
}
