// A 0.6 s "yes" through the real ffmpeg and whisper. Runs only where both and the
// speech model are installed (and `say` can make the clip); in CI it is skipped.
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
const ready =
  has("whisper-cli") && has("ffmpeg") && has("say") && existsSync(model);

describe.skipIf(!ready)("a short spoken answer", () => {
  it("hears a 0.6 s 'yes'", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ramble-yes-"));
    const raw = join(dir, "yes.aiff");
    const clip = join(dir, "yes.wav");
    spawnSync("say", ["-o", raw, "yes"]);
    spawnSync("ffmpeg", ["-y", "-i", raw, "-t", "0.6", clip]);
    const audio = new Uint8Array(await readFile(clip));
    const t = createTranscriber({ audioDir: join(dir, "audio") });
    const result = await t.transcribeNew(
      audio,
      { seeds: [], corrections: {}, nicknames: {} },
      ["yes", "no"],
    );
    expect(result.text.toLowerCase()).toContain("yes");
  }, 60_000);
});
