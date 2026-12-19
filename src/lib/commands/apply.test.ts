import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { createStore, type Store } from "../store";
import { applySettingsCommand, isSettingsCommand, parseCommand } from "./index";

const radar = { owner: null, name: "radar" };
const airmouse = { owner: null, name: "airmouse" };
let store: Store;

beforeEach(async () => {
  store = createStore(
    join(await mkdtemp(join(tmpdir(), "ramble-")), ".ramble"),
    {},
  );
});

describe("applySettingsCommand", () => {
  it("watches a repo at once, unmuting it, and says so", async () => {
    await store.updateSettings((s) => ({ ...s, mutes: [radar] }));
    expect(
      await applySettingsCommand({ kind: "watch", repo: radar }, store),
    ).toEqual({
      say: "Watching radar.",
    });
    const settings = await store.readSettings();
    expect(settings.pins).toEqual([radar]);
    expect(settings.mutes).toEqual([]);
  });

  it("mutes a repo, dropping its pin", async () => {
    await applySettingsCommand({ kind: "watch", repo: radar }, store);
    expect(
      await applySettingsCommand({ kind: "unwatch", repo: radar }, store),
    ).toEqual({
      say: "Muted radar.",
    });
    const settings = await store.readSettings();
    expect(settings.pins).toEqual([]);
    expect(settings.mutes).toEqual([radar]);
  });

  it("sets and clears focus", async () => {
    expect(
      await applySettingsCommand(
        { kind: "focus", repos: [airmouse, radar] },
        store,
      ),
    ).toEqual({ say: "Focus on airmouse and radar." });
    expect((await store.readSettings()).focus).toEqual([airmouse, radar]);
    expect(await applySettingsCommand({ kind: "focus-off" }, store)).toEqual({
      say: "Focus off.",
    });
    expect((await store.readSettings()).focus).toEqual([]);
  });

  it("turns history off and on", async () => {
    expect(await applySettingsCommand({ kind: "history-off" }, store)).toEqual({
      say: "History off.",
    });
    expect((await store.readSettings()).historyOn).toBe(false);
    await applySettingsCommand({ kind: "history-on" }, store);
    expect((await store.readSettings()).historyOn).toBe(true);
  });

  it("saves a nickname and a correction to the vocabulary", async () => {
    expect(
      await applySettingsCommand(
        { kind: "nickname", repo: airmouse, nickname: "the hand thing" },
        store,
      ),
    ).toEqual({ say: "Got it: the hand thing means airmouse." });
    expect(
      await applySettingsCommand(
        { kind: "correction", meant: "herdr" },
        store,
        "Heard",
      ),
    ).toEqual({ say: "Got it: heard means herdr." });
    expect(await store.readVocabulary()).toMatchObject({
      nicknames: { "the hand thing": "airmouse" },
      corrections: { heard: "herdr" },
    });
  });

  it("saves nothing for a correction with no misheard word", async () => {
    expect(
      await applySettingsCommand({ kind: "correction", meant: "herdr" }, store),
    ).toEqual({ say: "Which word did I get wrong?" });
    expect((await store.readVocabulary()).corrections).toEqual({});
  });

  it("applies what a transcription parsed to, and a nickname then resolves", async () => {
    const context = {
      repos: [radar, airmouse],
      nicknames: {},
      duringUpdate: false,
    };
    const parsed = parseCommand("call airmouse the hand thing", context);
    if (!isSettingsCommand(parsed)) throw new Error("not a settings command");
    await applySettingsCommand(parsed, store);
    const { nicknames } = await store.readVocabulary();
    expect(
      parseCommand("watch the hand thing", { ...context, nicknames }),
    ).toEqual({
      kind: "watch",
      repo: airmouse,
    });
  });

  it("knows which commands are settings", () => {
    expect(isSettingsCommand({ kind: "focus-off" })).toBe(true);
    expect(isSettingsCommand({ kind: "forget" })).toBe(false);
    expect(isSettingsCommand({ kind: "yes" })).toBe(false);
  });
});
