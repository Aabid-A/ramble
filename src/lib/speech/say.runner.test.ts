import { execFile } from "node:child_process";

import { describe, expect, it, vi } from "vitest";

import { runProgram } from "./say";

// Replaces execFile so the test sees the options it is given. Calls back with no error.
vi.mock("node:child_process", () => ({
  execFile: vi.fn(
    (
      _file: string,
      _args: string[],
      _options: unknown,
      callback: (error: null) => void,
    ) => {
      callback(null);
    },
  ),
}));

describe("runProgram", () => {
  it("passes the argument array and a timeout to execFile", async () => {
    await runProgram("say", ["-o", "x.aiff", "--", "Hi"]);

    expect(execFile).toHaveBeenCalledWith(
      "say",
      ["-o", "x.aiff", "--", "Hi"],
      { timeout: 20_000 },
      expect.any(Function),
    );
  });
});
