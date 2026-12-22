// A ramble end to end: transcription, cleaning, splitting, matching and
// drafting in order, each stage reported as it finishes; then the read-back and
// the owner's answers. Writes to GitHub only through `lib/filing`.
import { parseCommand, splitDraftsCommand } from "@/lib/commands";
import { isQuestion, judgeAnswer, NOTHING_FILED } from "@/lib/commands/answer";
import { resolveRepo } from "@/lib/commands/repo-names";
import {
  maxDrafts,
  type Draft,
  type DraftFailure,
  type DraftSegment,
  type Drafter,
  type RepoInfo,
} from "@/lib/drafting";
import {
  confirmReadBack,
  fileDrafts,
  filedSay,
  readBack,
  type FilingDraft,
} from "@/lib/filing";
import { withDraft, type History, type NewRecord } from "@/lib/history";
import { runCodeStages, type StageInputs } from "@/lib/pipeline";
import type { OpenIssues } from "@/lib/pipeline/match-issues";
import type { Gh } from "@/lib/repos/gh";
import { parseRepoRef, type Store } from "@/lib/store";
import type { Transcriber, VocabularyWords } from "@/lib/transcription";

import type { DraftState, Ramble } from "./types";

export type { Ramble, DraftState } from "./types";

export type WatchedForRamble = {
  fullName: string;
  name: string;
  description: string;
  seedWords: string[];
  focused: boolean;
  factory: boolean;
  pushedAt?: string;
};

export type Deps = {
  transcriber: Transcriber;
  drafter: Drafter;
  store: Pick<
    Store,
    | "readVocabulary"
    | "updateVocabulary"
    | "readPendingRamble"
    | "writePendingRamble"
  >;
  gh: Gh;
  /** The watched repos. */
  watched: () => Promise<WatchedForRamble[]>;
  /** Open issues per repo, for issue matching. */
  openIssues: (repos: string[]) => Promise<OpenIssues>;
  clock?: () => number;
  /** Where each ramble and what the owner did with it is kept; left out, nothing is kept. */
  history?: Pick<History, "record" | "update">;
};

/** Never lets a history failure break a ramble: the owner's work comes first. */
async function keep(task: Promise<unknown> | undefined): Promise<void> {
  await task?.catch(() => undefined);
}

function updateDraft(
  deps: Deps,
  ramble: Ramble,
  shown: number,
  change: Parameters<typeof withDraft>[2],
): Promise<void> {
  const id = ramble.historyId;
  return keep(
    id
      ? deps.history?.update(id, (record) => withDraft(record, shown, change))
      : undefined,
  );
}

/** What the route streams, one JSON line each. */
export type RambleEvent =
  | { type: "transcription"; audioId: string; text: string; ms: number }
  | {
      type: "stage";
      stage: string;
      output: unknown;
      ms: number;
      events: unknown[];
    }
  | {
      type: "drafting";
      ms: number;
      drafts: Draft[];
      tokens: { input: number; output: number };
    }
  | { type: "say"; say: string; ramble: Ramble }
  /** The ramble was a drafts command: it ran, and nothing was drafted. */
  | { type: "command"; say: string; ramble: Ramble | null }
  | { type: "error"; message: string; audioId?: string };

const shortName = (repo: string) => repo.split("/").pop() ?? repo;

/** "the focused one", "focus": the repo in focus, when exactly one is. */
const FOCUS_WORDS = /^\s*(?:the\s+)?focus(?:ed)?(?:\s+one)?\s*[.!?]?\s*$/i;

function repoInfos(watched: WatchedForRamble[]): RepoInfo[] {
  return watched.map((r) => ({
    fullName: r.fullName,
    description: r.description,
  }));
}

/** The question for the first unsure draft: "{A} or {B}?" */
export function question(ramble: Ramble): string | null {
  const open = ramble.drafts.find(
    (d) => d.status === "pending" && d.draft.repo === null,
  );
  if (!open) return null;
  const names = open.draft.unsure.map(shortName);
  const last = names.pop();
  return names.length === 0 ? `${last}?` : `${names.join(", ")} or ${last}?`;
}

