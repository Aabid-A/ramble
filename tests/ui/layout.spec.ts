// Layout and type: the page fits every width, controls are easy to hit, images are the right size,
// and text stays within a small, readable system.
import { CONTROLS, budgets, desktop, expect, ignore, open, phone, routes, test, widths } from './kit';

for (const route of routes) {
  for (const width of widths) {
    test(`layout ${route} ${width}px: fits the screen`, async ({ page }) => {
      await open(page, route, { width });
      const wide = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= limit) return [];
        return [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((e) => e.getBoundingClientRect().right > limit + 1)
          .slice(0, 5)
          .map((e) => (window as any).__ui.describe(e));
      });
      expect.soft(wide, 'these elements are wider than the screen').toEqual([]);

      const images = await page.evaluate((most) => {
        const out: string[] = [];
        for (const img of document.images) {
          const r = img.getBoundingClientRect();
          const src = img.currentSrc || img.src;
          if (r.width < 1 || !src || src.startsWith('data:') || /\.svg(\?|$)/i.test(src)) continue;
          const who = `${(window as any).__ui.describe(img)} ${src.split('/').pop()}`;
          if (r.top + scrollY > innerHeight * 1.5 && img.loading !== 'lazy') out.push(`${who}: below the first screen, add loading="lazy"`);
          if (img.complete && img.naturalWidth > r.width * devicePixelRatio * most && img.naturalHeight > r.height * devicePixelRatio * most) {
            out.push(`${who}: ${img.naturalWidth}px wide, shown at ${Math.round(r.width)}px. Serve a smaller file (srcset and sizes)`);
          }
        }
        return out;
      }, budgets.layout.maxImageOversize);
      expect.soft(images, 'images cost what they weigh').toEqual([]);
    });
  }

  test(`layout ${route}: controls are easy to hit on a phone`, async ({ page }) => {
    await open(page, route, { width: phone });
    const small = await page.evaluate(({ selector, min, ignored }) => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        const shown = el.getBoundingClientRect();
        if (shown.width < 1 || shown.height < 1 || getComputedStyle(el).visibility === 'hidden' || (el as HTMLButtonElement).disabled || (ignored && el.closest(ignored))) continue;
        // a link inside a sentence is exempt, as in WCAG 2.5.8
        const inSentence = [...(el.parentElement?.childNodes ?? [])].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        if (el.matches('a') && getComputedStyle(el).display === 'inline' && inSentence) continue;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2, reach = min / 2 - 1;
        if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue; // parked off screen until focused, like a skip link
        // the real hit area: where a finger lands, this control (or its label) must be what answers
        const hits = (x: number, y: number) => {
          const top = document.elementFromPoint(x, y);
          const label = top?.closest('label');
          return !!top && (el.contains(top) || (!!label && ((label as HTMLLabelElement).control === el || label.contains(el))));
        };
        const who = `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute('aria-label') || el.getAttribute('name') || '').trim().slice(0, 30)}"`;
        if (!hits(cx, cy)) out.push(`${who}: something covers it`);
        else if (![cx - reach, cx + reach].every((x) => hits(x, cy)) || ![cy - reach, cy + reach].every((y) => hits(cx, y))) out.push(`${who}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      return out;
    }, { selector: CONTROLS, min: budgets.layout.minTargetPx, ignored: ignore });
    expect(small, `the hit area must be at least ${budgets.layout.minTargetPx}px both ways: add padding, or extend it with an ::after { inset: -8px }`).toEqual([]);
  });

  test(`type ${route}: few faces, few sizes, readable lines`, async ({ page, measure }) => {
    const read = () => page.evaluate(({ ignored }) => {
      const seen = new Set<HTMLElement>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent?.trim() && n.parentElement) seen.add(n.parentElement);
      const families = new Set<string>(), sizes = new Set<number>(), text = new Set<string>();
      for (const el of seen) {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        // skip what nobody sees: hidden, screen-reader-only, inside a drawing
        if (r.width <= 1 || r.height <= 1 || s.visibility === 'hidden' || el.closest('svg, canvas, script, style, noscript, [aria-hidden="true"]') || (ignored && el.closest(ignored))) continue;
        const size = Math.round(parseFloat(s.fontSize) * 2) / 2;
        families.add(s.fontFamily.split(',')[0].trim().replace(/["']/g, ''));
        sizes.add(size);
        text.add(`${size}|${(window as any).__ui.describe(el)}`);
      }
      const lines: string[] = [], tight: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('p, li, blockquote, dd, figcaption')) {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (r.height < 1 || (ignored && el.closest(ignored))) continue;
        const size = parseFloat(s.fontSize), leading = parseFloat(s.lineHeight) || size * 1.2;
        const rows = Math.round(r.height / leading);
        if (rows < 3) continue; // too short to judge
        const perLine = Math.round(el.innerText.length / (rows - 0.5));
        const who = `${(window as any).__ui.describe(el)} "${el.innerText.trim().slice(0, 24)}…"`;
        lines.push(`${perLine}|${who}`);
        if (size < 24) tight.push(`${Math.round((leading / size) * 100) / 100}|${who}`);
      }
      const fields = [...document.querySelectorAll<HTMLElement>('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea')]
        .filter((el) => el.getBoundingClientRect().width > 0 && !(ignored && el.closest(ignored)))
        .map((el) => `${parseFloat(getComputedStyle(el).fontSize)}|${(window as any).__ui.describe(el)}`);
      return { families: [...families], sizes: [...sizes].sort((a, b) => a - b), text: [...text], lines, tight, fields };
    }, { ignored: ignore });
    const below = (rows: string[], limit: number) => rows.filter((row) => Number(row.split('|')[0]) < limit).map((row) => row.replace('|', 'px '));
    const b = budgets.type;

    await open(page, route, { width: desktop, motion: 'reduce' });
    const wide = await read();
    measure('typefaces', wide.families.length, b.maxFamilies, `Found ${wide.families.join(', ')}. Keep to the font tokens; form controls need font: inherit.`);
    measure('text sizes', wide.sizes.length, b.maxSizes, `Found ${wide.sizes.join(', ')}px. Use the type scale tokens.`);
    expect.soft(below(wide.text, b.minPx), `text smaller than ${b.minPx}px`).toEqual([]);
    expect.soft(wide.lines.filter((row) => Number(row.split('|')[0]) > b.maxLineChars).map((row) => row.replace('|', ' characters a line: ')), `lines longer than ${b.maxLineChars} characters are hard to read: set max-width: var(--measure)`).toEqual([]);
    expect.soft(wide.tight.filter((row) => Number(row.split('|')[0]) < b.minLineHeight).map((row) => row.replace('|', ' line-height: ')), `running text needs a line-height of at least ${b.minLineHeight}`).toEqual([]);

    await open(page, route, { width: phone, motion: 'reduce' });
    const narrow = await read();
    expect.soft(below(narrow.text, b.minPx), `text smaller than ${b.minPx}px on a phone`).toEqual([]);
    expect.soft(below(narrow.fields, b.minInputPx), `fields under ${b.minInputPx}px make iOS zoom the page on focus`).toEqual([]);
  });
}
