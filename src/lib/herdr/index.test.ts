import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

type Callback = (error: Error | null, stdout: string, stderr: string) => void;

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("node:child_process", () => ({ execFile }));

import { HerdrError, listAgents, parseAgents, repoOfCwd } from "./index";

const recorded = readFileSync(
  join(__dirname, "fixtures", "hc-ls.json"),
  "utf8",
);

function hc(error: Error | null, stdout: string, stderr = "") {
  execFile.mockImplementation(
    (_bin: string, _args: string[], _opts: unknown, done: Callback) =>
      done(error, stdout, stderr),
  );
}

beforeEach(() => {
  execFile.mockReset();
});

describe("listAgents", () => {
  it("reads agents from hc ls --json, leaving out terminals with no status", async () => {
    hc(null, recorded);
    const agents = await listAgents();
    expect(execFile.mock.calls[0][0]).toBe("hc");
    expect(execFile.mock.calls[0][1]).toEqual(["ls", "--json"]);
    expect(agents.map((agent) => agent.status)).toEqual([
      "blocked",
      "done",
      "idle",
      "working",
      "error",
      "working",
      "working",
    ]);
    expect(agents[0]).toEqual({
      cwd: "/Users/owner/Documents/radar",
      status: "blocked",
      where: "dispatch radar / 1",
    });
  });

  it("returns no agents when hc isn't installed", async () => {
    hc(Object.assign(new Error("spawn hc ENOENT"), { code: "ENOENT" }), "");
    expect(await listAgents()).toEqual([]);
  });

  it("fails with a HerdrError when hc fails or answers oddly", async () => {
    hc(new Error("exit 1"), "", "server not running");
    await expect(listAgents()).rejects.toBeInstanceOf(HerdrError);
    expect(() => parseAgents("[]")).toThrow(HerdrError);
    expect(() => parseAgents("nope")).toThrow(HerdrError);
  });
});

describe("repoOfCwd", () => {
  const names = ["radar", "ramble", "Airmouse"];

  it("maps a Herdr worktree by the folder after worktrees/", () => {
    expect(
      repoOfCwd("/Users/me/.herdr/worktrees/ramble/agent-20-x", names),
    ).toBe("ramble");
    expect(repoOfCwd("/Users/me/.herdr/worktrees/notes/radar", names)).toBe(
      null,
    );
  });

  it("maps a checkout, or a folder inside one, ignoring case", () => {
    expect(repoOfCwd("/Users/me/Documents/radar", names)).toBe("radar");
    expect(repoOfCwd("/Users/me/Documents/ramble/src/lib", names)).toBe(
      "ramble",
    );
    expect(repoOfCwd("/Users/me/code/airmouse", names)).toBe("Airmouse");
    expect(repoOfCwd("/Users/me/Documents/notes", names)).toBe(null);
  });
});
