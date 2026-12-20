import { parseRepoRef, refMatches, type RepoRef } from "../store";

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "the radar repo" → "radar". */
function strip(spoken: string): string {
  return spoken
    .trim()
    .replace(/^the\s+/i, "")
    .replace(/\s+repo(?:sitory)?$/i, "");
}

/**
 * Finds the repo a spoken name means: a nickname, then the whole name ("air
 * mouse" is airmouse), then a word of one name ("portfolio") when only one
 * repo has it. A nickname whose repo is not listed is skipped. Null when nothing or more than one repo fits.
 */
export function resolveRepo<T extends RepoRef>(
  spoken: string,
  repos: T[],
  nicknames: Record<string, string>,
): T | null {
  const heard = squash(strip(spoken));
  if (heard === "") return null;

  // A nickname may start with "the" ("the hand thing"), so try it unstripped too.
  const said = [heard, squash(spoken)];
  for (const [nickname, target] of Object.entries(nicknames)) {
    if (!said.includes(squash(nickname))) continue;
    const ref = parseRepoRef(target);
    const nicknamed = ref && repos.find((repo) => refMatches(ref, repo));
    if (nicknamed) return nicknamed;
  }

  const whole = repos.filter((repo) => squash(repo.name) === heard);
  if (whole.length === 1) return whole[0] ?? null;
  if (whole.length > 1) return null;

  const word = repos.filter((repo) =>
    repo.name
      .split(/[-_.]/)
      .some((part) => part.length > 1 && squash(part) === heard),
  );
  return word.length === 1 ? (word[0] ?? null) : null;
}
