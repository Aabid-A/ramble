import { beforeEach, describe, expect, it, vi } from "vitest";

type Callback = (error: Error | null, stdout: string, stderr: string) => void;

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));

vi.mock("node:child_process", () => ({ execFile }));
vi.mock("@/lib/store", () => ({
  store: {
    readSettings: async () => ({
      pins: [],
      mutes: [],
      focus: [],
      historyOn: true,
      lastUpdateHeard: null,
    }),
  },
}));

import { GET } from "./route";

beforeEach(() => {
  execFile.mockReset();
});

describe("GET /api/repos", () => {
  it("returns the watched repos with their factory flag", async () => {
    execFile.mockImplementation(
      (_bin: string, args: string[], _opts: unknown, done: Callback) => {
        if (args[0] === "repo") {
          const repo = {
            name: "radar",
            owner: { login: "me" },
            description: "d",
            pushedAt: new Date().toISOString(),
            isArchived: false,
          };
          return done(null, JSON.stringify([repo]), "");
        }
        if (args[args.length - 1].endsWith("factory.json")) {
          return done(null, "{}", "");
        }
        done(new Error("404"), "", "gh: Not Found (HTTP 404)");
      },
    );
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      repos: [
        {
          name: "radar",
          description: "d",
          factory: true,
          seedWords: ["radar"],
        },
      ],
    });
  });

  it("returns the plain sign-in message when gh is signed out", async () => {
    execFile.mockImplementation(
      (_bin: string, _args: string[], _opts: unknown, done: Callback) =>
        done(
          new Error("exit 4"),
          "",
          "To get started with GitHub CLI, please run:  gh auth login",
        ),
    );
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error:
        "GitHub CLI isn't signed in. Run `gh auth login` in a terminal, then reload.",
      kind: "signed-out",
    });
  });
});
