// UI checks from the code factory. Settings live in ui.config.json; run with scripts/ui-check.sh.
import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ui = JSON.parse(readFileSync('ui.config.json', 'utf8'));

export default defineConfig({
  testDir: 'tests/ui',
  // One baseline per screen, not per operating system: visual.spec.ts only runs on Linux.
  snapshotPathTemplate: 'tests/ui/__screenshots__/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  reporter: [['list'], ['./tests/ui/report.ts']],
  outputDir: '.artifacts/ui',
  use: {
    baseURL: ui.serve.url,
    trace: 'retain-on-failure',
    video: process.env.UI_VIDEO ? 'on' : 'off', // UI_VIDEO=1 records every test: the motion evidence for a PR
    // WebGL without a GPU, as in CI; and no scroll animation of the browser's own, so that a page that smooths
    // or redirects the wheel stands out on every operating system (motion.spec.ts)
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--disable-smooth-scrolling'] },
  },
  webServer: {
    command: ui.serve.command,
    url: ui.serve.url,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
