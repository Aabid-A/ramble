// Parse `gh` output and repo files at the edge into typed shapes.
import { isRecord } from "@/lib/store";

import { GhError, ghMessages } from "./gh";

export type ListedRepo = {
  name: string;
  owner: string;
  description: string;
  pushedAt: string;
  archived: boolean;
};

export function unexpected(what: string, cause?: unknown): GhError {
  return new GhError("failed", ghMessages.failed, {
    cause: cause ?? new Error(what),
  });
}

export function parseJson(output: string, what: string): unknown {
  try {
    return JSON.parse(output);
  } catch (error) {
    throw unexpected(what, error);
  }
}

function parseRepo(item: unknown): ListedRepo | null {
  if (!isRecord(item)) return null;
  const { name, description, pushedAt, owner, isArchived } = item;
  if (typeof name !== "string" || typeof pushedAt !== "string") return null;
  if (!isRecord(owner) || typeof owner.login !== "string") return null;
  return {
    name,
    owner: owner.login,
    description: typeof description === "string" ? description.trim() : "",
    pushedAt,
    archived: isArchived === true,
  };
}

/** Parses `gh repo list --json name,owner,description,pushedAt,isArchived`. */
export function parseRepoList(output: string): ListedRepo[] {
  const raw = parseJson(output, "gh repo list");
  if (!Array.isArray(raw)) throw unexpected("gh repo list: expected a list");
  return raw.flatMap((item) => parseRepo(item) ?? []);
}

/** Parses `gh repo view --json name,owner,description,pushedAt,isArchived`. */
export function parseRepoView(output: string): ListedRepo {
  const repo = parseRepo(parseJson(output, "gh repo view"));
  if (!repo) throw unexpected("gh repo view: unexpected output");
  return repo;
}

/** Splits `radar-sweep`, `airMouse`, `my_repo` into lower-case words. */
export function nameParts(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.toLowerCase());
}

/** Words of the first `# Heading` in a README. */
export function readmeTitleWords(readme: string): string[] {
  const title = /^#\s+(.+)$/m.exec(readme)?.[1] ?? "";
  return title
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 1)
    .map((word) => word.toLowerCase());
}

/** Terms defined in GLOSSARY.md, written as `**Term**:` lines. */
export function glossaryTerms(glossary: string): string[] {
  return [...glossary.matchAll(/^\*\*(.+?)\*\*:\s*$/gm)].map((m) =>
    m[1].toLowerCase(),
  );
}
