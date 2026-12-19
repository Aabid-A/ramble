// The update: Needs you, In flight and Done across the watched repos and Herdr, worded by template.
import { HerdrError, listAgents, repoOfCwd, type Hc } from "@/lib/herdr";
import { repoCatalog } from "@/lib/repos";
import { GhError, runGh, type Gh } from "@/lib/repos/gh";
import { store as defaultStore, type Settings, type Store } from "@/lib/store";

import {
  herdrItems,
  partOf,
  repoItems,
  sortItems,
  type UpdateItem,
  type UpdatePart,
} from "./items";
import { fetchRepoActivity } from "./query";
import { buildScript } from "./sentences";

export type { UpdateItem, UpdatePart } from "./items";

/** The first update, with no last-heard time, covers this much. */
const FIRST_UPDATE_MS = 24 * 60 * 60 * 1000;

type WatchedRepo = {
  fullName: string;
  name: string;
  owner: string | null;
  focused: boolean;
  checkError: string | null;
};

type Update = {
  /** ISO start: the last update heard, or 24 hours back for the first. */
  since: string;
  /** ISO time it was gathered; send it back to `markHeard` once heard. */
  until: string;
  countLine: string;
  /** Everything to speak, in order. */
  sentences: string[];
  /** In flight and Done were spoken as counts; the items list stays whole. */
  short: boolean;
  items: (UpdateItem & { part: UpdatePart; sentence: string })[];
  /** Repos (or Herdr) that couldn't be checked, as spoken. */
  unchecked: string[];
};

type Deps = {
  gh?: Gh;
  hc?: Hc;
  watched?: (settings: Settings) => Promise<WatchedRepo[]>;
  store?: Pick<Store, "readSettings">;
  now?: () => Date;
};

/** One repo's failure shows as that repo; a missing or signed-out `gh` stops the update. */
function isRepoFailure(error: unknown): boolean {
  return (
    error instanceof GhError &&
    (error.kind === "failed" || error.kind === "not-found")
  );
}

export async function gatherUpdate(deps: Deps = {}): Promise<Update> {
  const gh = deps.gh ?? runGh;
  const watched = deps.watched ?? ((s: Settings) => repoCatalog.watched(s));
  const settings = await (deps.store ?? defaultStore).readSettings();
  const now = (deps.now ?? (() => new Date()))();
  const heard = settings.lastUpdateHeard
    ? Date.parse(settings.lastUpdateHeard)
    : NaN;
  const since = new Date(
    Number.isNaN(heard) ? now.getTime() - FIRST_UPDATE_MS : heard,
  );

  const all = await watched(settings);
  const repos = settings.focus.length > 0 ? all.filter((r) => r.focused) : all;
  const unchecked: string[] = [];

  const [perRepo, agents] = await Promise.all([
    Promise.all(
      repos.map(async (repo) => {
        if (repo.checkError !== null || repo.owner === null) {
          unchecked.push(repo.name);
          return [];
        }
        try {
          const activity = await fetchRepoActivity(
            gh,
            { owner: repo.owner, name: repo.name },
            since,
          );
          return repoItems(
            { repo: repo.name, fullName: repo.fullName },
            activity,
            since,
          );
        } catch (error) {
          if (!isRepoFailure(error)) throw error;
          unchecked.push(repo.name);
          return [];
        }
      }),
    ),
    listAgents(deps.hc).catch((error: unknown) => {
      if (!(error instanceof HerdrError)) throw error;
      unchecked.push("Herdr");
      return [];
    }),
  ]);

  const githubItems = perRepo.flat();
  const names = repos.map((repo) => repo.name);
  const herdr = agents.flatMap((agent) => {
    const name = repoOfCwd(agent.cwd, names);
    const repo = repos.find((r) => r.name === name);
    return repo
      ? [{ agent, repo: { repo: repo.name, fullName: repo.fullName } }]
      : [];
  });

  const order = repos.map((repo) => repo.fullName);
  const items = sortItems(
    [...githubItems, ...herdrItems(herdr, githubItems)],
    order,
  );
  // Spoken in watched order, whichever answered first.
  const spokenUnchecked = [
    ...names.filter((name) => unchecked.includes(name)),
    ...unchecked.filter((name) => !names.includes(name)),
  ];
  const script = buildScript(items, spokenUnchecked, since, now);
  return {
    since: since.toISOString(),
    until: now.toISOString(),
    countLine: script.countLine,
    sentences: script.sentences,
    short: script.short,
    items: items.map((item, i) => ({
      ...item,
      part: partOf(item),
      sentence: script.itemSentences[i],
    })),
    unchecked: spokenUnchecked,
  };
}

/**
 * Saves the last update heard: the page calls it when the update finishes
 * playing or the owner says "that's enough", with the update's `until`.
 * An older time never replaces a newer one.
 */
export async function markHeard(
  through: Date,
  store: Pick<Store, "updateSettings"> = defaultStore,
): Promise<void> {
  await store.updateSettings((settings) => {
    const last = settings.lastUpdateHeard
      ? Date.parse(settings.lastUpdateHeard)
      : NaN;
    if (!Number.isNaN(last) && last >= through.getTime()) return settings;
    return { ...settings, lastUpdateHeard: through.toISOString() };
  });
}
