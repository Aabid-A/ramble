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

import { withoutMarkers } from "./markers";

export type TranscriptionErrorCode =
  | "not-installed"
  | "no-audio"
  | "unknown-audio"
  | "convert-failed"
  | "whisper-failed"
  | "live-off" // the small model is missing or can't be read
  | "live-busy";

const whisperMissing =
  "whisper.cpp isn't installed. Run `brew install whisper.cpp`, then reload.";
export const notInstalledMessage = `${whisperMissing} Your audio is kept.`;

export const missingModelMessage =
  "The speech model isn't installed: ~/.ramble/models/ggml-large-v3-turbo-q5_0.bin is missing. Run `mkdir -p ~/.ramble/models && curl -L -o ~/.ramble/models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin`, then reload. Your audio is kept.";

const liveModelFileName = "ggml-base.en-q5_1.bin";

/** Why live text is off; `command` turns it on, when one can. */
export type LiveOff = { message: string; command: string | null };

export const noLiveModel: LiveOff = {
  message: `Live text is off: ~/.ramble/models/${liveModelFileName} is missing. To turn it on, run:`,
  command: `curl --create-dirs -L -o ~/.ramble/models/${liveModelFileName} https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${liveModelFileName}`,
};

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
  // the expected answers sit apart from the general vocabulary, which follows them;
  // each one is added while it still fits, so a long list keeps as many as it can
  if (answers.length > 0) {
    let listed = `${prompt} The answer is one of:`;
    let added = false;
    for (const word of answers) {
      const next = `${listed}${added ? "," : ""} ${word}`;
      if (next.length + ". Also:".length > maxPromptChars) break;
      listed = next;
      added = true;
    }
    if (added) prompt = `${listed}. Also:`;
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
    if (withoutMarkers(text) === "") continue;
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
  /** The small model live text uses. */
  liveModelPath?: string;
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
  /**
   * Live text: transcribes the audio so far with the small, fast model and keeps
   * nothing. Throws `live-off` when that model is missing or can't be read.
   */
  transcribeSoFar(
    audio: Uint8Array,
    vocabulary: VocabularyWords,
  ): Promise<string>;
  /** Why live text is off; null when it can run. */
  liveOff(): Promise<LiveOff | null>;
};

const audioIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function createTranscriber(settings: Settings = {}): Transcriber {
  const run = settings.run ?? runProgram;
  const audioDir = settings.audioDir ?? join(tmpdir(), "ramble-audio");
  const models = join(homedir(), ".ramble", "models");
  const modelPath = settings.modelPath ?? join(models, modelFileName);
  const liveModelPath =
    settings.liveModelPath ?? join(models, liveModelFileName);

  const pathOf = (id: string) => join(audioDir, id);
  /** One live pass at a time: the page never sends two, so a second is refused. */
  let livePass = false;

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

  /**
   * Converts `input` and runs whisper-cli on it; its files go in `work`. `id` is the
   * kept audio of a final pass; a live pass keeps nothing, so its messages say so.
   */
  async function wordsOf(
    input: string,
    work: string,
    pass: { live: true } | { live: false; id: string },
    prompt: string,
  ): Promise<Word[]> {
    const id = pass.live ? undefined : pass.id;
    /** What to say about the audio after a failure: only a final pass keeps it. */
    const kept = (next: string) => (id === undefined ? "" : ` ${next}`);
    const fail = (
      code: TranscriptionErrorCode,
      message: string,
      cause: unknown,
    ) => new TranscriptionError(code, message, { cause, audioId: id });

    const wav = join(work, "audio.wav");
    try {
      await run("ffmpeg", ffmpegArgs(input, wav));
    } catch (cause) {
      throw isMissing(cause)
        ? fail(
            "convert-failed",
            `ffmpeg isn't installed. Run \`brew install ffmpeg\`, then reload.${kept("Your audio is kept.")}`,
            cause,
          )
        : fail(
            "convert-failed",
            `ffmpeg could not read the recording.${kept("Your audio is kept; try again.")}`,
            cause,
          );
    }

    const model = pass.live ? liveModelPath : modelPath;
    try {
      await stat(model);
    } catch (cause) {
      if (!pass.live) throw fail("not-installed", missingModelMessage, cause);
      const off = await liveOff();
      throw fail("live-off", (off ?? noLiveModel).message, cause);
    }

    const base = join(work, "out");
    try {
      await run("whisper-cli", whisperArgs(model, wav, base, prompt));
    } catch (cause) {
      throw isMissing(cause)
        ? fail(
            "not-installed",
            `${whisperMissing}${kept("Your audio is kept.")}`,
            cause,
          )
        : fail(
            "whisper-failed",
            `whisper.cpp could not finish.${kept("Your audio is kept; try again.")}`,
            cause,
          );
    }

    try {
      return parseWords(JSON.parse(await readFile(`${base}.json`, "utf8")));
    } catch (cause) {
      throw fail(
        "whisper-failed",
        `whisper.cpp gave no readable result.${kept("Your audio is kept; try again.")}`,
        cause,
      );
    }
  }

  /** Off when the small model is missing, or can't be read for another reason. */
  async function liveOff(): Promise<LiveOff | null> {
    try {
      await stat(liveModelPath);
      return null;
    } catch (error) {
      if (isMissing(error)) return noLiveModel;
      const code =
        error instanceof Error && "code" in error
          ? String(error.code)
          : "unknown";
      return {
        message: `Live text is off: Ramble can't read ~/.ramble/models/${liveModelFileName} (${code}).`,
        command: null,
      };
    }
  }

  /** A folder for one run's files, removed after `job` finishes. */
  async function inWorkFolder<T>(job: (work: string) => Promise<T>) {
    const work = await mkdtemp(join(tmpdir(), "ramble-whisper-"));
    try {
      return await job(work);
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async function transcribeFile(
    id: string,
    vocabulary: VocabularyWords,
    expected: readonly string[],
  ): Promise<Transcription> {
    const prompt = buildPrompt(vocabulary, expected);
    const words = await inWorkFolder((work) =>
      wordsOf(pathOf(id), work, { live: false, id }, prompt),
    );
    return { audioId: id, text: textOf(words), words };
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
    async transcribeSoFar(audio, vocabulary) {
      const off = await liveOff();
      if (off !== null) throw new TranscriptionError("live-off", off.message);
      if (livePass) {
        throw new TranscriptionError(
          "live-busy",
          "A live text pass is already running.",
        );
      }
      if (audio.byteLength === 0) return "";
      livePass = true;
      try {
        const prompt = buildPrompt(vocabulary);
        return await inWorkFolder(async (work) => {
          const input = join(work, "so-far");
          await writeFile(input, audio);
          return liveTextOf(await wordsOf(input, work, { live: true }, prompt));
        });
      } finally {
        livePass = false;
      }
    },
    liveOff,
  };
}

const textOf = (words: readonly Word[]) => words.map((w) => w.text).join(" ");

/** What whisper makes of near silence or a clip cut short; live text shows none of them. */
const silencePhrases = new Set([
  "the end",
  "thank you",
  "thanks for watching",
  "you",
  "bye",
]);

/** A live pass's words, minus a phrase made from silence and the mark of a cut-off word. */
function liveTextOf(words: readonly Word[]): string {
  const text = textOf(words).replace(/(\.\.\.|…|-)$/, "");
  const said = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim();
  return silencePhrases.has(said) ? "" : text;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
