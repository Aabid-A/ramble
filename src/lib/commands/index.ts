export { applySettingsCommand, isSettingsCommand } from "./apply";
export { DIDNT_GET_THAT, parseCommand } from "./parse";
export { resolveRepo } from "./repo-names";
export { resolveTarget, type TargetResult } from "./targets";
export type {
  Command,
  ParseContext,
  ParseResult,
  SettingsCommand,
  Target,
} from "./types";
