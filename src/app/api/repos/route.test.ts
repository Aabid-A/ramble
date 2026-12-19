import { beforeEach, describe, expect, it, vi } from "vitest";

import { ghMessages } from "@/lib/repos/gh";
import { StoreError } from "@/lib/store";

type Callback = (error: Error | null, stdout: string, stderr: string) => void;

const { execFile, store } = vi.hoisted(() => ({
  execFile: vi.fn(),
  store: {
    readSettings: vi.fn(),
    readVocabulary: vi.fn(),
    writeVocabulary: vi.fn(),
  },
}));

vi.mock("node:child_process", () => ({ execFile }));
vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  store,
}));

import { GET } from "./route";

const refresh = () => new Request("http://localhost/api/repos?refresh=1");

function gh(handler: (args: string[], done: Callback) => void): void {
  execFile.mockImplementation(
    (_bin: string, args: string[], _opts: unknown, done: Callback) =>
      handler(args, done),
  );
}

beforeEach(() => {
  execFile.mockReset();
  store.readSettings.mockResolvedValue({
    pins: [],
    mutes: [],
    focus: ["radar"],
    historyOn: true,
    lastUpdateHeard: null,
  });
  store.readVocabulary.mockResolvedValue({
    seeds: [],
    corrections: {},
    nicknames: {},
  });
  store.writeVocabulary.mockReset();
});

describe("GET /api/repos", () => {
  const listing = JSON.stringify([
    {
      name: "radar",
      owner: { login: "me" },
      description: "d",
      pushedAt: new Date().toISOString(),
      isArchived: false,
    },
  ]);

  function recordedGh() {
    gh((args, done) => {
      if (args[0] === "repo") return done(null, listing, "");
      if (args[args.length - 1].endsWith("factory.json")) {
        return done(null, "{}", "");
      }
      done(new Error("404"), "", "gh: Not Found (HTTP 404)");
    });
  }

  it("returns the watched repos with factory and focus flags, and seeds the vocabulary", async () => {
    recordedGh();
    const res = await GET(refresh());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      repos: [
        {
          name: "radar",
          description: "d",
          factory: true,
          focused: true,
          seedWords: ["radar"],
        },
      ],
    });
    expect(store.writeVocabulary).toHaveBeenCalledWith({
      seeds: ["radar"],
      corrections: {},
      nicknames: {},
    });
  });

  it("serves the session cache until asked to refresh", async () => {
    recordedGh();
    await GET(refresh());
    const calls = execFile.mock.calls.length;
    await GET(new Request("http://localhost/api/repos"));
    expect(execFile.mock.calls.length).toBe(calls);
    await GET(refresh());
    expect(execFile.mock.calls.length).toBe(calls * 2);
  });

  it("returns the plain sign-in message when gh is signed out", async () => {
    gh((_args, done) =>
      done(new Error("exit 4"), "", "please run:  gh auth login"),
    );
    const res = await GET(refresh());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: ghMessages.signedOut,
      kind: "signed-out",
    });
  });

  it("returns the plain install message when gh is missing", async () => {
    gh((_args, done) =>
      done(
        Object.assign(new Error("spawn gh ENOENT"), { code: "ENOENT" }),
        "",
        "",
      ),
    );
    const res = await GET(refresh());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: ghMessages.missing,
      kind: "missing",
    });
  });

  it("hides gh's raw error behind a plain message", async () => {
    gh((_args, done) =>
      done(new Error("exit 1"), "", "dial tcp 10.0.0.1: i/o timeout"),
    );
    const res = await GET(refresh());
    expect(await res.json()).toEqual({
      error: ghMessages.failed,
      kind: "failed",
    });
  });

  it("names a corrupt settings file instead of failing with a 500 crash", async () => {
    store.readSettings.mockRejectedValue(
      new StoreError(
        "~/.ramble/settings.json isn't valid JSON. Fix or delete it, then reload.",
      ),
    );
    const res = await GET(refresh());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error:
        "~/.ramble/settings.json isn't valid JSON. Fix or delete it, then reload.",
      kind: "store",
    });
  });
});
