import { execFile } from "node:child_process";

export type Gh = (args: string[]) => Promise<string>;

export type GhErrorKind = "missing" | "signed-out" | "not-found" | "failed";

export class GhError extends Error {
  constructor(
    readonly kind: GhErrorKind,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export const ghMessages = {
  missing: "GitHub CLI isn't installed. Run `brew install gh`, then reload.",
  signedOut:
    "GitHub CLI isn't signed in. Run `gh auth login` in a terminal, then reload.",
  failed:
    "Couldn't reach GitHub. Run `gh auth status` in a terminal to check, then reload.",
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
          return reject(
            new GhError("missing", ghMessages.missing, { cause: error }),
          );
        }
        // gh's own words stay as the cause; the message is ours.
        const cause = new Error(stderr.trim().split("\n")[0] || error.message);
        if (/gh auth login|not logged in|authentication/i.test(stderr)) {
          return reject(
            new GhError("signed-out", ghMessages.signedOut, { cause }),
          );
        }
        if (/HTTP 404|Not Found/i.test(stderr)) {
          return reject(new GhError("not-found", "Not found.", { cause }));
        }
        reject(new GhError("failed", ghMessages.failed, { cause }));
      },
    );
  });
