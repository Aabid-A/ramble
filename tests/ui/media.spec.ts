// Media and first paint: the page's own background is there from the first frame, every film shows
// something, and the faces the text asks for arrive. A page carried by its media fails quietly without these.
import { expect, open, routes, test, themes } from './kit';

const light = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['255', '255', '255']).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

for (const route of routes) {
  for (const theme of themes) {
    test(`media ${route} ${theme}: the first frame is the page's own colour`, async ({ page }) => {
      await open(page, route, { theme });
      const { first, last } = await page.evaluate(() => ({ first: (window as any).__ui.firstPaint, last: (window as any).__ui.canvas() }));
      expect(Math.abs(light(first ?? last) - light(last)) > 0.5 ? [`first frame ${first}, then ${last}`] : [],
        'the page flashes: set the background on html and body in the first CSS rule, before any script or late stylesheet').toEqual([]);
    });
  }

  test(`media ${route}: every film shows something`, async ({ page }) => {
    await open(page, route);
    const blank = await page.evaluate(() => [...document.querySelectorAll('video')]
      .filter((v) => v.getBoundingClientRect().width > 0)
      .flatMap((v) => {
        const who = `${(window as any).__ui.describe(v)} ${(v.currentSrc || v.src || '').split('/').pop()}`;
        if (v.error) return [`${who}: failed to load (error ${v.error.code})`];
        if (!v.poster && v.readyState < 2) return [`${who}: no poster and no frame yet`];
        return [];
      }));
    expect(blank, 'a film that shows nothing: fix its URL, and give every film a poster').toEqual([]);
  });

  test(`media ${route}: the typefaces the text asks for arrive`, async ({ page }) => {
    await open(page, route);
    const missing = await page.evaluate(() => {
      const used = new Map<string, string>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent?.trim() || !el || el.getBoundingClientRect().width < 1) continue;
        const family = getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '');
        if (!used.has(family)) used.set(family, (window as any).__ui.describe(el));
      }
      const faces = [...document.fonts];
      return [...used].filter(([family]) => {
        const mine = faces.filter((f) => f.family.replace(/["']/g, '') === family);
        return mine.length > 0 && !mine.some((f) => f.status === 'loaded');
      }).map(([family, who]) => `${family} (first used by ${who})`);
    });
    expect(missing, 'these typefaces never loaded, so the text fell back to another face: check the font URL and preload it').toEqual([]);
  });
}
