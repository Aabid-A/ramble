import { NUMBER_HOMOPHONES, NUMBER_WORDS } from "@/lib/spoken-numbers";

import { resolveRepo } from "./repo-names";
import type {
  BareKind,
  Command,
  ParseContext,
  ParseResult,
  Target,
} from "./types";

export const DIDNT_GET_THAT = "I didn't get that. Say next, repeat, or reply.";

const NUM = `(?:\\d+|${Object.keys(NUMBER_WORDS).join("|")})`;
// Where a number is expected, "to" and "for" are heard for 2 and 4. Only in the
// first place of a list, so "file one to three" isn't read as 1, 2, 3.
const NUMH = `(?:${NUM}|${Object.keys(NUMBER_HOMOPHONES).join("|")})`;
const NUM_LIST = `${NUMH}(?:\\s*,?\\s*(?:and\\s+)?${NUM})*`;
// "that", "number 3", "item 3", "the radar one". Lazy so a colon after it ends it.
const TARGET = `(?:that|this|it|(?:number|item|#)\\s*${NUMH}|the\\s+.+?\\s+one)`;

const BARE: Record<string, BareKind> = {
  next: "next",
  "next item": "next",
  repeat: "repeat",
  "repeat that": "repeat",
  "say that again": "repeat",
  stop: "stop",
  "that's enough": "enough",
  "that is enough": "enough",
  yes: "yes",
  yeah: "yes",
  yep: "yes",
  "yes please": "yes",
  no: "no",
  nope: "no",
  cancel: "cancel",
  "file them": "file-all",
  "forget that": "forget",
  "history off": "history-off",
  "history on": "history-on",
  "try again": "try-again",
  "focus off": "focus-off",
};

const toNumber = (token: string): number =>
  /^\d+$/.test(token)
    ? Number(token)
    : (NUMBER_WORDS[token] ?? NUMBER_HOMOPHONES[token] ?? NaN);

function numbers(text: string): number[] {
  return (text.toLowerCase().match(new RegExp(`\\b${NUMH}\\b`, "g")) ?? []).map(
    toNumber,
  );
}

const clean = (words: string) => words.trim().replace(/\s+/g, " ");

/** The words after a command, without the full stop whisper adds at the end. */
const commandWords = (words: string) => clean(words).replace(/\.+$/, "");

/**
 * Reads one cleaned transcription as a command or a ramble. Commands are
 * matched by code, with no model (spec: Decisions, Assumptions). A command
 * that names a repo only counts when the repo resolves, so "watch out for the
 * sweep" and "call me back" stay rambles. "ramble:" forces a ramble.
 */
export function parseCommand(text: string, context: ParseContext): ParseResult {
  const heard = text.trim().replace(/[’]/g, "'").replace(/\s+/g, " ");
  const repo = (spoken: string) =>
    resolveRepo(spoken, context.repos, context.nicknames);

  const forced = /^ramble\s*[:,]\s*(.+)$/i.exec(heard);
  if (forced?.[1])
    return { kind: "ramble", text: clean(forced[1]), forced: true };

  const command = matchCommand(heard, repo);
  if (command) return command;
  return context.duringUpdate
    ? { kind: "unrecognised", say: DIDNT_GET_THAT }
    : { kind: "ramble", text: heard, forced: false };
}

type RepoOf = (spoken: string) => ReturnType<typeof resolveRepo>;

