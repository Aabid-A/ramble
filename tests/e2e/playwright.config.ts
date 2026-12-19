// End-to-end tests of the main screen: the real page in Chromium with a fake microphone.
// Run: npx playwright test -c tests/e2e/playwright.config.ts
import { defineConfig } from "@playwright/test";

const port = 4180;

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  outputDir: "../../.artifacts/e2e",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    permissions: ["microphone"],
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
  webServer: {
    command: `npx next dev --port ${port}`,
    cwd: "../..",
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
