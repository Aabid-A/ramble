import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { UPDATE_WORDS } from "@/lib/commands/words";

import {
  TranscriptionError,
  buildPrompt,
  createTranscriber,
  missingModelMessage,
  noLiveModel,
  parseWords,
  type Run,
} from ".";

const vocabulary = {
  seeds: ["ramble", "herdr"],
  corrections: { "her dr": "Herdr" },
  nicknames: { fe: "frontend" },
};

const whisperJson = {
  transcription: [
    { text: " Hello", offsets: { from: 0, to: 400 } },
    { text: ",", offsets: { from: 400, to: 420 } },
    { text: " world", offsets: { from: 500, to: 900 } },
    { text: " [BLANK_AUDIO]", offsets: { from: 900, to: 1000 } },
  ],
};

async function setup(run?: Run) {
  const dir = await mkdtemp(join(tmpdir(), "ramble-test-"));
  const modelPath = join(dir, "model.bin");
  const liveModelPath = join(dir, "live.bin");
  await writeFile(modelPath, "x");
  await writeFile(liveModelPath, "x");
  const calls: { file: string; args: readonly string[] }[] = [];
  const fake: Run =
    run ??
    (async (file, args) => {
      calls.push({ file, args });
      if (file === "whisper-cli") {
        const base = args[args.indexOf("-of") + 1]!;
        await writeFile(`${base}.json`, JSON.stringify(whisperJson));
      }
    });
  const audioDir = join(dir, "audio");
  return {
    calls,
    audioDir,
    transcriber: createTranscriber({
      run: fake,
      audioDir,
      modelPath,
      liveModelPath,
    }),
  };
}

describe("buildPrompt", () => {
  it("puts corrected words and nicknames first and drops repeats", () => {
    const prompt = buildPrompt(vocabulary);
    expect(prompt.indexOf("Herdr")).toBeLessThan(prompt.indexOf("ramble,"));
    expect(prompt).toContain("fe,");
    expect(prompt).toContain("frontend,");
  });

  it("stays under the length cap", () => {
    const seeds = Array.from({ length: 500 }, (_, i) => `word${i}`);
    expect(buildPrompt({ ...vocabulary, seeds }).length).toBeLessThanOrEqual(
      600,
    );
  });
});

describe("answer prompt", () => {
  it("lists the expected words and repo names first", () => {
    const prompt = buildPrompt(vocabulary, ["yes", "no", "ramble-web"]);
    expect(prompt).toContain("The answer is one of:");
    expect(prompt).toContain("The answer is one of: yes, no, ramble-web.");
    expect(prompt.indexOf("ramble-web")).toBeLessThan(prompt.indexOf("Herdr"));
    // the general vocabulary follows, set apart from the answers
    expect(prompt.indexOf("Also:")).toBeLessThan(prompt.indexOf("Herdr"));
  });

  it("fits every update word in the prompt, within the length cap", async () => {
    const prompt = buildPrompt(vocabulary, [...UPDATE_WORDS]);
    expect(prompt.length).toBeLessThanOrEqual(600);
    for (const word of UPDATE_WORDS) {
      expect(prompt.split(/[\s,.:]+/)).toContain(word);
    }
  });

  it("keeps as many whole answers as fit when the list is too long", () => {
    const answers = Array.from({ length: 100 }, (_, i) => `answer${i + 1}`);
    const prompt = buildPrompt(vocabulary, answers);
    expect(prompt.length).toBeLessThanOrEqual(600);
    const listed = prompt.match(/The answer is one of: (.*)\. Also:/)?.[1];
    expect(listed).toBeDefined();
    const kept = listed!.split(", ");
    // whole answers, in order, from the start of the list
    expect(kept).toEqual(answers.slice(0, kept.length));
    // the next one would not have fitted
    const head = "Ramble, GitHub issues and repos. The answer is one of: ";
    const withNext = `${head}${answers.slice(0, kept.length + 1).join(", ")}. Also:`;
    expect(withNext.length).toBeGreaterThan(600);
  });

  it("is passed to whisper when an answer is expected", async () => {
    const { transcriber, calls } = await setup();
    await transcriber.transcribeNew(new Uint8Array([1]), vocabulary, ["drop"]);
    const args = calls[1]!.args;
    expect(args[args.indexOf("--prompt") + 1]).toBe(
      buildPrompt(vocabulary, ["drop"]),
    );
  });
});

describe("padding", () => {
  it("pads recordings shorter than 1.5 s with silence", async () => {
    const { transcriber, calls } = await setup();
    await transcriber.transcribeNew(new Uint8Array([1]), vocabulary);
    const args = calls[0]!.args;
    expect(args[args.indexOf("-af") + 1]).toBe("apad=whole_dur=1.5");
  });
});

