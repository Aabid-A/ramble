// What a draft becomes on GitHub: the factory's Idea form as an issue body, or
// the same content as a comment (`.github/ISSUE_TEMPLATE/idea.yml`).
import type { Draft } from "@/lib/drafting";

export const directionLine =
  "- [ ] Direction is set: PRODUCT.md and this issue say what to build. Plan it without a grill session.";

/** The body shared by issues and comments; `cleaned` is the cleaned ramble text. */
export function draftBody(
  draft: Pick<Draft, "problem" | "wanted" | "limits">,
  cleaned: string,
  factory: boolean,
): string {
  const parts = [
    `### Problem\n\n${draft.problem.trim()}`,
    `### Wanted outcome\n\n${draft.wanted.trim()}`,
  ];
  const limits = draft.limits.trim();
  parts.push(`### Limits\n\n${limits === "" ? "_No response_" : limits}`);
  if (factory) parts.push(`### Direction\n\n${directionLine}`);
  parts.push(
    `<details>\n<summary>From a ramble</summary>\n\n${cleaned.trim()}\n\n</details>`,
  );
  return parts.join("\n\n");
}

/** `gh issue create` arguments. The `idea` label only goes on in factory repos, where it exists. */
export function createArgs(
  repo: string,
  title: string,
  body: string,
  factory: boolean,
): string[] {
  const args = [
    "issue",
    "create",
    "--repo",
    repo,
    "--title",
    title,
    "--body",
    body,
  ];
  if (factory) args.push("--label", "idea");
  return args;
}

export function commentArgs(
  repo: string,
  issue: number,
  body: string,
): string[] {
  return ["issue", "comment", String(issue), "--repo", repo, "--body", body];
}
