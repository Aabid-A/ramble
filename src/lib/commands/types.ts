import type { RepoRef } from "../store";

/** Which update item a command means; resolved against the update by `resolveTarget`. */
export type Target =
  | { kind: "current" }
  | { kind: "number"; n: number }
  | { kind: "repo"; repo: RepoRef };

/** Commands that are the whole utterance and carry nothing else. */
export type BareKind =
  | "next"
  | "repeat"
  | "stop"
  | "enough"
  | "yes"
  | "no"
  | "cancel"
  | "file-all"
  | "forget"
  | "history-on"
  | "history-off"
  | "try-again"
  | "focus-off";

export type Command =
  | { kind: BareKind }
  | { kind: "tell-more"; target: Target }
  | { kind: "approve"; target: Target }
  | { kind: "reply" | "revise" | "unblock"; target: Target; words: string }
  | { kind: "option"; target: Target; option: string }
  | { kind: "file"; numbers: number[] }
  | { kind: "drop"; numbers: number[] }
  /** `number` is null when redoing the read-back in front of the owner. */
  | { kind: "redo"; number: number | null; words: string }
  | { kind: "watch" | "mute"; repo: RepoRef }
  | { kind: "focus"; repos: RepoRef[] }
  | { kind: "nickname"; repo: RepoRef; nickname: string }
  /** "no I said X": the caller supplies the word that was misheard. */
  | { kind: "correction"; meant: string };

/** Commands that change `~/.ramble/` at once, with no yes. */
export type SettingsCommand =
  | { kind: "focus-off" | "history-on" | "history-off" }
  | Extract<Command, { kind: "watch" | "mute" }>
  | Extract<Command, { kind: "focus" | "nickname" | "correction" }>;

export type ParseResult =
  | Command
  /** Not a command: `forced` is true after "ramble:". */
  | { kind: "ramble"; text: string; forced: boolean }
  /** Not a command, during the update: speak `say`. */
  | { kind: "unrecognised"; say: string };

export type ParseContext = {
  /** All the owner's repos, not only watched ones: a repo named aloud is reached regardless. Commands naming another repo are not commands. */
  repos: RepoRef[];
  /** nickname → repo, as kept in the vocabulary. */
  nicknames: Record<string, string>;
  /** True while the update plays or a read-back waits for an answer. */
  duringUpdate: boolean;
};