describe("parseWords", () => {
  it("joins punctuation to its word and skips markers", () => {
    expect(parseWords(whisperJson)).toEqual([
      { text: "Hello,", startMs: 0, endMs: 420 },
      { text: "world", startMs: 500, endMs: 900 },
    ]);
  });

  it("skips a segment made only of markers, however many", () => {
    expect(
      parseWords({
        transcription: [
          { text: " [a] [b]", offsets: { from: 0, to: 300 } },
          { text: " hi", offsets: { from: 300, to: 600 } },
          { text: " [_BEG_][BLANK_AUDIO]", offsets: { from: 600, to: 900 } },
        ],
      }),
    ).toEqual([{ text: "hi", startMs: 300, endMs: 600 }]);
  });
});

describe("transcriber", () => {
  it("converts to 16 kHz mono WAV, runs whisper with the prompt, returns words", async () => {
    const { transcriber, calls } = await setup();
    const result = await transcriber.transcribeNew(
      new Uint8Array([1, 2, 3]),
      vocabulary,
    );
    expect(result.text).toBe("Hello, world");
    expect(result.words).toHaveLength(2);

    const [ffmpeg, whisper] = calls;
    expect(ffmpeg!.file).toBe("ffmpeg");
    expect(ffmpeg!.args).toEqual(
      expect.arrayContaining(["-ar", "16000", "-ac", "1"]),
    );
    expect(whisper!.file).toBe("whisper-cli");
    const args = whisper!.args;
    expect(args[args.indexOf("-m") + 1]).toMatch(/model\.bin$/);
    expect(args).toEqual(expect.arrayContaining(["-ml", "1", "-sow", "-oj"]));
    expect(args[args.indexOf("--prompt") + 1]).toBe(buildPrompt(vocabulary));
  });

  it("keeps the audio so retry can run it again, and discard removes it", async () => {
    const { transcriber, audioDir, calls } = await setup();
    const first = await transcriber.transcribeNew(
      new Uint8Array([1]),
      vocabulary,
    );
    expect(await readdir(audioDir)).toEqual([first.audioId]);
    const again = await transcriber.retry(first.audioId, vocabulary);
    expect(again.text).toBe("Hello, world");
    expect(calls.filter((c) => c.file === "whisper-cli")).toHaveLength(2);
    await transcriber.discard(first.audioId);
    expect(await readdir(audioDir)).toEqual([]);
    await expect(
      transcriber.retry(first.audioId, vocabulary),
    ).rejects.toMatchObject({ code: "unknown-audio" });
  });

  it("answers a missing whisper-cli with the install message and keeps the audio", async () => {
    const { transcriber, audioDir } = await setup(async (file) => {
      if (file === "whisper-cli") {
        throw Object.assign(new Error("nope"), { code: "ENOENT" });
      }
    });
    const error = await transcriber
      .transcribeNew(new Uint8Array([1]), vocabulary)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TranscriptionError);
    expect((error as TranscriptionError).code).toBe("not-installed");
    expect((error as TranscriptionError).message).toBe(
      "whisper.cpp isn't installed. Run `brew install whisper.cpp`, then reload. Your audio is kept.",
    );
    expect(await readdir(audioDir)).toHaveLength(1);
  });

  it("answers a missing model with its own message and keeps the audio", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ramble-test-"));
    const audioDir = join(dir, "audio");
    const transcriber = createTranscriber({
      run: async () => undefined,
      audioDir,
      modelPath: join(dir, "absent.bin"),
    });
    const error = await transcriber
      .transcribeNew(new Uint8Array([1]), vocabulary)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TranscriptionError);
    expect((error as TranscriptionError).code).toBe("not-installed");
    expect((error as TranscriptionError).message).toBe(missingModelMessage);
    expect(missingModelMessage).toContain("ggml-large-v3-turbo-q5_0.bin");
    expect(missingModelMessage).toContain("~/.ramble/models/");
    expect(missingModelMessage).toContain("then reload");
    expect(await readdir(audioDir)).toHaveLength(1);
  });

  it("rejects empty audio and ids that are not ours", async () => {
    const { transcriber } = await setup();
    await expect(
      transcriber.transcribeNew(new Uint8Array(), vocabulary),
    ).rejects.toMatchObject({ code: "no-audio" });
    await expect(
      transcriber.retry("../../etc/passwd", vocabulary),
    ).rejects.toMatchObject({ code: "unknown-audio" });
  });
});

