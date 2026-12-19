// The update: Needs you, In flight and Done across the watched repos and Herdr, worded by template.
import { HerdrError, listAgents, repoOfCwd, type Hc } from "@/lib/herdr";
import { isRepoFailure, repoCatalog, type WatchedRepo } from "@/lib/repos";
import { runGh, type Gh } from "@/lib/repos/gh";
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

/** The first update, with no last-heard time, covers this much. */
const FIRST_UPDATE_MS = 24 * 60 * 60 * 1000;

type Watched = Pick<
  WatchedRepo,
  "fullName" | "name" | "owner" | "focused" | "checkError"
>;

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
  watched?: (settings: Settings) => Promise<Watched[]>;
  store?: Pick<Store, "readSettings">;
  now?: () => Date;
};

/** The last update heard, in ms, or null before the first (or if the saved time is unreadable). */
function lastHeardMs(settings: Settings): number | null {
  const ms = settings.lastUpdateHeard
    ? Date.parse(settings.lastUpdateHeard)
    : NaN;
  return Number.isNaN(ms) ? null : ms;
}

export async function gatherUpdate(deps: Deps = {}): Promise<Update> {
  const gh = deps.gh ?? runGh;
  const watched = deps.watched ?? ((s: Settings) => repoCatalog.watched(s));
  const settings = await (deps.store ?? defaultStore).readSettings();
  const now = (deps.now ?? (() => new Date()))();
  const since = new Date(
    lastHeardMs(settings) ?? now.getTime() - FIRST_UPDATE_MS,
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
            { repoName: repo.name, fullName: repo.fullName },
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
      ? [{ agent, repo: { repoName: repo.name, fullName: repo.fullName } }]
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
  const reposChecked = repos.filter(
    (repo) => !unchecked.includes(repo.name),
  ).length;
  const script = buildScript(items, spokenUnchecked, since, now, reposChecked);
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
 * Saves the last update heard, with the update's `until`. Meant for the main
 * screen (#30) to call when the update finishes playing or the owner says
 * "that's enough"; nothing calls it yet. An older time never replaces a newer one.
 */
export async function markHeard(
  through: Date,
  store: Pick<Store, "updateSettings"> = defaultStore,
): Promise<void> {
  await store.updateSettings((settings) => {
    const last = lastHeardMs(settings);
    if (last !== null && last >= through.getTime()) return settings;
    return { ...settings, lastUpdateHeard: through.toISOString() };
  });
}
