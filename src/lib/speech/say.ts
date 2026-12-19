// The macOS `say` implementation of Speech. `say` writes AIFF; afconvert (also
// part of macOS) turns it into WAV, which every browser plays.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import {
  SpeechError,
  type Speech,
  type SpeechAudio,
  type SpeechErrorCode,
} from "./speech";

// Runs one program with an argument array. Tests pass a fake in its place.
export type Run = (file: string, args: readonly string[]) => Promise<void>;

// Longest sentence Ramble will render in one call. A sentence is spoken
// aloud, so anything longer is a mistake in the caller, not a real sentence.
const maxSentenceLength = 2000;

// A hung `say` or `afconvert` is killed after this long, so a request cannot stay open.
const commandTimeoutMs = 20_000;

const execFileAsync = promisify(execFile);

export const runProgram: Run = async (file, args) => {
  await execFileAsync(file, [...args], { timeout: commandTimeoutMs });
};

type SaySettings = {
  // The voice name from settings. Undefined means the system voice.
  voice?: string;
  run?: Run;
};

type StepCode = Exclude<SpeechErrorCode, "invalid-sentence" | "invalid-voice">;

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
      // A voice starting with "-" would be read by say as an option, not a name.
      if (settings.voice?.startsWith("-")) {
        throw new SpeechError(
          "invalid-voice",
          "The voice name must not start with '-'. Check the voice in settings.",
        );
      }

      const dir = await wrapStep(
        "say-failed",
        "Could not make a folder for the audio.",
        () => mkdtemp(join(tmpdir(), "ramble-speech-")),
      );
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

        const bytes = await wrapStep(
          "say-failed",
          "Could not read the rendered audio.",
          () => readFile(wav),
        );
        return { bytes: Uint8Array.from(bytes), mimeType: "audio/wav" };
      } finally {
        // Cleanup is best effort: a leftover temp folder must not replace the audio or the error.
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  };
}

async function step(
  code: StepCode,
  run: Run,
  file: string,
  args: readonly string[],
) {
  try {
    await run(file, args);
  } catch (cause) {
    // The sentence is left out of the message: it is the owner's speech.
    if (isMissingProgram(cause)) {
      throw new SpeechError(
        code,
        `${file} was not found. It comes with macOS, so run Ramble on the Mac itself.`,
        { cause },
      );
    }
    throw new SpeechError(
      code,
      `${file} could not finish. Try again; if it keeps failing, run "${file} hello" in Terminal.`,
      { cause },
    );
  }
}

// Turns an unexpected filesystem error into a typed SpeechError, keeping the cause.
async function wrapStep<T>(
  code: StepCode,
  message: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    throw new SpeechError(code, message, { cause });
  }
}

function isMissingProgram(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
