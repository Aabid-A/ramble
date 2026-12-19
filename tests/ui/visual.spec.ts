// Visual regression: one committed screenshot per route, width and theme, taken with motion reduced.
// A UI change updates them on purpose (scripts/ui-check.sh --update) and the PR shows the image diff.
// Canvases and videos are masked (ui.config.json "visualMask"): their frames are not stable across machines.
import { expect, open, quiet, routes, scrollTo, slug, stops, test, themes, ui, widths } from './kit';

// Text renders differently per operating system, so baselines are made and compared on Linux (CI) only.
test.skip(process.platform !== 'linux' && !process.env.UI_VISUAL, 'visual baselines are Linux-only; set UI_VISUAL=1 to force');
const mask = (ui.visualMask ?? ['canvas', 'video']).join(', ');

for (const route of routes) {
  for (const width of widths) {
    for (const theme of themes) {
      test(`visual ${route} ${width}px ${theme}`, async ({ page }) => {
        await open(page, route, { width, theme, motion: 'reduce' });
        for (const y of await stops(page)) { await scrollTo(page, y); await page.waitForTimeout(150); } // lazy content loads on the way
        await scrollTo(page, 0);
        await quiet(page);
        await expect(page).toHaveScreenshot(`${slug(route)}-${width}-${theme}.png`, {
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
          maxDiffPixelRatio: 0.002,
          mask: mask ? [page.locator(mask)] : [],
        });
      });
    }
  }
}
