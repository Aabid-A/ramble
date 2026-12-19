import { formatRepoRef, refMatches, type RepoRef, type Store } from "../store";
import type { ParseResult, SettingsCommand } from "./types";

// Keyed by the union, so a kind added to SettingsCommand fails to compile until listed here.
const settingsKinds: Record<SettingsCommand["kind"], true> = {
  watch: true,
  mute: true,
  focus: true,
  "focus-off": true,
  nickname: true,
  correction: true,
  "history-on": true,
  "history-off": true,
};

export function isSettingsCommand(
  command: ParseResult,
): command is SettingsCommand {
  return command.kind in settingsKinds;
}

const without = (list: RepoRef[], repo: RepoRef) =>
  list.filter((one) => !refMatches(one, repo) && !refMatches(repo, one));
const withRepo = (list: RepoRef[], repo: RepoRef) => [
  ...without(list, repo),
  repo,
];

function spokenList(repos: RepoRef[]): string {
  const names = repos.map(formatRepoRef);
  const last = names.pop();
  return names.length === 0 ? (last ?? "") : `${names.join(", ")} and ${last}`;
}

/**
 * Saves a settings command to `~/.ramble/` at once and returns what to say.
 * `heard` is the word Ramble got wrong, for "no I said X"; without it nothing
 * is saved and Ramble asks which word. Deleting history ("forget that") is not
 * here: it waits for a yes.
 */
export async function applySettingsCommand(
  command: SettingsCommand,
  store: Store,
  heard: string | null = null,
): Promise<{ say: string }> {
  switch (command.kind) {
    case "watch":
      await store.updateSettings((s) => ({
        ...s,
        pins: withRepo(s.pins, command.repo),
        mutes: without(s.mutes, command.repo),
      }));
      return { say: `Watching ${formatRepoRef(command.repo)}.` };
    case "mute":
      await store.updateSettings((s) => ({
        ...s,
        pins: without(s.pins, command.repo),
        mutes: withRepo(s.mutes, command.repo),
      }));
      return { say: `Muted ${formatRepoRef(command.repo)}.` };
    case "focus":
      await store.updateSettings((s) => ({ ...s, focus: command.repos }));
      return { say: `Focus on ${spokenList(command.repos)}.` };
    case "focus-off":
      await store.updateSettings((s) => ({ ...s, focus: [] }));
      return { say: "Focus off." };
    case "history-on":
    case "history-off": {
      const historyOn = command.kind === "history-on";
      await store.updateSettings((s) => ({ ...s, historyOn }));
      return { say: historyOn ? "History on." : "History off." };
    }
    case "nickname":
      await store.updateVocabulary((v) => ({
        ...v,
        nicknames: {
          ...v.nicknames,
          [command.nickname.toLowerCase()]: formatRepoRef(command.repo),
        },
      }));
      return {
        say: `Got it: ${command.nickname} means ${formatRepoRef(command.repo)}.`,
      };
    case "correction": {
      if (heard === null || heard.trim() === "") {
        return { say: "Which word did I get wrong?" };
      }
      const wrong = heard.trim().toLowerCase();
      await store.updateVocabulary((v) => ({
        ...v,
        corrections: { ...v.corrections, [wrong]: command.meant },
      }));
      return { say: `Got it: ${wrong} means ${command.meant}.` };
    }
  }
}
