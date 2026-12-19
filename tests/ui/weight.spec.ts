// Weight: what the first view and the whole page download, by kind, and that heavy things wait their turn.
// Text is counted as gzip would deliver it. Budgets: tests/ui/budgets.json "weight".
import { budgets, desktop, expect, heaviest, open, routes, scenes, scrollTo, stops, test, weigh } from './kit';

for (const route of routes) {
  test(`weight ${route}: within budget`, async ({ page, measure }) => {
    const weights = weigh(page);
    await open(page, route, { width: desktop });
    await page.waitForTimeout(1000); // what loads when the browser goes idle counts too
    const first = await weights();
    const b = budgets.weight.firstViewKb;
    const engine = (await scenes(page)).length > 0; // a WebGL engine and its decoders get their own allowance
    const kb = (name: string, value: number, budget: number, fix: string) => measure(`first view: ${name}`, value, budget, fix, ' KB');
    kb('everything', first.kb.total, b.total, `Heaviest: ${heaviest(first)}.`);
    kb('code', first.kb.js, b.js + (engine ? b.engine : 0), `Heaviest: ${heaviest(first, 'js')}. Split by route, load the scene's engine only where there is a scene, drop what is unused.`);
    kb('styles', first.kb.css, b.css, 'Ship the CSS this page uses.');
    kb('fonts', first.kb.font, b.font, `Heaviest: ${heaviest(first, 'font')}. Subset to the characters you use; one variable file per family.`);
    kb('images', first.kb.image, b.image, `Heaviest: ${heaviest(first, 'image')}. AVIF or WebP, sized for the slot.`);
    kb('3D assets', first.kb.scene, b.scene, `Heaviest: ${heaviest(first, 'scene')}. Compress geometry (meshopt) and textures (KTX2), cut what the camera never sees.`);
    kb('video', first.kb.video, b.video, `Heaviest: ${heaviest(first, 'video')}. Shorter loop, lower bitrate, no audio track.`);

    // "near" is within half a screen: close enough that loading ahead is care, not waste
    const leadNear = await page.evaluate(() => [...document.querySelectorAll('[data-motion], canvas, video')].some((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < innerHeight * 1.5;
    }));
    const early = leadNear ? [] : first.files.filter((f) => f.kind === 'scene' || f.kind === 'video').map((f) => `${f.url} ${Math.round(f.kb)} KB`);
    expect.soft(early, 'downloaded before anything that needs it is near the screen: load models, textures and video when their section is half a screen away').toEqual([]);

    for (const y of await stops(page)) {
      await scrollTo(page, y);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
    const all = await weights();
    measure('whole page: everything', all.kb.total, budgets.weight.pageKb.total, `Heaviest: ${heaviest(all)}.`, ' KB');
    const fonts = all.files.filter((f) => f.kind === 'font');
    measure('font files', fonts.length, budgets.type.maxFontFiles, `Found ${fonts.map((f) => f.url).join(', ')}. One variable font per family replaces a file per weight.`);
    expect.soft(fonts.filter((f) => !/\.woff2(\?|$)/i.test(f.url)).map((f) => f.url), 'serve fonts as woff2 only').toEqual([]);
    expect.soft(fonts.filter((f) => /^https?:/.test(f.url)).map((f) => f.url), 'fonts from another host cost a new connection before text can render, and tell that host who visited: serve them yourself').toEqual([]);
    const legacy = all.files.filter((f) => /image\/(png|jpeg|gif|bmp)/.test(f.mime) && f.kb > budgets.assets.legacyImageKb).map((f) => `${f.url} ${Math.round(f.kb)} KB`);
    expect.soft(legacy, `PNG, JPEG and GIF over ${budgets.assets.legacyImageKb} KB: serve AVIF or WebP (and video instead of GIF)`).toEqual([]);
  });
}