function filingDrafts(ramble: Ramble): FilingDraft[] {
  return ramble.drafts.flatMap((d, i) =>
    d.status === "pending" && d.draft.repo !== null
      ? [
          {
            n: i + 1,
            draft: { ...d.draft, repo: d.draft.repo },
            factory: d.factory,
            cleaned: ramble.segments
              .filter((s) => d.draft.segmentIds.includes(s.id))
              .map((s) => s.text)
              .join(" "),
          },
        ]
      : [],
  );
}

async function save(deps: Deps, ramble: Ramble | null) {
  await deps.store.writePendingRamble(ramble);
}

/** Moves a ramble to its next step: ask, or read back. */
function advance(ramble: Ramble): Ramble {
  const ask = question(ramble);
  if (ask) return { ...ramble, phase: "asking", say: ask };
  return {
    ...ramble,
    phase: "readback",
    say: readBack(filingDrafts(ramble)).say,
  };
}

function toDraftStates(drafts: Draft[], factories: Set<string>): DraftState[] {
  return drafts.slice(0, maxDrafts).map((draft) => ({
    draft,
    status: "pending",
    factory: draft.repo !== null && factories.has(draft.repo),
    error: null,
    url: null,
    label: null,
  }));
}

/** Runs the stages on recorded audio and yields each as it finishes. */
export async function* runRamble(
  audio: Uint8Array,
  deps: Deps,
): AsyncGenerator<RambleEvent> {
  const clock = deps.clock ?? (() => performance.now());
  const vocabulary = await deps.store.readVocabulary();
  const words: VocabularyWords = vocabulary;
  const watched = await deps.watched();
  const issues = deps
    .openIssues(watched.map((r) => r.fullName))
    .catch(() => ({}));

  const started = clock();
  let transcription;
  try {
    transcription = await deps.transcriber.transcribeNew(audio, words);
  } catch (error) {
    yield {
      type: "error",
      message: error instanceof Error ? error.message : "Transcription failed.",
      audioId: (error as { audioId?: string }).audioId,
    };
    return;
  }
  const transcriptionMs = clock() - started;
  yield {
    type: "transcription",
    audioId: transcription.audioId,
    text: transcription.text,
    ms: transcriptionMs,
  };

  // A ramble that is a drafts command runs it; one that starts with a command
  // drafts only the words after it.
  const { command, rest } = splitDraftsCommand(transcription.text);
  if (command) {
    if (rest === "") {
      const waiting = await currentRamble(deps);
      const pending = waiting?.drafts.some((d) => d.status === "pending");
      const done = pending
        ? await answerRamble(transcription.text, deps)
        : { say: NO_DRAFTS, ramble: waiting };
      await deps.transcriber.discard(transcription.audioId);
      yield { type: "command", ...done };
      return;
    }
  }

  yield* stagesThenDrafts(
    {
      audioId: transcription.audioId,
      text: command && (await hasDrafts(deps)) ? rest : transcription.text,
    },
    deps,
    { watched, vocabulary, issues: await issues },
    {
      audio,
      transcription: { text: transcription.text, ms: transcriptionMs },
    },
  );
}

const NO_DRAFTS = "There are no drafts to file.";

async function hasDrafts(deps: Deps): Promise<boolean> {
  const waiting = await currentRamble(deps);
  return !!waiting?.drafts.some((d) => d.status === "pending");
}

/**
 * The owner edited a word in the stage panel: saves heard → meant to the
 * vocabulary, then runs the stages again from cleaning on the same
 * transcription, so cleaning applies (and reports) the correction.
 */
export async function* rerunRamble(
  edit: {
    audioId: string;
    transcription: string;
    heard: string;
    meant: string;
  },
  deps: Deps,
): AsyncGenerator<RambleEvent> {
  const heard = edit.heard.trim().toLowerCase();
  const meant = edit.meant.trim();
  if (heard !== "" && meant !== "" && heard !== meant.toLowerCase()) {
    await deps.store.updateVocabulary((v) => ({
      ...v,
      corrections: { ...v.corrections, [heard]: meant },
    }));
  }
  const vocabulary = await deps.store.readVocabulary();
  const watched = await deps.watched();
  const issues = await deps
    .openIssues(watched.map((r) => r.fullName))
    .catch(() => ({}));
  yield {
    type: "transcription",
    audioId: edit.audioId,
    text: edit.transcription,
    ms: 0,
  };
  yield* stagesThenDrafts(
    { audioId: edit.audioId, text: edit.transcription },
    deps,
    { watched, vocabulary, issues },
  );
}

