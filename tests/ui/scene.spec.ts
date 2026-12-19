// 3D scenes and video: one WebGL context, a capped resolution, a frame budget, no wasted frames,
// and a picture in the scene's place when WebGL is missing. Routes without a scene skip these.
//
// What this cannot measure: frame rate. CI has no GPU, so the budgets below (draw calls, triangles,
// texture memory) stand in for it. Check the real thing on a mid-range phone (design-review).
import { budgets, expect, open, routes, scenes, scrollTo, snap, stops, test } from './kit';

// a 3x phone screen is the worst case for fill rate: the drawing buffer must cap its pixel ratio
test.use({ deviceScaleFactor: 3 });
const b = budgets.scene;

for (const route of routes) {
  test(`scene ${route}: stays inside its frame budget`, async ({ page, measure }) => {
    await open(page, route);
    for (const y of await stops(page)) { await scrollTo(page, y); await page.waitForTimeout(700); } // lazy scenes mount on the way
    const all = await scenes(page);
    test.skip(!all.length, 'no WebGL scene on this route');

    measure('WebGL contexts', all.length, b.maxContexts, `Found ${all.map((s) => s.who).join(', ')}. Draw every 3D element in one canvas: each context has its own memory, and browsers cap how many a page may hold.`);
    expect.soft(all.filter((s) => s.lost).map((s) => s.who), 'the WebGL context was lost: the scene asks for more memory than the browser gives').toEqual([]);
    for (const s of all) {
      if (s.cssWidth > 0) measure(`${s.who} pixel ratio`, s.width / s.cssWidth, b.maxDpr, 'Cap it: Math.min(devicePixelRatio, 2). Past 2x nobody sees the difference and the GPU pays for it.');
      measure(`${s.who} draw calls a frame`, s.maxDraws, b.drawCalls, 'Merge meshes that share a material, instance repeats, drop shadow and post-processing passes nobody would miss.');
      measure(`${s.who} triangles a frame`, s.maxTris, b.triangles, 'Decimate the model (gltf-transform simplify), and bake detail into normal maps.');
      measure(`${s.who} texture memory`, s.textureMb, b.textureMb, 'Use KTX2 textures, at most 2048px, and smaller render targets.', ' MB');
      measure(`${s.who} geometry memory`, s.geometryMb, b.geometryMb, 'Quantize and compress geometry (meshopt), and share buffers between instances.', ' MB');
    }
  });

  test(`scene ${route}: draws only when it has to`, async ({ page }) => {
    await open(page, route);
    const ys = await stops(page);
    let shown: number | null = null;
    for (const y of ys) {
      await scrollTo(page, y);
      await page.waitForTimeout(700);
      if ((await scenes(page)).some((s) => s.inView)) { shown = y; break; }
    }
    test.skip(shown === null, 'no WebGL scene on this route');

    // 1. a scene that looks the same from frame to frame should not be redrawn
    await page.waitForTimeout(budgets.motion.restAfterMs);
    const scene = (await scenes(page, true)).find((s) => s.inView)!;
    const view = page.viewportSize()!;
    const clip = { x: Math.max(0, scene.x), y: Math.max(0, scene.y), width: 0, height: 0 };
    clip.width = Math.min(view.width, scene.x + scene.cssWidth) - clip.x;
    clip.height = Math.min(view.height, scene.y + scene.cssHeight) - clip.y;
    const first = await snap(page, clip);
    await page.waitForTimeout(500);
    const second = await snap(page, clip);
    const busy = (await scenes(page)).filter((s) => s.inView && s.drawFrames > 5);
    expect.soft(first.equals(second) ? busy.map((s) => `${s.who} drew ${s.drawFrames} identical frames in half a second`) : [],
      'render on demand: draw a frame only when something changed (camera, animation, size)').toEqual([]);

    // 2. a scene nobody can see should not draw at all
    let checked = false;
    for (const y of ys) {
      await scrollTo(page, y);
      await page.waitForTimeout(400);
      if ((await scenes(page, true)).some((s) => s.inView)) continue;
      await page.waitForTimeout(500);
      const drawing = (await scenes(page)).filter((s) => s.draws > 0).map((s) => `${s.who} drew ${s.drawFrames} frames in half a second while off screen`);
      expect.soft(drawing, 'stop the render loop when the canvas leaves the viewport (IntersectionObserver)').toEqual([]);
      checked = true;
      break;
    }
    if (!checked) test.info().annotations.push({ type: 'not checked', description: 'the scene never leaves the screen on this route, so pausing off screen was not measured' });
  });

  test(`scene ${route}: shows a picture when WebGL is missing`, async ({ page, pixels }) => {
    await open(page, route);
    for (const y of await stops(page)) { await scrollTo(page, y); await page.waitForTimeout(700); }
    const hosts = [...new Set((await scenes(page)).map((s) => s.host).filter((i) => i >= 0))];
    test.skip(!(await scenes(page)).length, 'no WebGL scene on this route');
    expect.soft(hosts.length, 'the scene sits in no declared region: put data-motion="lead" on its container').toBeGreaterThan(0);

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      (window as any).__uiNoWebGL = true;
      try { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); } catch { /* no WebGPU here anyway */ }
    });
    await open(page, route);
    const blank: string[] = [];
    for (const i of hosts) {
      const host = page.locator('[data-motion]').nth(i);
      await host.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(700);
      const box = await host.boundingBox();
      const view = page.viewportSize()!;
      if (!box) { blank.push(`region ${i} is gone`); continue; }
      const clip = { x: Math.max(0, box.x), y: Math.max(0, box.y), width: 0, height: 0 };
      clip.width = Math.min(view.width, box.x + box.width) - clip.x;
      clip.height = Math.min(view.height, box.y + box.height) - clip.y;
      if (clip.width < 1 || clip.height < 1 || (await pixels.flatness(await snap(page, clip))) > 0.985) blank.push(await host.evaluate((el) => (window as any).__ui.describe(el)));
    }
    expect.soft(errors, 'the page throws when WebGL is missing: catch it and keep the poster').toEqual([]);
    expect.soft(blank, 'empty without WebGL: keep a poster image in the scene\'s place, and remove it only once the scene has drawn').toEqual([]);
  });

  test(`scene ${route}: videos are light on the page`, async ({ page }) => {
    await open(page, route);
    const problems = await page.evaluate(() => [...document.querySelectorAll('video')].flatMap((v) => {
      const out: string[] = [];
      if (v.autoplay && !v.muted) out.push('autoplays with sound: add muted');
      if (v.autoplay && !v.playsInline) out.push('add playsinline, or iOS opens it full screen');
      if (!v.poster) out.push('add a poster, so there is a picture before the first frame');
      if (!v.autoplay && v.preload === 'auto') out.push('preload="auto" downloads it before anyone presses play: use "metadata" or "none"');
      return out.map((m) => `${(window as any).__ui.describe(v)}: ${m}`);
    }));
    expect(problems, 'video rules').toEqual([]);
  });
}
