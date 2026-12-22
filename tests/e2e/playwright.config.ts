// End-to-end tests of the main screen: the real page in Chromium with a fake microphone.
// Run: npx playwright test -c tests/e2e/playwright.config.ts
// scripts/check.sh runs it in full mode, and so does CI.
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

import { fakeMediaArgs } from "./browser";

const port = 4180;

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  // one browser at a time: the tests hear live audio and draw WebGL in software
  workers: 1,
  forbidOnly: !!process.env.CI,
  outputDir: "../../.artifacts/e2e",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    permissions: ["microphone"],
    launchOptions: { args: fakeMediaArgs },
  },
  webServer: {
    // The production build: `next dev` compiles on demand, and its "Compiling..."
    // badge is a second role="status". scripts/check.sh has already built it.
    command: `${process.env.E2E_BUILT ? "" : "npx next build && "}npx next start --port ${port}`,
    cwd: "../..",
    // as in ui.config.json: no real `gh`, and none of the owner's ~/.ramble.
    // No API key either: a route a test forgets to fake can't reach the model.
    env: {
      ANTHROPIC_API_KEY: "",
      HOME: join(__dirname, "../../.artifacts/e2e-home"),
      PATH: `${join(__dirname, "fakes")}:${process.env.PATH}`,
    },
    url: `http://localhost:${port}`,
    reuseExistingServer: false, // never test a server built from older code
    timeout: 180_000,
  },
});
