import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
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
      pins: [{ owner: null, name: "radar" }],
      mutes: [{ owner: "acme", name: "old" }],
      focus: [{ owner: null, name: "airmouse" }],
      historyOn: false,
      lastUpdateHeard: "2026-12-18T07:40:00.000Z",
      micChoice: "USB Mic",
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
      pins: [{ owner: null, name: "a" }],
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

  it("gives each read its own arrays, so changing one result never changes the next", async () => {
    const store = createStore(root, {});
    const first = await store.readSettings();
    first.pins.push({ owner: null, name: "radar" });
    first.focus.push({ owner: null, name: "radar" });
    const second = await store.readSettings();
    expect(second.pins).toEqual([]);
    expect(second.focus).toEqual([]);
    expect(defaultSettings.pins).toEqual([]);
    const vocabulary = await store.readVocabulary();
    vocabulary.seeds.push("x");
    expect((await store.readVocabulary()).seeds).toEqual([]);
  });

  it("keeps both of two overlapping vocabulary updates", async () => {
    const store = createStore(root, {});
    const seeding = store.updateVocabulary((v) => ({ ...v, seeds: ["radar"] }));
    const correcting = store.updateVocabulary((v) => ({
      ...v,
      corrections: { heard: "herdr" },
    }));
    await Promise.all([seeding, correcting]);
    expect(await store.readVocabulary()).toEqual({
      seeds: ["radar"],
      corrections: { heard: "herdr" },
      nicknames: {},
    });
  });

  it("does not write when an update returns the same vocabulary", async () => {
    const store = createStore(root, {});
    await store.updateVocabulary((v) => v);
    await expect(stat(root)).rejects.toThrow();
  });

  it("removes its temp file when the write fails", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await rm(join(root, "settings.json"));
    await mkdir(join(root, "settings.json")); // a folder in the way makes rename fail
    await expect(store.writeSettings(defaultSettings)).rejects.toThrow();
    expect(await readdir(root)).toEqual(["settings.json"]);
  });

  it("ends the history folder at mode 700", async () => {
    const dir = await createStore(root, {}).historyDir();
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
  });

  it("drops pins, mutes and focus that aren't a repo name or owner/name", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(
      join(root, "settings.json"),
      JSON.stringify({
        pins: ["radar", "acme/tools", "--branch=x/y", "-x", "a b", "a/b/c", ""],
        mutes: ["--json", "old-cv"],
        focus: ["$(id)", "airmouse"],
      }),
    );
    const settings = await store.readSettings();
    expect(settings.pins).toEqual([
      { owner: null, name: "radar" },
      { owner: "acme", name: "tools" },
    ]);
    expect(settings.mutes).toEqual([{ owner: null, name: "old-cv" }]);
    expect(settings.focus).toEqual([{ owner: null, name: "airmouse" }]);
  });

  it("keeps a pin listed twice once, whatever its case, and writes repos as text", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(
      join(root, "settings.json"),
      JSON.stringify({ pins: ["acme/tools", "Acme/Tools", "radar", "radar"] }),
    );
    const settings = await store.readSettings();
    expect(settings.pins).toHaveLength(2);
    await store.updateSettings((s) => ({ ...s, historyOn: false }));
    expect(
      JSON.parse(await readFile(join(root, "settings.json"), "utf8")).pins,
    ).toEqual(["acme/tools", "radar"]);
  });

  it("keeps both of two overlapping settings updates", async () => {
    const store = createStore(root, {});
    const radar = { owner: null, name: "radar" };
    const old = { owner: null, name: "old" };
    const pinning = store.updateSettings((s) => ({ ...s, pins: [radar] }));
    const muting = store.updateSettings((s) => ({ ...s, mutes: [old] }));
    await Promise.all([pinning, muting]);
    expect(await store.readSettings()).toMatchObject({
      pins: [radar],
      mutes: [old],
    });
  });

  it("leaves a hand-made key file's mode alone", async () => {
    const store = createStore(root, {});
    await store.writeSettings(defaultSettings);
    await writeFile(join(root, "anthropic-key"), "k\n", { mode: 0o640 });
    await chmod(join(root, "anthropic-key"), 0o640);
    await store.readAnthropicKey();
    await store.writeSettings(defaultSettings);
    expect((await stat(join(root, "anthropic-key"))).mode & 0o777).toBe(0o640);
  });
});
