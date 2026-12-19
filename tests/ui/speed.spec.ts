// Speed: the page paints fast, never blocks the main thread for long, and never jumps,
// even when images and fonts arrive late. Measure a production build: a dev server fails these, rightly.
import { budgets, expect, open, phone, quiet, routes, scenes, scrollTo, stops, test } from './kit';

test.describe.configure({ mode: 'default' }); // one at a time: timings are only fair without a neighbour in the same file
const b = budgets.speed;

for (const route of routes) {
  test(`speed ${route}: paints fast and stays responsive`, async ({ page, measure }) => {
    if (b.cpuSlowdown > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: b.cpuSlowdown });
    await open(page, route, { width: phone, height: 800 });
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => ({
      lcp: (window as any).__ui.lcp as number,
      longest: (window as any).__ui.longest as number,
      blocking: performance.getEntriesByType('resource').filter((r: any) => r.renderBlockingStatus === 'blocking' && r.initiatorType === 'script').map((r) => r.name.replace(location.origin, '')),
    }));
    measure('largest paint', m.lcp, b.lcpMs, 'Send the first screen in the HTML, preload its image and font, and load everything else after it.', 'ms');
    // starting a WebGL scene costs main-thread time that software rendering in CI inflates, so it gets its own, looser budget
    const scene = (await scenes(page)).length > 0;
    measure('longest main-thread task', m.longest, scene ? b.longTaskSceneMs : b.longTaskMs,
      'Split the work, defer what the first screen does not need, and move heavy parsing to a worker.'
        + (scene ? ' For the scene: decode models and textures in workers (KTX2, Draco, meshopt), upload textures over several frames, compile shaders before it is shown.' : ''), 'ms');
    expect.soft(m.blocking, 'these scripts hold back the first paint: add defer, or type="module"').toEqual([]);
  });

  test(`speed ${route}: nothing jumps, even on a slow connection`, async ({ page, measure }) => {
    // hold back images, fonts and video the way a slow connection does: their space must already be reserved
    await page.route('**/*', async (r) => {
      if (['image', 'font', 'media'].includes(r.request().resourceType())) await new Promise((done) => setTimeout(done, b.slowAssetMs));
      await r.continue().catch(() => {});
    });
    await open(page, route, { width: phone, height: 800 });
    for (const y of await stops(page)) {
      await scrollTo(page, y);
      await quiet(page);
    }
    const { cls, moved } = await page.evaluate(() => {
      const { cls, shifts } = (window as any).__ui as { cls: number; shifts: { value: number; who: string[] }[] };
      return { cls, moved: [...new Set(shifts.sort((x, y) => y.value - x.value).flatMap((s) => s.who))].slice(0, 5) };
    });
    measure('layout shift', cls, b.cls, `Reserve the space (width and height, or aspect-ratio) and give the fallback font the same metrics. Moved: ${moved.join(', ') || 'unknown'}.`);
  });
}