async function* stagesThenDrafts(
  transcription: { audioId: string; text: string },
  deps: Deps,
  {
    watched,
    vocabulary,
    issues,
  }: {
    watched: WatchedForRamble[];
    vocabulary: StageInputs["vocabulary"];
    issues: OpenIssues;
  },
  /** Kept in the history; a re-run from the stage panel adds no new record. */
  trace?: { audio: Uint8Array } & Pick<NewRecord, "transcription">,
): AsyncGenerator<RambleEvent> {
  const clock = deps.clock ?? (() => performance.now());
  const inputs: StageInputs = {
    candidates: watched,
    vocabulary,
    openIssues: issues,
  };
  const stages = runCodeStages(transcription.text, inputs, clock);
  for (const result of Object.values(stages)) {
    yield {
      type: "stage",
      stage: result.stage,
      output: result.output,
      ms: result.ms,
      events: result.events,
    };
  }

  const segments: DraftSegment[] = stages.splitting.output.map((text, id) => {
    const match = stages.repoMatching.output[id];
    const issue = stages.issueMatching.output[id]?.issue ?? null;
    return {
      id,
      text,
      repo: match?.repo ?? null,
      close: match?.repo ? [] : (match?.top.map((t) => t.repo) ?? []),
      issue: issue ? { number: issue.number, title: issue.title } : null,
    };
  });
  const ramble: Ramble = {
    audioId: transcription.audioId,
    cleaned: stages.cleaning.output,
    segments,
    repos: repoInfos(watched),
    drafts: [],
    phase: "failed",
    say: "",
  };
  yield* draftRamble(
    ramble,
    deps,
    watched,
    trace && {
      ...trace,
      stages: Object.values(stages).map((r) => ({
        stage: r.stage,
        output: r.output,
        ms: r.ms,
      })),
    },
  );
}

async function* draftRamble(
  ramble: Ramble,
  deps: Deps,
  watched: WatchedForRamble[],
  trace?: { audio: Uint8Array } & Pick<NewRecord, "transcription" | "stages">,
): AsyncGenerator<RambleEvent> {
  const clock = deps.clock ?? (() => performance.now());
  const started = clock();
  const result = await deps.drafter.draft(ramble.segments, ramble.repos);
  if (!result.ok) {
    const failed = {
      ...ramble,
      phase: "failed" as const,
      say: (result as DraftFailure).message,
    };
    await save(deps, failed);
    yield { type: "say", say: failed.say, ramble: failed };
    return;
  }
  yield {
    type: "drafting",
    ms: clock() - started,
    drafts: result.drafts,
    tokens: result.tokens,
  };
  const factories = new Set(
    watched.filter((r) => r.factory).map((r) => r.fullName),
  );
  let next = advance({
    ...ramble,
    drafts: toDraftStates(result.drafts, factories),
  });
  if (trace && deps.history) {
    const id = await deps.history
      .record(
        {
          id: ramble.audioId,
          at: new Date().toISOString(),
          transcription: trace.transcription,
          stages: trace.stages,
          drafting: { ms: clock() - started, tokens: result.tokens },
          drafts: next.drafts.map((d) => ({
            title: d.draft.title,
            pickedRepo: d.draft.repo,
            repo: d.draft.repo,
            repoChanged: false,
            redos: 0,
            segments: d.draft.segmentIds.length,
            status: "pending",
          })),
          catchUpMs: null,
        },
        trace.audio,
      )
      .catch(() => null);
    if (id) next = { ...next, historyId: id };
  }
  await save(deps, next);
  yield { type: "say", say: next.say, ramble: next };
}

export async function currentRamble(deps: Deps): Promise<Ramble | null> {
  const raw = await deps.store.readPendingRamble();
  return raw && typeof raw === "object" && "drafts" in raw
    ? (raw as Ramble)
    : null;
}

