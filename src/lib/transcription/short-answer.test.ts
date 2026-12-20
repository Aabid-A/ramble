// A 0.6 s "yes" through the real ffmpeg and whisper. The clip is checked in:
// espeak-ng's en-us voice, padded to 0.6 s, 16 kHz mono. Runs only where
// whisper-cli, ffmpeg and the speech model are installed; skipped otherwise.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createTranscriber, modelFileName } from ".";

const has = (cmd: string) =>
  spawnSync("which", [cmd], { stdio: "ignore" }).status === 0;
const model = join(homedir(), ".ramble", "models", modelFileName);
const ready = has("whisper-cli") && has("ffmpeg") && existsSync(model);
const clip = join(import.meta.dirname, "fixtures", "yes-0.6s.wav");

describe.skipIf(!ready)("a short spoken answer", () => {
  it("transcribes a 0.6 s 'yes' to \"Yes.\"", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ramble-yes-"));
    const audio = new Uint8Array(await readFile(clip));
    const t = createTranscriber({ audioDir: join(dir, "audio") });
    const result = await t.transcribeNew(
      audio,
      { seeds: [], corrections: {}, nicknames: {} },
      ["yes", "no"],
    );
    expect(result.text).toBe("Yes.");
  }, 120_000);
});