function target(spoken: string | undefined, repo: RepoOf): Target | null {
  if (spoken === undefined) return { kind: "current" };
  const lower = spoken.toLowerCase();
  if (/^(that|this|it)$/.test(lower)) return { kind: "current" };
  const number = new RegExp(`(${NUMH})$`).exec(lower)?.[1];
  if (number && /^(number|item|#)/.test(lower)) {
    return { kind: "number", n: toNumber(number) };
  }
  const named = /^the\s+(.+?)\s+one$/.exec(spoken)?.[1];
  const resolved = named ? repo(named) : null;
  return resolved ? { kind: "repo", repo: resolved } : null;
}

function matchCommand(heard: string, repo: RepoOf): Command | null {
  const bare = heard.toLowerCase().replace(/[.!?,;:\s]+$/, "");
  const kind = BARE[bare];
  if (kind) return { kind };

  const withTarget = (pattern: string) =>
    new RegExp(`^${pattern}$`, "i").exec(heard.replace(/[.!?]+$/, ""));

  const tellMore = withTarget(`tell me more(?:\\s+about\\s+(${TARGET}))?`);
  if (tellMore) {
    const at = target(tellMore[1], repo);
    return at && { kind: "tell-more", target: at };
  }

  const approve = withTarget(`approve(?:\\s+(${TARGET}))?`);
  if (approve) {
    const at = target(approve[1], repo);
    return at && { kind: "approve", target: at };
  }

  const option = withTarget(
    `option\\s+([a-z]|\\d+|${Object.keys(NUMBER_WORDS).join("|")})(?:\\s+(?:on|for)\\s+(${TARGET}))?`,
  );
  if (option?.[1]) {
    const at = target(option[2], repo);
    const label = option[1];
    const shown =
      /^\d+$/.test(label) || label.length === 1
        ? label
        : String(toNumber(label.toLowerCase()));
    return at && { kind: "option", target: at, option: shown.toUpperCase() };
  }

  const answer = new RegExp(
    `^(reply|revise|unblock)(?:\\s+(?:to|on)\\s+(${TARGET}))?\\s*[:,]\\s*(.+)$`,
    "i",
  ).exec(heard);
  if (answer?.[1] && answer[3]) {
    const at = target(answer[2], repo);
    const words = commandWords(answer[3]);
    const verb = answer[1].toLowerCase();
    if (!at) return null;
    if (verb === "reply") return { kind: "reply", target: at, words };
    if (verb === "revise") return { kind: "revise", target: at, words };
    return { kind: "unblock", target: at, words };
  }

  const redo = new RegExp(
    `^redo(?:\\s+(?:number\\s+)?(${NUMH}))?\\s*[:,]\\s*(.+)$`,
    "i",
  ).exec(heard);
  if (redo?.[2]) {
    return {
      kind: "redo",
      number: redo[1] ? toNumber(redo[1].toLowerCase()) : null,
      words: commandWords(redo[2]),
    };
  }

  const listed = withTarget(`(file|drop)\\s+(?:number\\s+)?(${NUM_LIST})`);
  if (listed?.[1] && listed[2]) {
    const kind = listed[1].toLowerCase() === "file" ? "file" : "drop";
    return { kind, numbers: numbers(listed[2]) };
  }

  const watch = /^(watch|stop watching|mute)\s+(.+?)[.!?]*$/i.exec(heard);
  if (watch?.[1] && watch[2]) {
    const found = repo(watch[2]);
    const kind = watch[1].toLowerCase() === "watch" ? "watch" : "mute";
    return found && { kind, repo: found };
  }

  const focus = /^focus on\s+(.+?)[.!?]*$/i.exec(heard);
  if (focus?.[1]) {
    const found = focus[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map(repo);
    const repos = found.filter((one) => one !== null);
    return repos.length === found.length && repos.length > 0
      ? { kind: "focus", repos }
      : null;
  }

  const said = /^no\s*,?\s+i said\s+(.+?)[.!?]*$/i.exec(heard);
  if (said?.[1]) return { kind: "correction", meant: clean(said[1]) };

  return matchNickname(heard, repo);
}

/** call airmouse "the hand thing", or: call airmouse the hand thing. */
function matchNickname(heard: string, repo: RepoOf): Command | null {
  const call = /^call\s+(.+?)[.!?]*$/i.exec(heard)?.[1];
  if (!call) return null;
  const quoted = /^(.+?)\s+["“'](.+?)["”']$/.exec(call);
  const article = /^(?:the\s+)?(.+?)\s+(the\s+.+)$/i.exec(call);
  const plain = /^(\S+)\s+(.+)$/.exec(call);
  const [spoken, nickname] = (quoted ?? article ?? plain)?.slice(1) ?? [];
  const found = spoken ? repo(spoken) : null;
  return found && nickname
    ? { kind: "nickname", repo: found, nickname: clean(nickname) }
    : null;
}

export type DraftsCommand =
  { kind: "file-all" } | Extract<Command, { kind: "file" | "drop" | "redo" }>;

/** "file them", "file the drafts", and what whisper makes of them ("file the draw"). */
const FILE_ALL =
  /^(?:file|fire|find)\s+(?:them(?:\s+all)?|(?:all\s+)?(?:the\s+)?(?:drafts?|draw(?:s|ing|ings)?|drafted|drafting))$/i;
const BARE_REDO = new RegExp(`^redo(?:\\s+(?:number\\s+)?(${NUMH}))?$`, "i");

/** The drafts command a whole piece of speech is, or null. Cheap: no repos needed. */
function draftsCommand(words: string): DraftsCommand | null {
  const heard = words
    .trim()
    .replace(/[’]/g, "'")
    .replace(/[.!?,;:\s]+$/, "")
    .replace(/\s+/g, " ");
  if (FILE_ALL.test(heard)) return { kind: "file-all" };
  const redo = BARE_REDO.exec(heard);
  if (redo) {
    return {
      kind: "redo",
      number: redo[1] ? toNumber(redo[1].toLowerCase()) : null,
      words: "",
    };
  }
  const command = matchCommand(heard, () => null);
  if (command?.kind === "file-all") return { kind: "file-all" };
  return command &&
    (command.kind === "file" ||
      command.kind === "drop" ||
      command.kind === "redo")
    ? command
    : null;
}

/**
 * A ramble said while drafts wait may be a drafts command, or a command and
 * then more. `rest` is what is left to draft: empty when the whole ramble is
 * the command, the words after it when it leads, the whole text when it isn't
 * one. The command is the longest leading clause that is one.
 */
export function splitDraftsCommand(text: string): {
  command: DraftsCommand | null;
  rest: string;
} {
  const whole = draftsCommand(text);
  if (whole) return { command: whole, rest: "" };
  const boundary = /[,.;]\s*|\s+and\s+/gi;
  let best: { command: DraftsCommand; rest: string } | null = null;
  for (const m of text.matchAll(boundary)) {
    const command = draftsCommand(text.slice(0, m.index));
    const rest = clean(
      text
        .slice(m.index + m[0].length)
        .replace(/^(?:and\s+)?(?:also\s*,?\s*)?/i, ""),
    );
    if (command && rest) best = { command, rest };
  }
  return best ?? { command: null, rest: text };
}