export type Answered = { say: string; ramble: Ramble | null };

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Which option an answer to "{A} or {B}?" means: a number, or the words that fit one repo best. */
export function pickOption(
  answer: string,
  options: string[],
  infos: RepoInfo[],
): string | null {
  const number = /^\s*(?:number\s+)?(\d)\s*[.!]?\s*$/i.exec(answer)?.[1];
  if (number) return options[Number(number) - 1] ?? null;
  const said = new Set(words(answer));
  const scored = options.map((repo) => {
    const description =
      infos.find((i) => i.fullName === repo)?.description ?? "";
    const name = new Set(
      words(`${shortName(repo)} ${shortName(repo).replace(/[-_.]/g, " ")}`),
    );
    const desc = new Set(words(description));
    let score = 0;
    for (const w of said)
      score += (name.has(w) ? 2 : 0) + (desc.has(w) ? 1 : 0);
    return { repo, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  return best && best.score > 0 && best.score > (second?.score ?? 0)
    ? best.repo
    : null;
}

/** Saves what the owner called the repo, so the next ramble matches it. */
async function remember(deps: Deps, answer: string, repo: string) {
  const phrase = answer
    .trim()
    .replace(/[.!?]+$/, "")
    .toLowerCase();
  const name = shortName(repo);
  if (phrase === "" || /^\d$/.test(phrase) || phrase === name.toLowerCase())
    return;
  await deps.store.updateVocabulary((v) => ({
    ...v,
    nicknames: { ...v.nicknames, [phrase]: name },
  }));
}

async function fileSome(
  ramble: Ramble,
  deps: Deps,
  numbers?: number[],
): Promise<Answered> {
  const heard = readBack(filingDrafts(ramble));
  const confirmed = confirmReadBack(heard, numbers);
  if (!confirmed) return { say: "Nothing to file.", ramble };
  const results = await fileDrafts(confirmed, { gh: deps.gh });
  const drafts = ramble.drafts.map((d, i) => {
    const r = results.find((x) => x.n === i + 1);
    if (!r) return d;
    return r.ok
      ? {
          ...d,
          status: "filed" as const,
          error: null,
          url: r.url,
          label: r.comment
            ? `comment on #${r.number}`
            : `${shortName(r.repo)} #${r.number}`,
        }
      : { ...d, error: r.reason };
  });
  const say = filedSay(results);
  for (const r of results) {
    if (r.ok) {
      await updateDraft(deps, ramble, r.n - 1, (d) => ({
        ...d,
        status: "filed",
      }));
    }
  }
  if (drafts.every((d) => d.status === "filed")) {
    await deps.transcriber.discard(ramble.audioId);
    await save(deps, null);
    return { say, ramble: { ...ramble, drafts, say } };
  }
  const next = { ...ramble, drafts, phase: "readback" as const, say };
  await save(deps, next);
  return { say, ramble: next };
}

const KEPT = "Okay. Nothing filed. Your drafts are kept.";

/** The owner's spoken answer to the open question or read-back. */
export async function answerRamble(
  text: string,
  deps: Deps,
): Promise<Answered> {
  const ramble = await currentRamble(deps);
  if (!ramble) return { say: "There is no ramble waiting.", ramble: null };

  if (ramble.phase === "failed") {
    const cmd = parseCommand(text, {
      repos: [],
      nicknames: {},
      duringUpdate: true,
    });
    if (cmd.kind !== "try-again") return { say: ramble.say, ramble };
    const watched = await deps.watched();
    let last: RambleEvent | undefined;
    for await (const event of draftRamble(ramble, deps, watched)) last = event;
    return last?.type === "say"
      ? { say: last.say, ramble: last.ramble }
      : { say: ramble.say, ramble };
  }

  if (ramble.phase === "asking") {
    const open = ramble.drafts.findIndex(
      (d) => d.status === "pending" && d.draft.repo === null,
    );
    const draft = ramble.drafts[open];
    if (!draft) return { say: ramble.say, ramble };
    const watched = await deps.watched();
    const focused = watched.filter((r) => r.focused);
    const byFocus =
      FOCUS_WORDS.test(text) && focused.length === 1
        ? focused[0]!.fullName
        : null;
    const named = resolveRepo(
      text,
      watched.map((r) => ({
        ...(parseRepoRef(r.fullName) ?? { owner: null, name: r.name }),
        fullName: r.fullName,
      })),
      (await deps.store.readVocabulary()).nicknames,
    );
    const picked =
      byFocus ??
      named?.fullName ??
      pickOption(text, draft.draft.unsure, ramble.repos);
    if (!picked) {
      const example =
        focused[0]?.fullName ?? draft.draft.unsure[0] ?? watched[0]?.fullName;
      const say = `I didn't get that. Say a repo name, like ${example ? shortName(example) : "ramble"}.`;
      return { say, ramble };
    }
    if (!byFocus) await remember(deps, text, picked);
    await updateDraft(deps, ramble, open, (d) => ({
      ...d,
      repo: picked,
      repoChanged: true,
    }));
    const drafts = ramble.drafts.map((d, i) =>
      i === open
        ? { ...d, draft: { ...d.draft, repo: picked, unsure: [] } }
        : d,
    );
    const factory =
      (await deps.watched()).find((r) => r.fullName === picked)?.factory ??
      false;
    drafts[open] = { ...drafts[open]!, factory };
    const next = advance({ ...ramble, drafts });
    await save(deps, next);
    return { say: next.say, ramble: next };
  }

  const repos = ramble.repos.flatMap((r) => {
    const ref = parseRepoRef(r.fullName);
    return ref ? [ref] : [];
  });
  const spoken = splitDraftsCommand(text);
  const parsed =
    spoken.command && spoken.rest === ""
      ? spoken.command
      : parseCommand(text, { repos, nicknames: {}, duringUpdate: true });
  // "File them?" said back to Ramble is a doubt: it files nothing.
  const cmd =
    isQuestion(text) && (parsed.kind === "file-all" || parsed.kind === "file")
      ? ({ kind: "unrecognised", say: "" } as const)
      : parsed;
  switch (cmd.kind) {
    case "file-all":
      return fileSome(ramble, deps);
    case "file":
      return fileSome(ramble, deps, cmd.numbers);
    case "cancel":
      return { say: KEPT, ramble };
    case "drop": {
      // Highest first, so each place still counts the drafts before it.
      for (const n of [...cmd.numbers].sort((a, b) => b - a)) {
        if (ramble.drafts[n - 1]?.status === "pending") {
          await updateDraft(deps, ramble, n - 1, (d) => ({
            ...d,
            status: "dropped",
          }));
        }
      }
      const drafts = ramble.drafts.filter(
        (_, i) => !cmd.numbers.includes(i + 1),
      );
      if (drafts.every((d) => d.status === "filed")) {
        await deps.transcriber.discard(ramble.audioId);
        await save(deps, null);
        return { say: "Dropped.", ramble: null };
      }
      const next = advance({ ...ramble, drafts });
      await save(deps, next);
      return { say: `Dropped. ${next.say}`, ramble: next };
    }
    case "redo": {
      const index = (cmd.number ?? 1) - 1;
      const target = ramble.drafts[index];
      if (!target || target.status !== "pending") {
        return { say: "There is no such draft.", ramble };
      }
      const result = await deps.drafter.redo(
        ramble.segments,
        ramble.repos,
        target.draft,
        cmd.words,
      );
      const redone = result.ok ? result.drafts[0] : undefined;
      if (!result.ok || !redone) {
        return {
          say: result.ok
            ? "Drafting failed. Say 'redo' again."
            : result.message,
          ramble,
        };
      }
      const drafts = ramble.drafts.slice();
      drafts[index] = { ...target, draft: redone, error: null };
      await updateDraft(deps, ramble, index, (d) => ({
        ...d,
        redos: d.redos + 1,
      }));
      const next = advance({ ...ramble, drafts });
      await save(deps, next);
      return { say: next.say, ramble: next };
    }
    default: {
      const verdict = judgeAnswer(text);
      if (verdict === "yes") return fileSome(ramble, deps);
      if (verdict === "no") return { say: KEPT, ramble };
      if (verdict === "mixed") return { say: NOTHING_FILED, ramble };
      return { say: `I didn't get that. ${ramble.say}`, ramble };
    }
  }
}
