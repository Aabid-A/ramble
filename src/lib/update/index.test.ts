import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { Hc } from "@/lib/herdr";
import { GhError, ghMessages, type Gh } from "@/lib/repos/gh";
import { defaultSettings, type Settings } from "@/lib/store";

import { gatherUpdate, markHeard } from "./index";

const fixture = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8");

const recorded: Record<string, string> = {
  radar: fixture("update/fixtures/radar.json"),
  "portfolio-website": fixture("update/fixtures/portfolio-website.json"),
  ramble: JSON.stringify({
    data: {
      viewer: { login: "Aabid-A" },
      repository: {
        defaultBranchRef: {
          name: "main",
          target: { statusCheckRollup: { state: "SUCCESS" } },
        },
        openPullRequests: { nodes: [] },
        openIssues: {
          nodes: [
            {
              number: 23,
              title: "Clean, split and match a ramble in code",
              url: "https://github.com/Aabid-A/ramble/issues/23",
              labels: { nodes: [{ name: "in-progress" }] },
            },
          ],
        },
        mergedPullRequests: { nodes: [] },
        closedIssues: { nodes: [] },
      },
    },
  }),
};
const herdrOutput = fixture("herdr/fixtures/hc-ls.json");

// The Mac's local time, so the spoken times read the same in any time zone.
const now = new Date(2026, 11, 19, 10, 0);
const lastHeard = new Date(2026, 11, 18, 7, 40);

const watchedRepo = (name: string, extra: object = {}) => ({
  fullName: `Aabid-A/${name}`,
  name,
  owner: "Aabid-A",
  focused: false,
  checkError: null,
  ...extra,
});

const repos = [
  watchedRepo("radar"),
  watchedRepo("portfolio-website"),
  watchedRepo("ramble"),
  watchedRepo("airmouse", { checkError: "Couldn't check airmouse" }),
  watchedRepo("broken"),
];

/** A fake `gh` answering the update query from the recorded responses. */
const recordedGh: Gh = async (args) => {
  const name = args.find((arg) => arg.startsWith("name="))?.slice(5) ?? "";
  if (recorded[name]) return recorded[name];
  throw new GhError("failed", ghMessages.failed);
};

function gather(
  options: {
    gh?: Gh;
    hc?: Hc;
    settings?: Partial<Settings>;
    watched?: typeof repos;
  } = {},
) {
  const settings = {
    ...defaultSettings,
    lastUpdateHeard: lastHeard.toISOString(),
    ...options.settings,
  };
  return gatherUpdate({
    gh: options.gh ?? recordedGh,
    hc: options.hc ?? (async () => herdrOutput),
    watched: async () => options.watched ?? repos,
    store: { readSettings: async () => settings },
    now: () => now,
  });
}

