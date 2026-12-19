import type { Settings } from "@/lib/store";

import { GhError, runGh, type Gh } from "./gh";
import {
  glossaryTerms,
  nameParts,
  parseRepoList,
  readmeTitleWords,
  type ListedRepo,
} from "./parse";

export { GhError } from "./gh";

const WATCH_DAYS = 30;

export type Repo = {
  name: string;
  owner: string;
  description: string;
  pushedAt: string;
  /** Has a `factory.json` at its root. */
  factory: boolean;
  /** Repo name parts, README title words and GLOSSARY.md terms. */
  seedWords: string[];
};

/** Watched repos: pushed to in the last 30 days, plus pins, minus mutes; focus narrows to its repos. */
export function selectWatched(
  repos: ListedRepo[],
  settings: Settings,
  now: Date,
): ListedRepo[] {
  const cutoff = now.getTime() - WATCH_DAYS * 24 * 60 * 60 * 1000;
  const muted = new Set(settings.mutes);
  const pinned = new Set(settings.pins);
  const focused = new Set(settings.focus);
  return repos.filter((repo) => {
    if (muted.has(repo.name)) return false;
    if (focused.size > 0) return focused.has(repo.name);
    return pinned.has(repo.name) || Date.parse(repo.pushedAt) >= cutoff;
  });
}

/** File text at a repo's root, or null when it is not there. */
async function rootFile(
  gh: Gh,
  repo: ListedRepo,
  path: string,
): Promise<string | null> {
  try {
    return await gh([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${repo.owner}/${repo.name}/contents/${path}`,
    ]);
  } catch (error) {
    if (error instanceof GhError && error.kind === "failed") return null;
    throw error;
  }
}

export async function describeRepo(gh: Gh, repo: ListedRepo): Promise<Repo> {
  const [factory, readme, glossary] = await Promise.all([
    rootFile(gh, repo, "factory.json"),
    rootFile(gh, repo, "README.md"),
    rootFile(gh, repo, "GLOSSARY.md"),
  ]);
  const seedWords = [
    ...new Set([
      ...nameParts(repo.name),
      ...(readme ? readmeTitleWords(readme) : []),
      ...(glossary ? glossaryTerms(glossary) : []),
    ]),
  ];
  return { ...repo, factory: factory !== null, seedWords };
}

export async function listWatchedRepos(
  settings: Settings,
  deps: { gh?: Gh; now?: Date } = {},
): Promise<Repo[]> {
  const gh = deps.gh ?? runGh;
  const output = await gh([
    "repo",
    "list",
    "--limit",
    "200",
    "--json",
    "name,owner,description,pushedAt,isArchived",
  ]);
  const watched = selectWatched(
    parseRepoList(output),
    settings,
    deps.now ?? new Date(),
  );
  return Promise.all(watched.map((repo) => describeRepo(gh, repo)));
}
