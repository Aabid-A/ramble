import { beforeEach, describe, expect, it, vi } from "vitest";

import { ghMessages } from "@/lib/repos/gh";
import { StoreError } from "@/lib/store";

type Callback = (error: Error | null, stdout: string, stderr: string) => void;

const { execFile, store } = vi.hoisted(() => ({
  execFile: vi.fn(),
  store: {
    readSettings: vi.fn(),
    updateSettings: vi.fn(),
    updateVocabulary: vi.fn(),
  },
}));

vi.mock("node:child_process", () => ({ execFile }));
vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  store,
}));

import { GET, POST } from "./route";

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
    focus: [{ owner: null, name: "radar" }],
    historyOn: true,
    lastUpdateHeard: null,
    micChoice: null,
  });
  store.updateVocabulary.mockReset();
  store.updateSettings.mockReset();
});

const listing = JSON.stringify([
  {
    name: "radar",
    owner: { login: "me" },
    description: "d",
    pushedAt: new Date().toISOString(),
    isArchived: false,
  },
]);

function stubGhWithRadar() {
  gh((args, done) => {
    if (args[0] === "repo") return done(null, listing, "");
    if (args[args.length - 1].endsWith("factory.json")) {
      return done(null, "{}", "");
    }
    done(new Error("404"), "", "gh: Not Found (HTTP 404)");
  });
}

describe("GET /api/repos", () => {
  it("returns the watched repos with factory and focus flags, and seeds the vocabulary", async () => {
    stubGhWithRadar();
    const res = await GET(refresh());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      repos: [
        {
          fullName: "me/radar",
          name: "radar",
          owner: "me",
          description: "d",
          factory: true,
          focused: true,
          muted: false,
          seedWords: ["radar"],
          checkError: null,
          pushedAt: expect.any(String),
        },
      ],
    });
    const change = store.updateVocabulary.mock.calls[0][0];
    expect(
      change({ seeds: [], corrections: { heard: "meant" }, nicknames: {} }),
    ).toEqual({
      seeds: ["radar"],
      corrections: { heard: "meant" },
      nicknames: {},
    });
  });

  it("lists muted repos last, dimmed, so they can be watched again", async () => {
    store.readSettings.mockResolvedValue({
      pins: [],
      mutes: [{ owner: null, name: "old" }],
      focus: [],
      historyOn: true,
      lastUpdateHeard: null,
      micChoice: null,
    });
    stubGhWithRadar();
    const res = await GET(refresh());
    const { repos } = (await res.json()) as {
      repos: { fullName: string; muted: boolean }[];
    };
    expect(repos.map((r) => [r.fullName, r.muted])).toEqual([
      ["me/radar", false],
      ["old", true],
    ]);
  });

  it("serves the session cache until asked to refresh", async () => {
    stubGhWithRadar();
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
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: ghMessages.failed,
      kind: "failed",
    });
  });

  it("answers a corrupt settings file with a 500 that names it and the next step", async () => {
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

describe("POST /api/repos", () => {
  const post = (body: unknown) =>
    new Request("http://localhost/api/repos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("mutes and watches through the same settings change as the spoken command", async () => {
    const settings = { pins: [], mutes: [], focus: [], historyOn: true };
    store.readSettings.mockResolvedValue(settings);
    let saved: Record<string, unknown> = {};
    store.updateSettings.mockImplementation(async (change) => {
      saved = change(settings);
    });
    stubGhWithRadar();
    await POST(post({ action: "mute", repo: "me/radar" }));
    expect(saved.mutes).toEqual([{ owner: "me", name: "radar" }]);
    await POST(post({ action: "watch", repo: "me/radar" }));
    expect(saved.mutes).toEqual([]);
    expect(saved.pins).toEqual([{ owner: "me", name: "radar" }]);
  });

  it("toggles focus in and out of the focus list", async () => {
    const settings = {
      pins: [],
      mutes: [],
      focus: [{ owner: null, name: "airmouse" }],
      historyOn: true,
    };
    store.readSettings.mockResolvedValue(settings);
    let saved: Record<string, unknown> = {};
    store.updateSettings.mockImplementation(async (change) => {
      saved = change(settings);
    });
    stubGhWithRadar();
    await POST(post({ action: "focus", repo: "me/radar" }));
    expect(saved.focus).toEqual([
      { owner: null, name: "airmouse" },
      { owner: "me", name: "radar" },
    ]);
    await POST(post({ action: "focus", repo: "airmouse" }));
    expect(saved.focus).toEqual([]);
  });

  it("refuses a request it cannot read", async () => {
    const res = await POST(post({ action: "delete", repo: "me/radar" }));
    expect(res.status).toBe(400);
  });
});