describe("gatherUpdate", () => {
  it("puts GitHub and Herdr items in their parts and words them exactly", async () => {
    const update = await gather();
    expect(update.since).toBe(lastHeard.toISOString());
    expect(update.until).toBe(now.toISOString());
    expect(update.unchecked).toEqual(["airmouse", "broken"]);
    expect(update.countLine).toBe(
      "Since 07:40 yesterday: 11 need you, 4 in flight, 2 done.",
    );
    expect(update.items.map((item) => item.sentence)).toEqual([
      "1. radar: CI is failing on main.",
      "2. radar: a Herdr agent is blocked on 'dispatch radar / 1'.",
      "3. radar: plan PR 140 has 2 decisions for you.",
      // A draft plan PR still has the owner's decisions.
      "4. radar: plan PR 146 has 1 decision for you.",
      "5. radar: PR 141, 'Speed up the sweep', is waiting for your review.",
      "6. radar: PR 145, 'Bump the parser', is waiting for your review.",
      "7. radar: issue 132, 'Judge promising papers as startup ideas', needs you.",
      "8. portfolio-website: plan PR 25 has 2 decisions for you.",
      "9. portfolio-website: PR 21, 'Land at dawn: Built's prints and the contact plate', is waiting for your review.",
      "10. portfolio-website: PR 13, 'Make the waitlist insert-only', is waiting for your review.",
      "11. airmouse: a Herdr agent is blocked on 'dispatch airmouse / #51 update'.",
      "radar: an agent is working on issue 137, 'Add the Haiku judge'.",
      "radar: an agent is working on PR 143, 'Redraw the sweep arm'.",
      "ramble: an agent is working on issue 23, 'Clean, split and match a ramble in code'.",
      "ramble: a Herdr agent is working on 'tidy the store'.",
      "radar: merged 'Keep the sweep under a second'.",
      "radar: closed 'Drop the RSS feed'.",
    ]);
    // Read in full this would pass a minute: In flight and Done become counts.
    expect(update.short).toBe(true);
    expect(update.sentences).toEqual([
      "Since 07:40 yesterday: 11 need you, 4 in flight, 2 done.",
      "Couldn't check airmouse.",
      "Couldn't check broken.",
      ...update.items.slice(0, 11).map((item) => item.sentence),
      "4 in flight and 2 done; the full list is on screen.",
      "That's everything since 07:40 yesterday.",
    ]);
    expect(
      update.items.map((item) => [item.part, item.kind, item.fullName]),
    ).toEqual([
      ["needs-you", "ci-failing", "Aabid-A/radar"],
      ["needs-you", "herdr-blocked", "Aabid-A/radar"],
      ["needs-you", "decisions", "Aabid-A/radar"],
      ["needs-you", "decisions", "Aabid-A/radar"],
      ["needs-you", "review", "Aabid-A/radar"],
      ["needs-you", "review", "Aabid-A/radar"],
      ["needs-you", "needs-human", "Aabid-A/radar"],
      ["needs-you", "decisions", "Aabid-A/portfolio-website"],
      ["needs-you", "review", "Aabid-A/portfolio-website"],
      ["needs-you", "review", "Aabid-A/portfolio-website"],
      ["needs-you", "herdr-blocked", "Aabid-A/airmouse"],
      ["in-flight", "in-progress", "Aabid-A/radar"],
      ["in-flight", "agent-pr", "Aabid-A/radar"],
      ["in-flight", "in-progress", "Aabid-A/ramble"],
      ["in-flight", "herdr-working", "Aabid-A/ramble"],
      ["done", "merged", "Aabid-A/radar"],
      ["done", "closed", "Aabid-A/radar"],
    ]);
    expect(update.items[4]).toMatchObject({
      number: 141,
      url: "https://github.com/Aabid-A/radar/pull/141",
      sentence:
        "5. radar: PR 141, 'Speed up the sweep', is waiting for your review.",
    });
  });

  it("asks each repo once, all at the same time", async () => {
    let inFlight = 0;
    let most = 0;
    const calls: string[][] = [];
    const gh: Gh = async (args) => {
      calls.push(args);
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return recordedGh(args);
    };
    await gather({ gh });
    // airmouse already failed in the repo catalog; the other four are asked.
    expect(calls).toHaveLength(4);
    expect(most).toBe(4);
    expect(calls[0].slice(0, 2)).toEqual(["api", "graphql"]);
    expect(calls[0]).toContain(`since=${lastHeard.toISOString()}`);
  });

  it("covers the last 24 hours the first time", async () => {
    const calls: string[][] = [];
    const update = await gather({
      settings: { lastUpdateHeard: null },
      gh: async (args) => {
        calls.push(args);
        return recordedGh(args);
      },
    });
    const dayBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    expect(update.since).toBe(dayBefore.toISOString());
    expect(calls[0]).toContain(`since=${dayBefore.toISOString()}`);
    expect(update.countLine).toMatch(/^Since 10:00 yesterday: /);
  });

  it("narrows to the focused repos when focus is on", async () => {
    const update = await gather({
      settings: { focus: [{ owner: null, name: "ramble" }] },
      watched: repos.map((repo) => ({
        ...repo,
        focused: repo.name === "ramble",
      })),
    });
    expect(update.sentences).toEqual([
      "Since 07:40 yesterday: 0 need you, 2 in flight, 0 done.",
      "ramble: an agent is working on issue 23, 'Clean, split and match a ramble in code'.",
      "ramble: a Herdr agent is working on 'tidy the store'.",
      "That's everything since 07:40 yesterday.",
    ]);
  });

  it("gives no Herdr items and no error when hc isn't installed", async () => {
    const update = await gather({ hc: async () => null });
    expect(update.items.some((item) => item.kind.startsWith("herdr"))).toBe(
      false,
    );
    expect(update.unchecked).toEqual(["airmouse", "broken"]);
  });

  it("says Herdr couldn't be checked when hc fails, and keeps GitHub's items", async () => {
    const update = await gather({ hc: async () => "not json" });
    expect(update.unchecked).toEqual(["airmouse", "broken", "Herdr"]);
    expect(update.sentences).toContain("Couldn't check Herdr.");
    expect(update.items.length).toBeGreaterThan(0);
  });

  it("stops the whole update when gh is signed out", async () => {
    const gh: Gh = async () => {
      throw new GhError("signed-out", ghMessages.signedOut);
    };
    await expect(gather({ gh })).rejects.toMatchObject({ kind: "signed-out" });
  });

  it("says nothing is new when nothing happened", async () => {
    const update = await gather({
      watched: [watchedRepo("ramble")],
      hc: async () => null,
      gh: async () =>
        JSON.stringify({
          data: { viewer: { login: "Aabid-A" }, repository: {} },
        }),
    });
    expect(update.sentences).toEqual(["Nothing new since 07:40 yesterday."]);
    expect(update.items).toEqual([]);
  });
});

describe("gatherUpdate when nothing answers", () => {
  it("doesn't say nothing is new when every repo failed", async () => {
    const update = await gather({
      watched: [watchedRepo("broken")],
      hc: async () => null,
    });
    expect(update.countLine).toBe("Couldn't check any repo.");
    expect(update.sentences).toEqual(["Couldn't check broken."]);
  });
});

describe("markHeard", () => {
  function fakeStore(lastUpdateHeard: string | null) {
    let settings: Settings = { ...defaultSettings, lastUpdateHeard };
    return {
      updateSettings: vi.fn(async (change: (s: Settings) => Settings) => {
        settings = change(settings);
      }),
      get settings() {
        return settings;
      },
    };
  }

  it("saves the time the update was gathered", async () => {
    const store = fakeStore(null);
    await markHeard(now, store);
    expect(store.settings.lastUpdateHeard).toBe(now.toISOString());
  });

  it("never moves the last-heard time back", async () => {
    const store = fakeStore(now.toISOString());
    const before = store.settings;
    await markHeard(lastHeard, store);
    expect(store.settings).toBe(before);
  });
});
