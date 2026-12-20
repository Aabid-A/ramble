import {
  formatRepoRef,
  refMatches,
  type RepoRef,
  type Settings,
  type Store,
} from "@/lib/store";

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

export type WatchedRepo = Repo & {
  /** In the owner's focus. Every watched repo is returned; callers narrow by this flag. */
  focused: boolean;
  /** ISO time of the last push, when GitHub gave one; used to rank repos with no evidence. */
  pushedAt?: string;
};

function inRefs(
  refs: RepoRef[],
  repo: { owner: string | null; name: string },
): boolean {
  return refs.some((ref) => refMatches(ref, repo));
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
  return repos.filter(
    (repo) =>
      !inRefs(settings.mutes, repo) &&
      (inRefs(settings.pins, repo) ||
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
export function isRepoFailure(error: unknown): boolean {
  return (
    error instanceof GhError &&
    (error.kind === "failed" || error.kind === "not-found")
  );
}

/** A repo GitHub failed on: only what the pin or listing already told us. */
function failedRepo(
  ref: RepoRef,
  description: string,
  checkError: string,
  seedWords: string[] = nameParts(ref.name),
): Repo {
  return {
    fullName: formatRepoRef(ref),
    name: ref.name,
    owner: ref.owner,
    description,
    factory: false,
    seedWords,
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
  // A repo's last good seed words, kept across refresh so one bad read doesn't lose them.
  const lastSeeds = new Map<string, string[]>();
  const keyOf = (ref: RepoRef) => formatRepoRef(ref).toLowerCase();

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
  const viewRepo = (pin: RepoRef) =>
    cached(viewed, keyOf(pin), () =>
      gh(["repo", "view", formatRepoRef(pin), "--json", REPO_FIELDS])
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
    const outside = settings.pins.filter(
      (pin) =>
        !all.some((repo) => refMatches(pin, repo)) &&
        !settings.mutes.some((mute) => refMatches(mute, pin)),
    );
    const answers = await Promise.all(
      outside.map((pin) => (pin.owner === null ? null : viewRepo(pin))),
    );
    const looked: ListedRepo[] = [];
    const failed: Repo[] = [];
    outside.forEach((pin, i) => {
      const answer = answers[i];
      if (answer) looked.push(answer);
      else if (pin.owner === null) {
        failed.push(
          failedRepo(
            pin,
            "",
            `Couldn't find ${pin.name}. Pin it as owner/name.`,
          ),
        );
      } else {
        failed.push(
          failedRepo(pin, "", `Couldn't check ${formatRepoRef(pin)}`),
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
          cached(described, keyOf(repo), () => describeRepo(gh, repo))
            .then((described) => {
              lastSeeds.set(keyOf(repo), described.seedWords);
              return described;
            })
            .catch((error: unknown) => {
              // One repo's failure shows as that repo; a signed-out or missing gh still stops everything.
              if (!isRepoFailure(error)) throw error;
              return failedRepo(
                repo,
                repo.description,
                `Couldn't check ${repo.name}`,
                lastSeeds.get(keyOf(repo)),
              );
            }),
        ),
      );
      const pushed = new Map(
        watched.map((repo) => [keyOf(repo), repo.pushedAt]),
      );
      return [...checked, ...failed].map((repo) => ({
        ...repo,
        focused: inRefs(settings.focus, repo),
        pushedAt: pushed.get(keyOf(repo)),
      }));
    },
  };
}

export const repoCatalog = createRepoCatalog();

/**
 * Writes the watched repos' seed words into the vocabulary; corrections and
 * nicknames stay. A repo GitHub failed on brings its last good words, so a
 * muted or unwatched repo's words go and a failed one's stay.
 */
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
