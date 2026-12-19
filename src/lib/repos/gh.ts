import { execFile } from "node:child_process";

export type Gh = (args: string[]) => Promise<string>;

export class GhError extends Error {
  constructor(
    readonly kind: "missing" | "signed-out" | "failed",
    message: string,
  ) {
    super(message);
  }
}

export const ghMessages = {
  missing: "GitHub CLI isn't installed. Run `brew install gh`, then reload.",
  signedOut:
    "GitHub CLI isn't signed in. Run `gh auth login` in a terminal, then reload.",
} as const;

/** Runs `gh` with an argument array; failures become a GhError a person can act on. */
export const runGh: Gh = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      "gh",
      args,
      { maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        if ("code" in error && error.code === "ENOENT") {
          return reject(new GhError("missing", ghMessages.missing));
        }
        if (/gh auth login|not logged in|authentication/i.test(stderr)) {
          return reject(new GhError("signed-out", ghMessages.signedOut));
        }
        reject(
          new GhError("failed", stderr.trim().split("\n")[0] || "gh failed."),
        );
      },
    );
  });