describe("live text", () => {
  it("transcribes the audio so far with the small model and keeps nothing", async () => {
    const { transcriber, calls, audioDir } = await setup();
    const text = await transcriber.transcribeSoFar(
      new Uint8Array([1, 2]),
      vocabulary,
    );
    expect(text).toBe("Hello, world");
    const whisper = calls.find((c) => c.file === "whisper-cli")!;
    expect(whisper.args[whisper.args.indexOf("-m") + 1]).toMatch(/live\.bin$/);
    expect(whisper.args[whisper.args.indexOf("--prompt") + 1]).toBe(
      buildPrompt(vocabulary),
    );
    await expect(readdir(audioDir)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("says it is off, with the download command, when the small model is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ramble-test-"));
    const calls: string[] = [];
    const transcriber = createTranscriber({
      run: async (file) => void calls.push(file),
      audioDir: join(dir, "audio"),
      liveModelPath: join(dir, "absent.bin"),
    });
    await expect(
      transcriber.transcribeSoFar(new Uint8Array([1]), vocabulary),
    ).rejects.toMatchObject({
      code: "live-off",
      message: noLiveModel.message,
    });
    expect(calls).toEqual([]); // nothing runs: listening goes on as before
    expect(noLiveModel.command).toBe(
      "curl --create-dirs -L -o ~/.ramble/models/ggml-base.en-q5_1.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin",
    );
  });

  it("refuses a second live pass while one runs: the page never sends two", async () => {
    // whisper-cli waits until the test lets it finish; `reached` says it started
    let reached = () => {};
    let finish = () => {};
    const started = () => new Promise<void>((r) => (reached = r));
    const { transcriber } = await setup(async (file, args) => {
      if (file !== "whisper-cli") return;
      const done = new Promise<void>((r) => (finish = r));
      reached();
      await done;
      const base = args[args.indexOf("-of") + 1]!;
      await writeFile(`${base}.json`, JSON.stringify(whisperJson));
    });
    const pass = () =>
      transcriber.transcribeSoFar(new Uint8Array([1]), vocabulary);

    let atWhisper = started();
    const first = pass();
    await atWhisper;
    await expect(pass()).rejects.toMatchObject({ code: "live-busy" });
    finish();
    expect(await first).toBe("Hello, world");

    // once it is done, the next one runs
    atWhisper = started();
    const next = pass();
    await atWhisper;
    finish();
    expect(await next).toBe("Hello, world");
  });

  it("says whether it can run, for the stage panel on open", async () => {
    const { transcriber } = await setup();
    expect(await transcriber.liveOff()).toBeNull();
    const dir = await mkdtemp(join(tmpdir(), "ramble-test-"));
    const off = createTranscriber({ liveModelPath: join(dir, "absent.bin") });
    expect(await off.liveOff()).toEqual(noLiveModel);
  });

  it("names what failed when the small model is there but can't be read", async () => {
    // a path under a plain file: stat fails with ENOTDIR, not "missing"
    const dir = await mkdtemp(join(tmpdir(), "ramble-test-"));
    await writeFile(join(dir, "file"), "x");
    const off = createTranscriber({
      liveModelPath: join(dir, "file", "live.bin"),
    });
    const message =
      "Live text is off: Ramble can't read ~/.ramble/models/ggml-base.en-q5_1.bin (ENOTDIR).";
    expect(await off.liveOff()).toEqual({ message, command: null });
    // a live pass stops live text the same way, under the same code as a missing model
    await expect(
      off.transcribeSoFar(new Uint8Array([1]), vocabulary),
    ).rejects.toMatchObject({ code: "live-off", message });
  });

  it("never says the audio is kept after a failed live pass: it isn't", async () => {
    const failing = (failure: Error) =>
      setup(async (file) => {
        if (file === "whisper-cli") throw failure;
      }).then(({ transcriber }) =>
        transcriber.transcribeSoFar(new Uint8Array([1]), vocabulary),
      );
    await expect(failing(new Error("crashed"))).rejects.toMatchObject({
      code: "whisper-failed",
      message: "whisper.cpp could not finish.",
      audioId: undefined,
    });
    const missing = Object.assign(new Error("spawn whisper-cli ENOENT"), {
      code: "ENOENT",
    });
    await expect(failing(missing)).rejects.toMatchObject({
      code: "not-installed",
      message:
        "whisper.cpp isn't installed. Run `brew install whisper.cpp`, then reload.",
    });
  });

  it("shows nothing for a phrase whisper makes from silence, and drops a cut-off mark", async () => {
    const said = (text: string) =>
      setup(async (file, args) => {
        if (file !== "whisper-cli") return;
        const base = args[args.indexOf("-of") + 1]!;
        const transcription = text
          .split(" ")
          .map((w) => ({ text: ` ${w}`, offsets: { from: 0, to: 1 } }));
        await writeFile(`${base}.json`, JSON.stringify({ transcription }));
      }).then(({ transcriber }) =>
        transcriber.transcribeSoFar(new Uint8Array([1]), vocabulary),
      );
    expect(await said("The end.")).toBe("");
    expect(await said("Thank you.")).toBe("");
    expect(await said("smooth the jon...")).toBe("smooth the jon");
    expect(await said("slow it down at night so-")).toBe(
      "slow it down at night so",
    );
    expect(await said("thank you for the sweep")).toBe(
      "thank you for the sweep",
    );
  });
});
