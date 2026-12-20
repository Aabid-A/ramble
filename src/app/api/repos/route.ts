import { applySettingsCommand } from "@/lib/commands/apply";
import { repoCatalog, seedVocabulary } from "@/lib/repos";
import {
  formatRepoRef,
  isRecord,
  parseRepoRef,
  refMatches,
  store,
  type RepoRef,
  type Settings,
} from "@/lib/store";

import { errorResponse } from "../error-response";

/** A repo in the strip: watched ones from GitHub, muted ones from settings alone. */
type StripRepo = {
  fullName: string;
  name: string;
  focused: boolean;
  muted: boolean;
  checkError: string | null;
};

/**
 * Watched repos, then muted ones so they can be turned back on. A muted repo
 * is not checked with GitHub: its name is all the strip needs.
 */
async function strip(refresh: boolean): Promise<StripRepo[]> {
  if (refresh) repoCatalog.refresh();
  const settings = await store.readSettings();
  const watched = await repoCatalog.watched(settings);
  await seedVocabulary(store, watched);
  const muted = settings.mutes.map((ref) => ({
    fullName: formatRepoRef(ref),
    name: ref.name,
    focused: false,
    muted: true,
    checkError: null,
  }));
  return [...watched.map((repo) => ({ ...repo, muted: false })), ...muted];
}

/** `?refresh=1` re-reads GitHub; the page sends it on open. */
export async function GET(request: Request): Promise<Response> {
  try {
    const refresh = new URL(request.url).searchParams.has("refresh");
    return Response.json({ repos: await strip(refresh) });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * The strip's clicks: POST {action: "watch" | "mute" | "focus", repo} runs
 * the same settings command as the spoken one, saves it at once and returns
 * the strip. "focus" toggles the repo in or out of the focus list.
 */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const repo =
    isRecord(body) && typeof body.repo === "string"
      ? parseRepoRef(body.repo)
      : null;
  if (
    !isRecord(body) ||
    !repo ||
    !["watch", "mute", "focus"].includes(body.action as string)
  ) {
    return Response.json(
      { error: "Send {action: watch|mute|focus, repo}." },
      { status: 400 },
    );
  }
  try {
    const settings = await store.readSettings();
    await applySettingsCommand(
      stripCommand(body.action as string, repo, settings),
      store,
    );
    return Response.json({ repos: await strip(false) });
  } catch (error) {
    return errorResponse(error);
  }
}

function stripCommand(action: string, repo: RepoRef, settings: Settings) {
  if (action === "watch") return { kind: "watch" as const, repo };
  if (action === "mute") return { kind: "mute" as const, repo };
  const same = (ref: RepoRef) => refMatches(ref, repo) || refMatches(repo, ref);
  const focused = settings.focus.some(same);
  return {
    kind: "focus" as const,
    repos: focused
      ? settings.focus.filter((ref) => !same(ref))
      : [...settings.focus, repo],
  };
}
