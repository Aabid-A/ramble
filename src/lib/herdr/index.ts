// Reads Herdr's agents through `hc`, read only (spec: Decisions → Update).
import { execFile } from "node:child_process";

import { isRecord } from "@/lib/store";

type HerdrStatus = "working" | "blocked" | "error" | "idle" | "done";

const statuses: readonly HerdrStatus[] = [
  "working",
  "blocked",
  "error",
  "idle",
  "done",
];

export type HerdrAgent = {
  /** The folder the agent runs in: a repo checkout or a Herdr worktree. */
  cwd: string;
  status: HerdrStatus;
  /** Herdr's label for the agent's tab, e.g. "dispatch ramble / #23 clean-split-match". */
  where: string;
};

/** `hc` ran but failed or answered in a shape we don't know. */
export class HerdrError extends Error {}

/** Runs `hc` with an argument array; resolves to its stdout, or null when `hc` isn't installed. */
export type Hc = (args: string[]) => Promise<string | null>;

// `hc ls` answers in milliseconds; a hung `hc` must leave the update's 5 s
// budget for GitHub, and then shows as "Couldn't check Herdr."
const HC_TIMEOUT_MS = 1500;

const runHc: Hc = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      "hc",
      args,
      { timeout: HC_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        if ("code" in error && error.code === "ENOENT") return resolve(null);
        reject(
          new HerdrError("Herdr didn't answer.", {
            cause: new Error(stderr.trim().split("\n")[0] || error.message),
          }),
        );
      },
    );
  });

function isStatus(value: unknown): value is HerdrStatus {
  return statuses.some((status) => status === value);
}

/** Parses `hc ls --json`. Terminals with no agent status (shells, dev servers) are left out. */
export function parseAgents(output: string): HerdrAgent[] {
  let raw: unknown;
  try {
    raw = JSON.parse(output);
  } catch (error) {
    throw new HerdrError("Herdr answered in a shape Ramble doesn't know.", {
      cause: error,
    });
  }
  if (!isRecord(raw) || !Array.isArray(raw.terminals)) {
    throw new HerdrError("Herdr answered in a shape Ramble doesn't know.");
  }
  return raw.terminals.flatMap((terminal: unknown) => {
    if (!isRecord(terminal)) return [];
    const { cwd, status, where } = terminal;
    if (typeof cwd !== "string" || !isStatus(status)) return [];
    return [{ cwd, status, where: typeof where === "string" ? where : "" }];
  });
}

/** Herdr's agents; none when `hc` isn't installed. */
export async function listAgents(hc: Hc = runHc): Promise<HerdrAgent[]> {
  const output = await hc(["ls", "--json"]);
  return output === null ? [] : parseAgents(output);
}

/**
 * The repo an agent works in, from its `cwd`: `~/.herdr/worktrees/<repo>/…`,
 * else the deepest folder named like a repo (a checkout or a folder inside one).
 * Names compare without case; null when no repo matches.
 */
export function repoOfCwd(cwd: string, repoNames: string[]): string | null {
  const find = (folder: string) =>
    repoNames.find((name) => name.toLowerCase() === folder.toLowerCase()) ??
    null;
  const parts = cwd.split("/").filter(Boolean);
  const worktrees = parts.findIndex(
    (part, i) => part === ".herdr" && parts[i + 1] === "worktrees",
  );
  if (worktrees >= 0 && parts[worktrees + 2]) {
    return find(parts[worktrees + 2]);
  }
  for (const folder of [...parts].reverse()) {
    const name = find(folder);
    if (name) return name;
  }
  return null;
}
