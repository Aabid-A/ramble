import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createStore } from "@/lib/store";

import { computeStats, createHistory, withDraft } from "./index";
import type { DraftRecord, NewRecord, RambleRecord } from "./types";

const now = new Date("2026-06-30T12:00:00Z");
const daysAgo = (n: number) =>
  new Date(now.getTime() - n * 86_400_000).toISOString();

const draft = (over: Partial<DraftRecord> = {}): DraftRecord => ({
  title: "t",
  pickedRepo: "me/a",
  repo: "me/a",
  repoChanged: false,
  redos: 0,
  segments: 1,
  status: "filed",
  ...over,
});

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function rec(over: Partial<RambleRecord> = {}): RambleRecord {
  return {
    id: id(),
    at: daysAgo(1),
    audio: null,
    transcription: { text: "x", ms: 2000 },
    stages: [{ stage: "cleaning", output: "x", ms: 10 }],
    drafting: { ms: 3000, tokens: { input: 900, output: 300 } },
    drafts: [draft()],
    corrections: 0,
    catchUpMs: 3000,
    ...over,
  };
}

describe("computeStats", () => {
  it("works out the five goal numbers over the last 30 days", () => {
    const stats = computeStats(
      [
        rec({
          drafts: [
            draft({ segments: 3 }),
            draft({ segments: 1, repoChanged: true }),
            draft({ redos: 1 }),
            draft({ status: "dropped" }),
            draft({ status: "pending" }),
          ],
          catchUpMs: 4000,
          drafting: { ms: 4000, tokens: { input: 1000, output: 400 } },
        }),
        rec({
          catchUpMs: 6000,
          transcription: { text: "x", ms: 1000 },
          drafting: { ms: 1000, tokens: { input: 300, output: 100 } },
        }),
        rec({ at: daysAgo(40), catchUpMs: 99_000 }),
      ],
      now,
    );
    expect(stats.rambles).toBe(2);
    // Filed segments: 3 + 1 + 1 + 1 = 6; the owner changed the repo for 1.
    expect(stats.rightRepo).toMatchObject({ n: 6, met: false });
    expect(stats.rightRepo.value).toBeCloseTo(83.33, 1);
    // Settled drafts: 3 filed and 1 dropped in the first ramble, 1 filed in the second; 3 filed with no redo.
    expect(stats.rightDraft.n).toBe(5);
    expect(stats.rightDraft.value).toBe(60);
    expect(stats.catchUp).toMatchObject({ value: 5, n: 2, met: false });
    // Stop to drafts: 6.01 s and 2.01 s.
    expect(stats.rambleToDrafts.value).toBeCloseTo((6.01 + 2.01) / 2, 5);
    expect(stats.rambleToDrafts.met).toBe(true);
    expect(stats.fewTokens).toMatchObject({ value: 900, met: true });
  });

  it("has no value when there is no data", () => {
    const stats = computeStats([], now);
    expect(stats.rightRepo).toMatchObject({ value: null, met: null, n: 0 });
    expect(stats.fewTokens.value).toBeNull();
  });

  it("does not count a draft the model left to the owner as right", () => {
    const stats = computeStats(
      [rec({ drafts: [draft({ pickedRepo: null, repoChanged: true })] })],
      now,
    );
    expect(stats.rightRepo.value).toBe(0);
  });
});

describe("history on disk", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "ramble-history-test-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const fakeRun = async (_file: string, args: readonly string[]) => {
    await writeFile(args.at(-1)!, "opus");
  };
  const entry = (): NewRecord => {
    const { audio: _a, corrections: _c, ...rest } = rec();
    return rest;
  };

  it("appends a line and its Opus audio, and reads the last back", async () => {
    const store = createStore(root, {});
    const calls: string[][] = [];
    const history = createHistory({
      store,
      run: async (f, a) => {
        calls.push([f, ...a]);
        await fakeRun(f, a);
      },
      now: () => now,
    });
    const a = await history.record(entry(), new Uint8Array([1]));
    const b = await history.record(entry(), new Uint8Array([1]));
    expect(a).not.toBeNull();
    const dir = await store.historyDir();
    const lines = (await readFile(join(dir, "rambles.jsonl"), "utf8"))
      .trim()
      .split("\n");
    expect(lines).toHaveLength(2);
    expect(calls[0]).toEqual(
      expect.arrayContaining(["ffmpeg", "-ar", "16000", "-ac", "1", "libopus"]),
    );
    expect((await history.last())?.id).toBe(b);
    expect((await history.last())?.audio).toBe(`${b}.opus`);
  });

  it("records nothing while history is off", async () => {
    const store = createStore(root, {});
    await store.updateSettings((s) => ({ ...s, historyOn: false }));
    const history = createHistory({ store, run: fakeRun });
    expect(await history.record(entry(), new Uint8Array([1]))).toBeNull();
    expect(await history.last()).toBeNull();
  });

  it("keeps the line when the audio cannot be converted", async () => {
    const history = createHistory({
      store: createStore(root, {}),
      run: async () => {
        throw new Error("no ffmpeg");
      },
    });
    await history.record(entry(), new Uint8Array([1]));
    expect((await history.last())?.audio).toBeNull();
  });

  it("updates one record's draft outcome", async () => {
    const history = createHistory({
      store: createStore(root, {}),
      run: fakeRun,
    });
    const e = {
      ...entry(),
      drafts: [draft({ status: "pending" }), draft({ status: "pending" })],
    };
    const rid = (await history.record(e, new Uint8Array([1])))!;
    await history.update(rid, (r) =>
      withDraft(r, 0, (d) => ({ ...d, status: "dropped" })),
    );
    await history.update(rid, (r) =>
      withDraft(r, 0, (d) => ({ ...d, status: "filed", redos: 1 })),
    );
    const last = await history.last();
    expect(last?.drafts.map((d) => d.status)).toEqual(["dropped", "filed"]);
    expect(last?.drafts[1]?.redos).toBe(1);
  });

  it("reads back, then forgets the last ramble's line and audio", async () => {
    const store = createStore(root, {});
    const history = createHistory({ store, run: fakeRun });
    const first = (await history.record(entry(), new Uint8Array([1])))!;
    const second = (await history.record(entry(), new Uint8Array([1])))!;
    expect(await history.forgetReadBack()).toMatch(
      /^Forget the ramble from \d\d:\d\d, with 1 draft, and its audio\? Say yes\.$/,
    );
    expect(await history.forgetLast()).toBe(true);
    const dir = await store.historyDir();
    expect((await readdir(dir)).sort()).toEqual([
      `${first}.opus`,
      "rambles.jsonl",
    ]);
    expect((await history.last())?.id).toBe(first);
    expect(second).not.toBe(first);
    await history.forgetLast();
    expect(await readdir(dir)).toEqual(["rambles.jsonl"]);
    expect(await history.forgetLast()).toBe(false);
    expect(await history.forgetReadBack()).toBeNull();
  });
});
