// The history: one JSON line per ramble in ~/.ramble/history/, its audio beside
// it as 16 kHz mono Opus, and the goal numbers worked out from both.
import { randomUUID } from "node:crypto";
import {
  appendFile,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runProgram, type Run } from "@/lib/transcription";
import { isRecord, store, type Store } from "@/lib/store";

import { computeStats, type Stats } from "./stats";
import type { DraftRecord, NewRecord, RambleRecord } from "./types";

export type * from "./types";
export { computeStats, windowDays } from "./stats";
export type { GoalNumber, Stats } from "./stats";

const logName = "rambles.jsonl";
const idPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function opusArgs(input: string, output: string): string[] {
  return [
    "-y",
    "-i",
    input,
    "-ar",
    "16000",
    "-ac",
    "1",
    "-c:a",
    "libopus",
    output,
  ];
}

export type History = {
  /**
   * Saves a new ramble and its audio. Returns its id, or null when history is
   * off. A failed audio conversion keeps the line with no audio.
   */
  record(entry: NewRecord, audio: Uint8Array): Promise<string | null>;
  /** Changes one record; unknown ids are ignored. */
  update(
    id: string,
    change: (record: RambleRecord) => RambleRecord,
  ): Promise<void>;
  /** The newest record, or null: for the stage panel and How it works. */
  last(): Promise<RambleRecord | null>;
  /** What Ramble says before "forget that" deletes anything. */
  forgetReadBack(): Promise<string | null>;
  /** Deletes the last ramble's line and audio; false when there is none. */
  forgetLast(): Promise<boolean>;
  stats(now?: Date): Promise<Stats>;
};

function parseRecord(line: string): RambleRecord | null {
  try {
    const value: unknown = JSON.parse(line);
    return isRecord(value) &&
      typeof value.id === "string" &&
      idPattern.test(value.id) &&
      typeof value.at === "string" &&
      Array.isArray(value.drafts) &&
      Array.isArray(value.stages) &&
      isRecord(value.transcription)
      ? (value as unknown as RambleRecord)
      : null;
  } catch {
    return null;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export type HistoryDeps = {
  store: Pick<Store, "historyDir" | "readSettings">;
  run?: Run;
  now?: () => Date;
};

export function createHistory(deps: HistoryDeps): History {
  const run = deps.run ?? runProgram;
  const now = deps.now ?? (() => new Date());

  // Writes to the log run one at a time so updates never lose each other.
  let queue: Promise<unknown> = Promise.resolve();
  function inQueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  }

  async function readAll(): Promise<RambleRecord[]> {
    const path = join(await deps.store.historyDir(), logName);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
    return text
      .split("\n")
      .flatMap((line) => (line.trim() ? [parseRecord(line)] : []))
      .filter((r): r is RambleRecord => r !== null);
  }

  async function writeAll(records: RambleRecord[]): Promise<void> {
    const dir = await deps.store.historyDir();
    const text = records.map((r) => `${JSON.stringify(r)}\n`).join("");
    const target = join(dir, logName);
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, text, { mode: 0o600 });
    await rename(temp, target);
  }

  async function keepAudio(
    id: string,
    audio: Uint8Array,
  ): Promise<string | null> {
    const dir = await deps.store.historyDir();
    const work = await mkdtemp(join(tmpdir(), "ramble-history-"));
    try {
      const input = join(work, "in");
      await writeFile(input, audio);
      const name = `${id}.opus`;
      await run("ffmpeg", opusArgs(input, join(dir, name)));
      return name;
    } catch {
      return null;
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    async record(entry, audio) {
      if (!(await deps.store.readSettings()).historyOn) return null;
      const id = entry.id;
      if (!idPattern.test(id)) return null;
      const name = await keepAudio(id, audio);
      const record: RambleRecord = { ...entry, audio: name, corrections: 0 };
      await inQueue(async () => {
        const dir = await deps.store.historyDir();
        await appendFile(join(dir, logName), `${JSON.stringify(record)}\n`, {
          mode: 0o600,
        });
      });
      return id;
    },
    update(id, change) {
      return inQueue(async () => {
        const records = await readAll();
        const at = records.findIndex((r) => r.id === id);
        if (at < 0) return;
        records[at] = change(records[at]!);
        await writeAll(records);
      });
    },
    async last() {
      return (await readAll()).at(-1) ?? null;
    },
    async forgetReadBack() {
      const record = await this.last();
      if (!record) return null;
      const time = new Date(record.at).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const count = record.drafts.length;
      return `Forget the ramble from ${time}, with ${count} ${count === 1 ? "draft" : "drafts"}, and its audio? Say yes.`;
    },
    forgetLast() {
      return inQueue(async () => {
        const records = await readAll();
        const record = records.pop();
        if (!record) return false;
        await writeAll(records);
        if (record.audio) {
          const dir = await deps.store.historyDir();
          await rm(join(dir, record.audio), { force: true });
        }
        return true;
      });
    },
    async stats(at = now()) {
      return computeStats(await readAll(), at);
    },
  };
}

export const history: History = createHistory({ store });

/**
 * Marks one draft's outcome on a record. `shown` is the draft's place among
 * those still on screen: dropped drafts leave the screen but stay in the record.
 */
export function withDraft(
  record: RambleRecord,
  shown: number,
  change: (draft: DraftRecord) => DraftRecord,
): RambleRecord {
  let seen = -1;
  const drafts = record.drafts.map((draft) => {
    if (draft.status === "dropped") return draft;
    seen += 1;
    return seen === shown ? change(draft) : draft;
  });
  return { ...record, drafts };
}
