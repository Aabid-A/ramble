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

type Repo = {
  /** `owner/name`; for a pin whose owner is unknown, just the name. */
  fullName: string;
  name: string;
  owner: string | null;
  description: string;
  /** Has a `factory.json` at its root. */
  factory: boolean;
  /** Repo name parts, README title words and GLOSSARY.md terms. */
  seedWords: string[];
  /** Why GitHub couldn't be checked for this repo alone ("Couldn't check radar"); null when it could. */
  checkError: string | null;
};

type WatchedRepo = Repo & {
  /** In the owner's focus. Every watched repo is returned; callers narrow by this flag. */
  focused: boolean;
};

/** A setting names a repo as `name` or, for another owner's, `owner/name`. */
function isIn(set: Set<string>, name: string, owner: string | null): boolean {
  return set.has(name) || (owner !== null && set.has(`${owner}/${name}`));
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
      !isIn(muted, repo.name, repo.owner) &&
      (isIn(pinned, repo.name, repo.owner) ||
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
  return {
    fullName: `${repo.owner}/${repo.name}`,
    name: repo.name,
    owner: repo.owner,
    description: repo.description,
    factory: factory !== null,
    seedWords,
    checkError: null,
  };
}

/** A failure that belongs to one repo, not to `gh` itself. */
function isRepoFailure(error: unknown): boolean {
  return (
    error instanceof GhError &&
    (error.kind === "failed" || error.kind === "not-found")
  );
}

/** A repo GitHub failed on: only what the pin or listing already told us. */
function failedRepo(
  fullName: string,
  description: string,
  checkError: string,
): Repo {
  const [owner, name] = fullName.includes("/")
    ? fullName.split("/")
    : [null, fullName];
  return {
    fullName,
    name: name ?? fullName,
    owner,
    description,
    factory: false,
    seedWords: nameParts(name ?? fullName),
    checkError,
  };
}

/**
 * The owner's repos, cached for the session: one listing, one description per
 * repo and one lookup per outside pin until `refresh()`. Mutes and focus apply
 * on each read at no `gh` cost; a new pin costs only the lookups for that repo.
 */
export function createRepoCatalog(deps: { gh?: Gh; now?: () => Date } = {}) {
  const gh = deps.gh ?? runGh;
  const now = deps.now ?? (() => new Date());
  const listed = new Map<string, Promise<ListedRepo[]>>();
  const described = new Map<string, Promise<Repo>>();
  // null: GitHub couldn't be asked about this pin; that answer is kept too.
  const viewed = new Map<string, Promise<ListedRepo | null>>();

  /** Caches a promise by key; a rejection is dropped so the next read tries again. */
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

  const listRepos = () =>
    cached(listed, "all", () =>
      gh(["repo", "list", "--limit", LIST_LIMIT, "--json", REPO_FIELDS]).then(
        parseRepoList,
      ),
    );

  /** Looks up a pin the listing doesn't return, e.g. an org's or another owner's repo. */
  const viewRepo = (pin: string) =>
    cached(viewed, pin, () =>
      gh(["repo", "view", pin, "--json", REPO_FIELDS])
        .then(parseRepoView)
        .catch((error: unknown) => {
          if (isRepoFailure(error)) return null;
          throw error;
        }),
    );

  /**
   * Pins the listing doesn't return, in pin order: looked up with `gh repo
   * view` when written as owner/name, flagged when the owner is unknown.
   */
  async function pinnedElsewhere(
    all: ListedRepo[],
    settings: Settings,
  ): Promise<{ looked: ListedRepo[]; failed: Repo[] }> {
    const muted = new Set(settings.mutes);
    const outside = settings.pins.filter((pin) => {
      const [owner, name] = pin.includes("/") ? pin.split("/") : [null, pin];
      return (
        !all.some((repo) => isIn(new Set([pin]), repo.name, repo.owner)) &&
        !isIn(muted, name ?? pin, owner)
      );
    });
    const answers = await Promise.all(
      outside.map((pin) => (pin.includes("/") ? viewRepo(pin) : null)),
    );
    const looked: ListedRepo[] = [];
    const failed: Repo[] = [];
    outside.forEach((pin, i) => {
      const answer = answers[i];
      if (answer) looked.push(answer);
      else if (pin.includes("/")) {
        failed.push(failedRepo(pin, "", `Couldn't check ${pin}`));
      } else {
        failed.push(
          failedRepo(pin, "", `Couldn't find ${pin}. Pin it as owner/name.`),
        );
      }
    });
    return { looked, failed };
  }

  return {
    /** Forgets everything cached; the page calls it on open. */
    refresh(): void {
      listed.clear();
      described.clear();
      viewed.clear();
    },
    async watched(settings: Settings): Promise<WatchedRepo[]> {
      const all = await listRepos();
      const { looked, failed } = await pinnedElsewhere(all, settings);
      const watched = selectWatched([...all, ...looked], settings, now());
      const checked = await Promise.all(
        watched.map((repo) =>
          cached(described, `${repo.owner}/${repo.name}`, () =>
            describeRepo(gh, repo),
          ).catch((error: unknown) => {
            // One repo's failure shows as that repo; a signed-out or missing gh still stops everything.
            if (!isRepoFailure(error)) throw error;
            return failedRepo(
              `${repo.owner}/${repo.name}`,
              repo.description,
              `Couldn't check ${repo.name}`,
            );
          }),
        ),
      );
      const focus = new Set(settings.focus);
      return [...checked, ...failed].map((repo) => ({
        ...repo,
        focused: isIn(focus, repo.name, repo.owner),
      }));
    },
  };
}

export const repoCatalog = createRepoCatalog();

/**
 * Writes the watched repos' seed words into the vocabulary; corrections and
 * nicknames stay. When GitHub failed on any repo, the words already seeded stay
 * too, so one bad read doesn't shrink the vocabulary.
 */
export async function seedVocabulary(
  store: Pick<Store, "updateVocabulary">,
  repos: Repo[],
): Promise<void> {
  const fresh = repos.flatMap((repo) => repo.seedWords);
  const someFailed = repos.some((repo) => repo.checkError !== null);
  await store.updateVocabulary((vocabulary) => {
    const seeds = [
      ...new Set([...fresh, ...(someFailed ? vocabulary.seeds : [])]),
    ].sort();
    return seeds.join("\n") === vocabulary.seeds.join("\n")
      ? vocabulary
      : { ...vocabulary, seeds };
  });
}
