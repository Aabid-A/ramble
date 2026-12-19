// Parse `gh` output and repo files at the edge into typed shapes.

export type ListedRepo = {
  name: string;
  owner: string;
  description: string;
  pushedAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses `gh repo list --json name,owner,description,pushedAt,isArchived`. */
export function parseRepoList(output: string): ListedRepo[] {
  const raw: unknown = JSON.parse(output);
  if (!Array.isArray(raw)) throw new Error("gh repo list: expected a list");
  const repos: ListedRepo[] = [];
  for (const item of raw) {
    if (!isRecord(item) || item.isArchived === true) continue;
    const { name, description, pushedAt, owner } = item;
    if (typeof name !== "string" || typeof pushedAt !== "string") continue;
    if (!isRecord(owner) || typeof owner.login !== "string") continue;
    repos.push({
      name,
      owner: owner.login,
      description: typeof description === "string" ? description.trim() : "",
      pushedAt,
    });
  }
  return repos;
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
