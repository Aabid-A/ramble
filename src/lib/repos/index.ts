import type { Settings, Store } from "@/lib/store";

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
// gh pages the list itself; this is a ceiling, far above any one owner's repos.
const LIST_LIMIT = "1000";

export type Repo = ListedRepo & {
  /** Has a `factory.json` at its root. */
  factory: boolean;
  /** Repo name parts, README title words and GLOSSARY.md terms. */
  seedWords: string[];
};

export type WatchedRepo = Repo & {
  /** In the owner's focus. Every watched repo is returned; callers narrow by this flag. */
  focused: boolean;
};

/** Watched repos: pushed to in the last 30 days, plus pins, minus mutes. */
function selectWatched(
  repos: ListedRepo[],
  settings: Settings,
  now: Date,
): ListedRepo[] {
  const cutoff = now.getTime() - WATCH_DAYS * 24 * 60 * 60 * 1000;
  const muted = new Set(settings.mutes);
  const pinned = new Set(settings.pins);
  return repos.filter(
    (repo) =>
      !muted.has(repo.name) &&
      (pinned.has(repo.name) || Date.parse(repo.pushedAt) >= cutoff),
  );
}

/** File text at a repo's root, or null when GitHub says it is not there. */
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
    if (error instanceof GhError && error.kind === "not-found") return null;
    throw error;
  }
}

async function describeRepo(gh: Gh, repo: ListedRepo): Promise<Repo> {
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

/**
 * The owner's repos, cached for the session: one listing and one description
 * per repo until `refresh()`. Pins, mutes and focus are applied on each read,
 * so changing them costs no `gh` calls.
 */
export function createRepoCatalog(deps: { gh?: Gh; now?: () => Date } = {}) {
  const gh = deps.gh ?? runGh;
  const now = deps.now ?? (() => new Date());
  let listed: Promise<ListedRepo[]> | null = null;
  const described = new Map<string, Promise<Repo>>();

  function listRepos(): Promise<ListedRepo[]> {
    if (listed) return listed;
    const request = gh([
      "repo",
      "list",
      "--limit",
      LIST_LIMIT,
      "--json",
      "name,owner,description,pushedAt,isArchived",
    ]).then(parseRepoList);
    listed = request;
    // A failure is not cached: the next read tries again.
    request.catch(() => {
      if (listed === request) listed = null;
    });
    return request;
  }

  function describe(repo: ListedRepo): Promise<Repo> {
    let entry = described.get(repo.name);
    if (!entry) {
      const request = describeRepo(gh, repo);
      entry = request;
      described.set(repo.name, request);
      request.catch(() => {
        if (described.get(repo.name) === request) described.delete(repo.name);
      });
    }
    return entry;
  }

  return {
    /** Forgets everything cached; the page calls it on open. */
    refresh(): void {
      listed = null;
      described.clear();
    },
    async watched(settings: Settings): Promise<WatchedRepo[]> {
      const watched = selectWatched(await listRepos(), settings, now());
      const focus = new Set(settings.focus);
      return Promise.all(
        watched.map(async (repo) => ({
          ...(await describe(repo)),
          focused: focus.has(repo.name),
        })),
      );
    },
  };
}

export const repoCatalog = createRepoCatalog();

/** Writes the watched repos' seed words into the vocabulary; corrections and nicknames stay. */
export async function seedVocabulary(
  store: Pick<Store, "readVocabulary" | "writeVocabulary">,
  repos: Repo[],
): Promise<void> {
  const vocabulary = await store.readVocabulary();
  const seeds = [...new Set(repos.flatMap((repo) => repo.seedWords))].sort();
  if (seeds.join("\n") === vocabulary.seeds.join("\n")) return;
  await store.writeVocabulary({ ...vocabulary, seeds });
}
