// The only module that reads or writes ~/.ramble/ (see ARCHITECTURE.md, ADR 0001).
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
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

export type Vocabulary = {
  /** Words seeded from the watched repos. */
  seeds: string[];
  /** heard → meant */
  corrections: Record<string, string>;
  /** nickname → repo name */
  nicknames: Record<string, string>;
};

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

export type Store = {
  readSettings(): Promise<Settings>;
  writeSettings(settings: Settings): Promise<void>;
  readVocabulary(): Promise<Vocabulary>;
  writeVocabulary(vocabulary: Vocabulary): Promise<void>;
  /** `ANTHROPIC_API_KEY` wins over the key file; null when neither is set. */
  readAnthropicKey(): Promise<string | null>;
  /** The history folder, created on first use. */
  historyDir(): Promise<string>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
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

export function parseSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...defaultSettings };
  return {
    pins: stringList(raw.pins),
    mutes: stringList(raw.mutes),
    focus: stringList(raw.focus),
    historyOn:
      typeof raw.historyOn === "boolean"
        ? raw.historyOn
        : defaultSettings.historyOn,
    lastUpdateHeard:
      typeof raw.lastUpdateHeard === "string" ? raw.lastUpdateHeard : null,
  };
}

export function parseVocabulary(raw: unknown): Vocabulary {
  if (!isRecord(raw)) return { ...defaultVocabulary };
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
    return text === null ? null : JSON.parse(text);
  }

  async function writeJson(name: string, value: unknown): Promise<void> {
    await ensureRoot();
    const target = join(root, name);
    const temp = `${target}.tmp`;
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temp, target);
  }

  return {
    async readSettings() {
      return parseSettings(await readJson("settings.json"));
    },
    writeSettings: (settings) => writeJson("settings.json", settings),
    async readVocabulary() {
      return parseVocabulary(await readJson("vocabulary.json"));
    },
    writeVocabulary: (vocabulary) => writeJson("vocabulary.json", vocabulary),
    async readAnthropicKey() {
      const fromEnv = env.ANTHROPIC_API_KEY?.trim();
      if (fromEnv) return fromEnv;
      const fromFile = (await readText("anthropic-key"))?.trim();
      return fromFile ? fromFile : null;
    },
    async historyDir() {
      await ensureRoot();
      const dir = join(root, "history");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      return dir;
    },
  };
}

export const store: Store = createStore();
