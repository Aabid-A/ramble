// Transcription: browser audio in, text with per-word timings out, using
// ffmpeg and whisper.cpp on the Mac (ADR 0002). The audio is kept on disk until
// the ramble is filed or dropped, so "try again" can run it again.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export type TranscriptionErrorCode =
  | "not-installed"
  | "no-audio"
  | "unknown-audio"
  | "convert-failed"
  | "whisper-failed";

export const notInstalledMessage =
  "whisper.cpp isn't installed. Run `brew install whisper.cpp`, then reload. Your audio is kept.";

export const missingModelMessage =
  "The speech model isn't installed: ~/.ramble/models/ggml-large-v3-turbo-q5_0.bin is missing. Run `mkdir -p ~/.ramble/models && curl -L -o ~/.ramble/models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin`, then reload. Your audio is kept.";

export class TranscriptionError extends Error {
  readonly code: TranscriptionErrorCode;
  /** The id of the kept audio, so the page can offer "try again". */
  readonly audioId: string | undefined;

  constructor(
    code: TranscriptionErrorCode,
    message: string,
    options?: { cause?: unknown; audioId?: string },
  ) {
    super(message, options);
    this.name = "TranscriptionError";
    this.code = code;
    this.audioId = options?.audioId;
  }
}

export type Word = { text: string; startMs: number; endMs: number };
export type Transcription = { audioId: string; text: string; words: Word[] };

/** The owner's words that whisper should expect. */
export type VocabularyWords = {
  seeds: string[];
  corrections: Record<string, string>;
  nicknames: Record<string, string>;
};

/** Runs one program with an argument array. Tests pass a fake in its place. */
export type Run = (file: string, args: readonly string[]) => Promise<void>;

// A stuck ffmpeg or whisper-cli is killed after this long.
const commandTimeoutMs = 120_000;
const execFileAsync = promisify(execFile);
export const runProgram: Run = async (file, args) => {
  await execFileAsync(file, [...args], { timeout: commandTimeoutMs });
};

export const modelFileName = "ggml-large-v3-turbo-q5_0.bin";
export const maxAudioBytes = 100 * 1024 * 1024;

// Whisper reads only the last ~224 tokens of a prompt; stay well inside.
const maxPromptChars = 600;

/**
 * The prompt is a bias, not an instruction: words that appear in it become
 * likelier in the output. Corrected words and nicknames come first because the
 * owner has already had to fix them once.
 */
export function buildPrompt(
  vocabulary: VocabularyWords,
  expected: readonly string[] = [],
): string {
  const clean = (list: readonly string[]) => [
    ...new Set(list.map((w) => w.trim()).filter(Boolean)),
  ];
  const answers = clean(expected);
  const answerSet = new Set(answers);
  const vocab = clean([
    ...Object.values(vocabulary.corrections),
    ...Object.keys(vocabulary.nicknames),
    ...Object.values(vocabulary.nicknames),
    ...vocabulary.seeds,
  ]).filter((w) => !answerSet.has(w));
  let prompt = "Ramble, GitHub issues and repos.";
  // the expected answers sit apart from the general vocabulary, which follows them
  if (answers.length > 0) {
    const next = `${prompt} The answer is one of: ${answers.join(", ")}.`;
    if (next.length <= maxPromptChars) prompt = `${next} Also:`;
  }
  for (const word of vocab) {
    const next = `${prompt} ${word},`;
    if (next.length > maxPromptChars) break;
    prompt = next;
  }
  return prompt;
}

/** The whisper-cli arguments. `--prompt` is followed by its value, never a flag. */
export function whisperArgs(
  modelPath: string,
  wavPath: string,
  outputBase: string,
  prompt: string,
): string[] {
  return [
    "-m",
    modelPath,
    "-f",
    wavPath,
    "-l",
    "en",
    "-ml",
    "1", // one word per segment, which gives per-word timings
    "-sow", // split on word, not token
    "-oj",
    "-of",
    outputBase,
    "-np",
    "--prompt",
    prompt,
  ];
}

/** A recording shorter than this is padded with silence: whisper misses very short clips. */
const minAudioSeconds = 1.5;

export function ffmpegArgs(input: string, wavPath: string): string[] {
  const rate = ["-ar", "16000", "-ac", "1"];
  const pad = ["-af", `apad=whole_dur=${minAudioSeconds}`];
  return ["-y", "-i", input, ...rate, ...pad, "-f", "wav", wavPath];
}

type WhisperJson = {
  transcription?: { text?: string; offsets?: { from?: number; to?: number } }[];
};

