import type { Settings, Store } from "@/lib/store";

import { GhError, runGh, type Gh } from "./gh";
import {
  glossaryTerms,
  nameParts,
  parseRepoList,
  parseRepoView,
  readmeTitleWords,
  type ListedRepo,
} from "./parse";

export { GhError } from "./gh";

const WATCH_DAYS = 30;
// gh pages the list itself; this is a ceiling, far above any one owner's repos.
const LIST_LIMIT = "1000";
const REPO_FIELDS = "name,owner,description,pushedAt,isArchived";

type Repo = ListedRepo & {
  /** Has a `factory.json` at its root. */
  factory: boolean;
  /** Repo name parts, README title words and GLOSSARY.md terms. */
  seedWords: string[];
  /** "Couldn't check radar" when GitHub failed for this repo alone; null otherwise. */
  checkError: string | null;
};

type WatchedRepo = Repo & {
  /** In the owner's focus. Every watched repo is returned; callers narrow by this flag. */
  focused: boolean;
};

/** A setting names a repo as `name` or, for another owner's, `owner/name`. */
function names(repo: ListedRepo, set: Set<string>): boolean {
  return set.has(repo.name) || set.has(`${repo.owner}/${repo.name}`);
}

/**
 * Watched repos: pushed to in the last 30 days (archived ones aside), plus
 * pins, minus mutes. A pin keeps an archived repo watched.
 */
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
      !names(repo, muted) &&
      (names(repo, pinned) ||
        (!repo.archived && Date.parse(repo.pushedAt) >= cutoff)),
  );
}

/** File text from a repo, or null when GitHub says it is not there. */
async function repoFile(gh: Gh, endpoint: string): Promise<string | null> {
  try {
    return await gh([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      endpoint,
    ]);
  } catch (error) {
    if (error instanceof GhError && error.kind === "not-found") return null;
    throw error;
  }
}

async function describeRepo(gh: Gh, repo: ListedRepo): Promise<Repo> {
  const base = `repos/${repo.owner}/${repo.name}`;
  const [factory, readme, glossary] = await Promise.all([
    repoFile(gh, `${base}/contents/factory.json`),
    repoFile(gh, `${base}/readme`), // any of README.md, readme.md, README, README.rst
    repoFile(gh, `${base}/contents/GLOSSARY.md`),
  ]);
  const seedWords = [
    ...new Set([
      ...nameParts(repo.name),
      ...(readme ? readmeTitleWords(readme) : []),
      ...(glossary ? glossaryTerms(glossary) : []),
    ]),
  ];
  return { ...repo, factory: factory !== null, seedWords, checkError: null };
}

/** A failure that belongs to one repo, not to `gh` itself. */
function isRepoFailure(error: unknown): boolean {
  return (
    error instanceof GhError &&
    (error.kind === "failed" || error.kind === "not-found")
  );
}

function failedRepo(repo: ListedRepo): Repo {
  return {
    ...repo,
    factory: false,
    seedWords: nameParts(repo.name),
    checkError: `Couldn't check ${repo.name}`,
  };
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
  const viewed = new Map<string, Promise<ListedRepo>>();

  /** Caches a promise by key; a failure is dropped so the next read tries again. */
  function cached<T>(
    cache: Map<string, Promise<T>>,
    key: string,
    start: () => Promise<T>,
  ): Promise<T> {
    let entry = cache.get(key);
    if (!entry) {
      const request = start();
      entry = request;
      cache.set(key, request);
      request.catch(() => {
        if (cache.get(key) === request) cache.delete(key);
      });
    }
    return entry;
  }

  function listRepos(): Promise<ListedRepo[]> {
    if (listed) return listed;
    const request = gh([
      "repo",
      "list",
      "--limit",
      LIST_LIMIT,
      "--json",
      REPO_FIELDS,
    ]).then(parseRepoList);
    listed = request;
    request.catch(() => {
      if (listed === request) listed = null;
    });
    return request;
  }

  /**
   * Pins the listing doesn't return (another owner's or an org's repo) are
   * fetched by `owner/name`; one that can't be reached comes back as `missing`.
   */
  async function pinnedElsewhere(
    all: ListedRepo[],
    settings: Settings,
  ): Promise<{ found: ListedRepo[]; missing: ListedRepo[] }> {
    const wanted = settings.pins.filter(
      (pin) =>
        pin.includes("/") && !all.some((repo) => names(repo, new Set([pin]))),
    );
    const found: ListedRepo[] = [];
    const missing: ListedRepo[] = [];
    await Promise.all(
      wanted.map(async (pin) => {
        try {
          found.push(
            await cached(viewed, pin, () =>
              gh(["repo", "view", pin, "--json", REPO_FIELDS]).then(
                parseRepoView,
              ),
            ),
          );
        } catch (error) {
          if (!isRepoFailure(error)) throw error;
          const [owner = "", name = pin] = pin.split("/");
          missing.push({
            name,
            owner,
            description: "",
            pushedAt: "",
            archived: false,
          });
        }
      }),
    );
    return { found, missing };
  }

  return {
    /** Forgets everything cached; the page calls it on open. */
    refresh(): void {
      listed = null;
      described.clear();
      viewed.clear();
    },
    async watched(settings: Settings): Promise<WatchedRepo[]> {
      const all = await listRepos();
      const { found, missing } = await pinnedElsewhere(all, settings);
      const muted = new Set(settings.mutes);
      const watched = selectWatched([...all, ...found], settings, now());
      const focus = new Set(settings.focus);
      const checked = await Promise.all(
        watched.map((repo) =>
          cached(described, `${repo.owner}/${repo.name}`, () =>
            describeRepo(gh, repo),
          ).catch((error: unknown) => {
            // One repo's failure shows as that repo; a signed-out or missing gh still stops everything.
            if (!isRepoFailure(error)) throw error;
            return failedRepo(repo);
          }),
        ),
      );
      const unreachable = missing
        .filter((repo) => !names(repo, muted))
        .map(failedRepo);
      return [...checked, ...unreachable].map((repo) => ({
        ...repo,
        focused: names(repo, focus),
      }));
    },
  };
}

export const repoCatalog = createRepoCatalog();

/** Writes the watched repos' seed words into the vocabulary; corrections and nicknames stay. */
export async function seedVocabulary(
  store: Pick<Store, "updateVocabulary">,
  repos: Repo[],
): Promise<void> {
  const seeds = [...new Set(repos.flatMap((repo) => repo.seedWords))].sort();
  await store.updateVocabulary((vocabulary) =>
    seeds.join("\n") === vocabulary.seeds.join("\n")
      ? vocabulary
      : { ...vocabulary, seeds },
  );
}
