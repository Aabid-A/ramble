// The stage hologram and the stage panel end to end, on two recorded rambles whose
// events come from the real stages (tests/e2e/fixtures/stage-rambles.json, kept in
// step by src/app/_components/stage-panel/stages.test.ts). The routes are faked
// where they would call gh, whisper, `say` and the model.
import { join } from "node:path";

import { expect, test, type Page, type Route } from "@playwright/test";

import recorded from "./fixtures/stage-rambles.json";
import { listenIn, untilHeard } from "./mic";
import { wav } from "./wav";

const READ_BACK =
  "2 drafts: 1 for airmouse, 1 for minaara-landingpage. File them?";
const FRAMES = join(__dirname, "../../.artifacts/e2e/hologram");

const ramble = {
  audioId: "a1",
  cleaned: "",
  segments: [],
  repos: [],
  drafts: [],
  phase: "readback",
  say: READ_BACK,
};

type Stream = object[];

async function fake(page: Page, stream: Stream, reruns: unknown[] = []) {
  const json = (route: Route, body: unknown) => route.fulfill({ json: body });
  const ndjson = (route: Route, events: Stream) =>
    route.fulfill({
      contentType: "application/x-ndjson",
      body: events.map((e) => JSON.stringify(e)).join("\n") + "\n",
    });
  await listenIn(page);
  await page.route("**/api/repos**", (r) => json(r, { repos: [] }));
  await page.route("**/api/update", (r) =>
    json(r, {
      since: "2026-12-18T07:40:00Z",
      until: "2026-12-19T09:00:00Z",
      countLine: "Nothing new since 07:40 yesterday.",
      sentences: [],
      short: true,
      items: [],
      unchecked: [],
    }),
  );
  await page.route("**/api/speech", (r) =>
    r.fulfill({ body: wav(), contentType: "audio/wav" }),
  );
  await page.route("**/api/rambles", (r) => {
    const req = r.request();
    if (req.method() === "GET") return json(r, { ramble: null });
    if (req.headers()["content-type"]?.startsWith("application/json")) {
      const body = req.postDataJSON() as { rerun?: unknown };
      if (body.rerun) {
        reruns.push(body.rerun);
        return ndjson(r, stream);
      }
      return json(r, { say: "Okay.", ramble: null });
    }
    return ndjson(r, stream);
  });
}

const withSay = (events: Stream) => [
  ...events,
  { type: "say", say: READ_BACK, ramble },
];

async function ramble_(page: Page, beforeStop?: () => Promise<void>) {
  await page.goto("/");
  await expect(page.getByText(/No repos pushed/)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  await untilHeard(page); // before beforeStop: a paused clock can stall the start
  await beforeStop?.();
  await page.keyboard.press("Space");
}

const stage = (page: Page, name: string) =>
  page.locator(".sp-stage").filter({ hasText: new RegExp(`^${name}`, "i") });

test("the stage panel lists every stage's input, output, tokens and time", async ({
  page,
}) => {
  const reruns: unknown[] = [];
  await fake(page, withSay(recorded.clear), reruns);
  await ramble_(page);

  // Nothing waits on the hologram: the read-back comes as soon as drafting returns.
  await expect(page.getByText(`“${READ_BACK}”`)).toBeVisible();

  await page.getByRole("button", { name: /Stages/ }).click();
  const panel = page.locator("#stage-panel");
  await expect(panel.locator(".sp-stage")).toHaveCount(7);

  await expect(stage(page, "transcription")).toContainText("28 tokens · 1.9 s");
  await expect(stage(page, "transcription")).toContainText("Your recording");
  const cleaning = stage(page, "cleaning");
  await expect(cleaning).toContainText("2 ms");
  await expect(cleaning).toContainText(
    "So the hand thing needs a right click gesture, a two finger tap. Oh and the minaara landing page waitlist should ask for a name.",
  );
  await expect(cleaning).toContainText(
    "Corrected from your vocabulary: minara → minaara",
  );
  await expect(stage(page, "splitting")).toContainText(
    "2. The minaara landing page waitlist should ask for a name.",
  );
  await expect(stage(page, "repo matching")).toContainText("1. airmouse 0.98");
  await expect(stage(page, "issue matching")).toContainText(
    "1. airmouse #15 Right-click with a Gesture",
  );
  await expect(stage(page, "drafting")).toContainText("1,140 tokens · 2.4 s");
  await expect(stage(page, "speech")).toContainText(READ_BACK);

  // Editing a word re-runs the stages from cleaning with the correction.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Edit “thing,”" }).click();
  await page.getByLabel("“thing” should be").fill("think");
  await page.getByRole("button", { name: "Re-run from cleaning" }).click();
  await expect
    .poll(() => reruns)
    .toEqual([
      {
        audioId: "a1",
        transcription: recorded.clear[0]["text" as keyof object],
        heard: "thing",
        meant: "think",
      },
    ]);
});

for (const kind of ["clear", "close"] as const) {
  test(`the hologram plays a ${kind} ramble's stages, then settles`, async ({
    page,
  }) => {
    // Without the read-back the hologram plays every beat at its own pace; a fake
    // clock steps through the beats so each frame can be captured.
    test.slow();
    await page.clock.install();
    await fake(page, recorded[kind]);
    await ramble_(page, () => page.clock.pauseAt(Date.now() + 60_000));
    const holo = page.locator(".holo");
    const labels = [
      "Tokens",
      "Cleaning",
      "Splitting",
      "Matching repos",
      "Matching issues",
      "Drafting",
    ];
    for (const [i, label] of labels.entries()) {
      // The page's clock moves only when polled, and each step draws the
      // hologram's frames in software: a busy machine needs longer than 5 s.
      await expect
        .poll(
          async () => {
            await page.clock.runFor(200); // under the shortest beat, so none is missed
            return holo.locator(".holo-stage-name").textContent();
          },
          { intervals: [50], timeout: 30_000 },
        )
        .toBe(label);
      await page.locator(".vv-wrap").screenshot({
        path: `${FRAMES}/${kind}-${i + 1}-${label.toLowerCase().replace(" ", "-")}.png`,
        animations: "disabled",
      });
    }
    await expect(holo.locator(".holo-card")).toHaveCount(2);
    if (kind === "clear") {
      await expect(holo.locator(".holo-issue")).toHaveText(" → #15");
    } else {
      await expect(holo.locator(".holo-bars li[data-lead=true]")).toHaveCount(
        1,
      );
    }
  });
}

test("under reduced motion the stage panel alone shows the stages", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fake(page, withSay(recorded.close));
  await ramble_(page);
  await expect(page.getByText(`“${READ_BACK}”`)).toBeVisible();
  await expect(page.locator(".holo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Stages/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(stage(page, "repo matching")).toContainText("1. close: ");
});
