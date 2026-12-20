// The words a spoken answer is expected to use, to bias the transcription.

export type ExpectedFor =
  | { kind: "update" }
  | { kind: "reply" }
  | { kind: "ramble" }
  | { kind: "ramble-answer"; question?: string };

const DRAFT_COMMANDS = [
  "yes",
  "no",
  "file",
  "them",
  "the",
  "drafts",
  "drop",
  "redo",
  "cancel",
  "forget",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

/** For a drafts answer only the repos the question named are listed, not every watched one. */
export function expectedWords(
  p: ExpectedFor,
  repoNames: readonly string[],
): string[] {
  switch (p.kind) {
    case "update":
      return [
        "next",
        "repeat",
        "reply",
        "revise",
        "approve",
        "unblock",
        "drop",
        "yes",
        "no",
      ];
    case "reply":
      return ["yes", "no", "send", "change"];
    case "ramble-answer": {
      const question = (p.question ?? "").toLowerCase();
      const offered = repoNames.filter((n) =>
        question.includes(n.toLowerCase()),
      );
      return [...DRAFT_COMMANDS, ...offered];
    }
    default:
      return [];
  }
}
