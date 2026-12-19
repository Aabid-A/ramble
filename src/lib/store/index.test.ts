import { mkdtemp, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  createStore,
  defaultSettings,
  defaultVocabulary,
  StoreError,
} from "./index";

let root: string;

beforeEach(async () => {
  root = join(await mkdtemp(join(tmpdir(), "ramble-")), ".ramble");
});

describe("store", () => {
  it("returns defaults before anything is saved, without creating the folder", async () => {
    const store = createStore(root, {});
    expect(await store.readSettings()).toEqual(defaultSettings);
    expect(await store.readVocabulary()).toEqual(defaultVocabulary);
    await expect(stat(root)).rejects.toThrow();
  });

  it("creates the folder with mode 700 on first write and round-trips settings", async () => {
    const store = createStore(root, {});
    const settings = {
      pins: ["radar"],
      mutes: ["old"],
      focus: ["airmouse"],
      historyOn: false,
      lastUpdateHeard: "2026-12-18T07:40:00.000Z",
    };
    await store.writeSettings(settings);
    expect(await store.readSettings()).toEqual(settings);
    expect((await stat(root)).mode & 0o777).toBe(0o700);
  });

  it("round-trips the vocabulary", async () => {
    const store = createStore(root, {});
    const vocabulary = {
      seeds: ["herdr"],
      corrections: { heard: "herdr" },
      nicknames: { "the hand thing": "airmouse" },
    };
    await store.writeVocabulary(vocabulary);
    expect(await store.readVocabulary()).toEqual(vocabulary);
  });

  it("ignores malformed fields in a hand-edited file", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(
      join(root, "settings.json"),
      JSON.stringify({ pins: ["a", 3], historyOn: "yes" }),
    );
    expect(await store.readSettings()).toEqual({
      ...defaultSettings,
      pins: ["a"],
    });
  });

  it("lets ANTHROPIC_API_KEY win over the key file", async () => {
    await createStore(root, {}).writeSettings(defaultSettings);
    await writeFile(join(root, "anthropic-key"), "file-key\n");
    expect(await createStore(root, {}).readAnthropicKey()).toBe("file-key");
    expect(
      await createStore(root, {
        ANTHROPIC_API_KEY: "env-key",
      }).readAnthropicKey(),
    ).toBe("env-key");
  });

  it("has no key when neither is set", async () => {
    expect(await createStore(root, {}).readAnthropicKey()).toBeNull();
  });

  it("creates the history folder on demand", async () => {
    const dir = await createStore(root, {}).historyDir();
    expect(dir).toBe(join(root, "history"));
    expect((await stat(dir)).isDirectory()).toBe(true);
  });

  it("keeps files private to the owner, with no temp files left", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await store.writeVocabulary(defaultVocabulary);
    expect((await stat(join(root, "settings.json"))).mode & 0o777).toBe(0o600);
    expect((await stat(join(root, "vocabulary.json"))).mode & 0o777).toBe(
      0o600,
    );
    expect((await readdir(root)).sort()).toEqual([
      "settings.json",
      "vocabulary.json",
    ]);
  });

  it("explains a corrupt settings or vocabulary file instead of crashing", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(join(root, "settings.json"), "{ nope");
    await writeFile(join(root, "vocabulary.json"), "");
    await expect(store.readSettings()).rejects.toThrow(StoreError);
    await expect(store.readSettings()).rejects.toThrow(/Fix or delete it/);
    await expect(store.readVocabulary()).rejects.toThrow(StoreError);
  });

  it("reads the key once and keeps it in memory", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(join(root, "anthropic-key"), "first\n");
    expect(await store.readAnthropicKey()).toBe("first");
    await writeFile(join(root, "anthropic-key"), "second\n");
    expect(await store.readAnthropicKey()).toBe("first");
  });

  it("looks again for a key that was missing", async () => {
    const store = createStore(root, {});
    expect(await store.readAnthropicKey()).toBeNull();
    await store.writeSettings(defaultSettings);
    await writeFile(join(root, "anthropic-key"), "added\n");
    expect(await store.readAnthropicKey()).toBe("added");
  });
});
