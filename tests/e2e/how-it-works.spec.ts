// The How it works view: a stage's diagram, its explanation and the last ramble's
// real values, and the way back to the main screen with the stage panel open.
import { expect, test, type Page } from "@playwright/test";

import { sampleRamble } from "../../src/app/how-it-works/sample";

const real = {
  ...sampleRamble,
  id: "real",
  transcription: { text: "Real words", ms: 1 },
  stages: sampleRamble.stages.map((s) =>
    s.stage === "splitting" ? { ...s, output: ["Real one.", "Real two."] } : s,
  ),
};

async function fake(page: Page, body: object) {
  await page.route("**/api/stats/last", (r) => r.fulfill({ json: body }));
  await page.route("**/api/repos**", (r) => r.fulfill({ json: { repos: [] } }));
  await page.route("**/api/rambles", (r) =>
    r.fulfill({ json: { ramble: null } }),
  );
  await page.route("**/api/update", (r) =>
    r.fulfill({
      json: {
        since: "2026-12-18T07:40:00Z",
        until: "2026-12-19T09:00:00Z",
        countLine: "Nothing new.",
        sentences: [],
        short: true,
        items: [],
        unchecked: [],
      },
    }),
  );
}

test("shows the diagram, the words, codes and sums of the last ramble", async ({
  page,
}) => {
  await fake(page, { ramble: real, historyOn: true });
  await page.goto("/how-it-works/repo-matching");
  await expect(
    page.getByRole("heading", { name: "Repo matching" }),
  ).toBeVisible();
  await expect(page.getByTestId("diagram").locator("svg")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your last ramble" }),
  ).toBeVisible();
  await expect(page.getByText("Sample", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Segment 2" }).click();
  const table = page.getByRole("table");
  await expect(
    table.getByRole("rowheader", { name: "airmouse" }),
  ).toBeVisible();
  await expect(table.getByText("ARMS")).toBeVisible();
  await expect(table.getByRole("cell", { name: "0.97" })).toBeVisible();
  await expect(page.getByText(/Clear winner: airmouse at 0.97/)).toBeVisible();
});

test("with no ramble or history off it shows a labelled sample and why", async ({
  page,
}) => {
  await fake(page, { ramble: null, historyOn: true });
  await page.goto("/how-it-works/repo-matching");
  await expect(page.getByText("Sample", { exact: true })).toBeVisible();
  await expect(page.getByText(/no ramble yet/i)).toBeVisible();

  await page.unroute("**/api/stats/last");
  await fake(page, { ramble: real, historyOn: false });
  await page.reload();
  await expect(page.getByText("Sample", { exact: true })).toBeVisible();
  await expect(page.getByText(/History is off/)).toBeVisible();
});

test("Back, Esc and browser back return to the main screen with the panel open", async ({
  page,
}) => {
  await fake(page, { ramble: real, historyOn: true });
  const toView = async () => {
    await page.goto("/");
    await page.getByRole("button", { name: /^Stages/ }).click();
    await page.goto("/how-it-works/cleaning");
  };

  await toView();
  await page.getByRole("link", { name: "Back to Ramble" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /^Stages/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await page.goto("/how-it-works/cleaning");
  await page.goBack();
  await expect(page.getByRole("button", { name: /^Stages/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await page.goForward();
  // the address changes before the view listens for Esc
  await expect(page.getByRole("heading", { name: "Cleaning" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /^Stages/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("fits a 375 px screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await fake(page, { ramble: real, historyOn: true });
  await page.goto("/how-it-works/repo-matching");
  await expect(page.getByTestId("diagram").locator("svg")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
