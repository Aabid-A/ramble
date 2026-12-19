import { describe, expect, it } from "vitest";

import { defaultSettings } from "@/lib/store";

import { GhError, type Gh } from "./gh";
import { listWatchedRepos } from "./index";

const now = new Date("2026-12-19T12:00:00Z");

// Recorded shape of `gh repo list --json name,owner,description,pushedAt,isArchived`.
const recorded = JSON.stringify([
  {
    name: "radar-sweep",
    owner: { login: "me" },
    description: "Radar UI ",
    pushedAt: "2026-12-18T10:00:00Z",
    isArchived: false,
  },
  {
    name: "airmouse",
    owner: { login: "me" },
    description: "",
    pushedAt: "2026-12-01T10:00:00Z",
    isArchived: false,
  },
  {
    name: "old-cv",
    owner: { login: "me" },
    description: "CV",
    pushedAt: "2026-06-01T10:00:00Z",
    isArchived: false,
  },
  {
    name: "stale-pin",
    owner: { login: "me" },
    description: null,
    pushedAt: "2025-01-01T10:00:00Z",
    isArchived: false,
  },
  {
    name: "archived",
    owner: { login: "me" },
    description: "x",
    pushedAt: "2026-12-18T10:00:00Z",
    isArchived: true,
  },
]);

const files: Record<string, string> = {
  "repos/me/radar-sweep/contents/factory.json": "{}",
  "repos/me/radar-sweep/contents/README.md": "# Radar Sweep\n\ntext",
  "repos/me/radar-sweep/contents/GLOSSARY.md":
    "**Sweep**:\nA pass.\n\n**Blip**:\nA dot.\n",
};

const gh: Gh = async (args) => {
  if (args[0] === "repo") return recorded;
  const path = args[args.length - 1];
  const file = files[path];
  if (file === undefined) throw new GhError("failed", "Not Found");
  return file;
};

const names = async (settings = defaultSettings) =>
  (await listWatchedRepos(settings, { gh, now })).map((r) => r.name);

describe("listWatchedRepos", () => {
  it("watches repos pushed to in the last 30 days and skips archived ones", async () => {
    expect(await names()).toEqual(["radar-sweep", "airmouse"]);
  });

  it("adds pins and removes mutes", async () => {
    expect(
      await names({
        ...defaultSettings,
        pins: ["old-cv"],
        mutes: ["airmouse"],
      }),
    ).toEqual(["radar-sweep", "old-cv"]);
  });

  it("with focus on, counts only the focus repos", async () => {
    expect(await names({ ...defaultSettings, focus: ["old-cv"] })).toEqual([
      "old-cv",
    ]);
  });

  it("carries description, factory flag and seed words", async () => {
    const [radar, airmouse] = await listWatchedRepos(defaultSettings, {
      gh,
      now,
    });
    expect(radar).toMatchObject({ description: "Radar UI", factory: true });
    expect(radar.seedWords).toEqual(["radar", "sweep", "blip"]);
    expect(airmouse).toMatchObject({ factory: false, seedWords: ["airmouse"] });
  });

  it("passes on a signed-out gh", async () => {
    const signedOut: Gh = async () => {
      throw new GhError(
        "signed-out",
        "GitHub CLI isn't signed in. Run `gh auth login` in a terminal, then reload.",
      );
    };
    await expect(
      listWatchedRepos(defaultSettings, { gh: signedOut, now }),
    ).rejects.toThrow(/gh auth login/);
  });
});