/** Joins whisper's one-word segments; a piece with no leading space (a comma, "n't") joins the word before. */
export function parseWords(json: unknown): Word[] {
  const segments = (json as WhisperJson | null)?.transcription ?? [];
  const words: Word[] = [];
  for (const segment of segments) {
    const raw = segment.text ?? "";
    const text = raw.trim();
    // Markers such as [BLANK_AUDIO] or [_BEG_] are not speech.
    if (text === "" || /^\[.*\]$/.test(text)) continue;
    const startMs = segment.offsets?.from ?? 0;
    const endMs = segment.offsets?.to ?? startMs;
    const previous = words[words.length - 1];
    if (previous && !raw.startsWith(" ")) {
      previous.text += text;
      previous.endMs = endMs;
    } else {
      words.push({ text, startMs, endMs });
    }
  }
  return words;
}

type Settings = {
  run?: Run;
  /** Where kept audio lives. */
  audioDir?: string;
  modelPath?: string;
};

export type Transcriber = {
  /** Keeps the audio, then transcribes it. */
  transcribeNew(
    audio: Uint8Array,
    vocabulary: VocabularyWords,
    expected?: readonly string[],
  ): Promise<Transcription>;
  /** Transcribes kept audio again ("try again"). */
  retry(
    audioId: string,
    vocabulary: VocabularyWords,
    expected?: readonly string[],
  ): Promise<Transcription>;
  /** Deletes the kept audio once the ramble is filed or dropped. */
  discard(audioId: string): Promise<void>;
};

const audioIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function createTranscriber(settings: Settings = {}): Transcriber {
  const run = settings.run ?? runProgram;
  const audioDir = settings.audioDir ?? join(tmpdir(), "ramble-audio");
  const modelPath =
    settings.modelPath ?? join(homedir(), ".ramble", "models", modelFileName);

  const pathOf = (id: string) => join(audioDir, id);

  async function keptPath(id: string): Promise<string> {
    if (!audioIdPattern.test(id)) {
      throw new TranscriptionError(
        "unknown-audio",
        "No kept audio has that id.",
      );
    }
    try {
      await stat(pathOf(id));
    } catch {
      throw new TranscriptionError(
        "unknown-audio",
        "That audio is no longer kept. Record the ramble again.",
      );
    }
    return pathOf(id);
  }

  async function transcribeFile(
    id: string,
    vocabulary: VocabularyWords,
    expected: readonly string[],
  ): Promise<Transcription> {
    const input = pathOf(id);
    const work = await mkdtemp(join(tmpdir(), "ramble-whisper-"));
    try {
      const wav = join(work, "audio.wav");
      try {
        await run("ffmpeg", ffmpegArgs(input, wav));
      } catch (cause) {
        if (isMissing(cause)) {
          throw new TranscriptionError(
            "convert-failed",
            "ffmpeg isn't installed. Run `brew install ffmpeg`, then reload. Your audio is kept.",
            { cause, audioId: id },
          );
        }
        throw new TranscriptionError(
          "convert-failed",
          "ffmpeg could not read the recording. Your audio is kept; try again.",
          { cause, audioId: id },
        );
      }

      try {
        await stat(modelPath);
      } catch (cause) {
        throw new TranscriptionError("not-installed", missingModelMessage, {
          cause,
          audioId: id,
        });
      }

      const base = join(work, "out");
      try {
        await run(
          "whisper-cli",
          whisperArgs(modelPath, wav, base, buildPrompt(vocabulary, expected)),
        );
      } catch (cause) {
        if (isMissing(cause)) {
          throw new TranscriptionError("not-installed", notInstalledMessage, {
            cause,
            audioId: id,
          });
        }
        throw new TranscriptionError(
          "whisper-failed",
          "whisper.cpp could not finish. Your audio is kept; try again.",
          { cause, audioId: id },
        );
      }

      let words: Word[];
      try {
        words = parseWords(JSON.parse(await readFile(`${base}.json`, "utf8")));
      } catch (cause) {
        throw new TranscriptionError(
          "whisper-failed",
          "whisper.cpp gave no readable result. Your audio is kept; try again.",
          { cause, audioId: id },
        );
      }
      return {
        audioId: id,
        text: words.map((w) => w.text).join(" "),
        words,
      };
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    async transcribeNew(audio, vocabulary, expected = []) {
      if (audio.byteLength === 0) {
        throw new TranscriptionError("no-audio", "The recording was empty.");
      }
      const id = randomUUID();
      await mkdir(audioDir, { recursive: true });
      await writeFile(pathOf(id), audio);
      return transcribeFile(id, vocabulary, expected);
    },
    async retry(audioId, vocabulary, expected = []) {
      await keptPath(audioId);
      return transcribeFile(audioId, vocabulary, expected);
    },
    async discard(audioId) {
      if (!audioIdPattern.test(audioId)) return;
      await rm(pathOf(audioId), { force: true });
    },
  };
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
