// The only module that reads or writes ~/.ramble/ (see ARCHITECTURE.md, ADR 0001).
import { randomUUID } from "node:crypto";
import {
  chmod,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export type Settings = {
  /** Repo names added to the watched repos. */
  pins: string[];
  /** Repo names removed from the watched repos. */
  mutes: string[];
  /** Repo names the owner chose to focus on; empty means focus is off. */
  focus: string[];
  historyOn: boolean;
  /** ISO time of the last update heard, or null before the first. */
  lastUpdateHeard: string | null;
};

type Vocabulary = {
  /** Words seeded from the watched repos. */
  seeds: string[];
  /** heard → meant */
  corrections: Record<string, string>;
  /** nickname → repo name */
  nicknames: Record<string, string>;
};

// A repo is `name` or `owner/name`. Anything else, including a leading "-" that
// `gh` would read as a flag, is dropped when settings are read.
const repoName = /^(?!-)[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)?$/;

export const defaultSettings: Settings = {
  pins: [],
  mutes: [],
  focus: [],
  historyOn: true,
  lastUpdateHeard: null,
};

export const defaultVocabulary: Vocabulary = {
  seeds: [],
  corrections: {},
  nicknames: {},
};

/** A file in ~/.ramble/ the owner can fix; the message says how. */
export class StoreError extends Error {}

export type Store = {
  readSettings(): Promise<Settings>;
  writeSettings(settings: Settings): Promise<void>;
  /** Read, change and write the settings as one step, like `updateVocabulary`. */
  updateSettings(change: (current: Settings) => Settings): Promise<void>;
  readVocabulary(): Promise<Vocabulary>;
  writeVocabulary(vocabulary: Vocabulary): Promise<void>;
  /**
   * Read, change and write the vocabulary as one step. Writes to the file run
   * one at a time, so overlapping updates never lose each other. Returning the
   * same object means no change and no write.
   */
  updateVocabulary(change: (current: Vocabulary) => Vocabulary): Promise<void>;
  /** Read once, then kept in memory. `ANTHROPIC_API_KEY` wins over the key file; null when neither is set. */
  readAnthropicKey(): Promise<string | null>;
  /** The history folder, created on first use. */
  historyDir(): Promise<string>;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") out[key] = item;
  }
  return out;
}

function repoNameList(value: unknown): string[] {
  return stringList(value).filter((item) => repoName.test(item));
}

function parseSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return structuredClone(defaultSettings);
  return {
    pins: repoNameList(raw.pins),
    mutes: repoNameList(raw.mutes),
    focus: repoNameList(raw.focus),
    historyOn:
      typeof raw.historyOn === "boolean"
        ? raw.historyOn
        : defaultSettings.historyOn,
    lastUpdateHeard:
      typeof raw.lastUpdateHeard === "string" ? raw.lastUpdateHeard : null,
  };
}

function parseVocabulary(raw: unknown): Vocabulary {
  if (!isRecord(raw)) return structuredClone(defaultVocabulary);
  return {
    seeds: stringList(raw.seeds),
    corrections: stringMap(raw.corrections),
    nicknames: stringMap(raw.nicknames),
  };
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export function createStore(
  root: string = join(homedir(), ".ramble"),
  env: Record<string, string | undefined> = process.env,
): Store {
  async function ensureRoot(): Promise<void> {
    await mkdir(root, { recursive: true, mode: 0o700 });
    await chmod(root, 0o700);
  }

  async function readText(name: string): Promise<string | null> {
    try {
      return await readFile(join(root, name), "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async function readJson(name: string): Promise<unknown> {
    const text = await readText(name);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new StoreError(
        `${join(root, name)} isn't valid JSON. Fix or delete it, then reload.`,
        { cause: error },
      );
    }
  }

  async function writeJson(name: string, value: unknown): Promise<void> {
    await ensureRoot();
    const target = join(root, name);
    const temp = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, {
        mode: 0o600,
      });
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  // One queue per file: the next write starts when the last one has finished.
  const queues = new Map<string, Promise<unknown>>();
  function inQueue<T>(name: string, task: () => Promise<T>): Promise<T> {
    const run = (queues.get(name) ?? Promise.resolve()).then(task);
    queues.set(
      name,
      run.catch(() => undefined),
    );
    return run;
  }

  // Read once and kept; a missing key is looked for again so adding it needs no restart.
  let anthropicKey: string | null = null;

  function update<T>(
    name: string,
    parse: (raw: unknown) => T,
    change: (current: T) => T,
  ): Promise<void> {
    return inQueue(name, async () => {
      const current = parse(await readJson(name));
      const next = change(current);
      if (next !== current) await writeJson(name, next);
    });
  }

  return {
    async readSettings() {
      return parseSettings(await readJson("settings.json"));
    },
    updateSettings: (change) => update("settings.json", parseSettings, change),
    writeSettings: (settings) =>
      inQueue("settings.json", () => writeJson("settings.json", settings)),
    async readVocabulary() {
      return parseVocabulary(await readJson("vocabulary.json"));
    },
    writeVocabulary: (vocabulary) =>
      inQueue("vocabulary.json", () =>
        writeJson("vocabulary.json", vocabulary),
      ),
    updateVocabulary: (change) =>
      update("vocabulary.json", parseVocabulary, change),
    async readAnthropicKey() {
      if (anthropicKey) return anthropicKey;
      const fromEnv = env.ANTHROPIC_API_KEY?.trim();
      const fromFile = (await readText("anthropic-key"))?.trim();
      anthropicKey = fromEnv || fromFile || null;
      return anthropicKey;
    },
    async historyDir() {
      await ensureRoot();
      const dir = join(root, "history");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await chmod(dir, 0o700);
      return dir;
    },
  };
}

export const store: Store = createStore();
