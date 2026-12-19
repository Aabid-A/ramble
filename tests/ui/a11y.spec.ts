// Accessibility and structure: no axe violations in either theme, a clean document outline,
// and scenes and videos that say what they are.
import AxeBuilder from '@axe-core/playwright';
import { expect, open, routes, scrollTo, stops, test, themes, ui } from './kit';

// beyond WCAG: the structure rules that make a page read cleanly without seeing it
const STRUCTURE = ['heading-order', 'page-has-heading-one', 'empty-heading', 'landmark-one-main', 'landmark-no-duplicate-main', 'landmark-unique', 'region'];

for (const route of routes) {
  for (const theme of themes) {
    test(`a11y ${route} ${theme}: no axe violations`, async ({ page }) => {
      // reduced motion, so nothing is mid-fade while contrast is measured
      await open(page, route, { theme, motion: 'reduce' });
      let axe = new AxeBuilder({ page }).options({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
        rules: Object.fromEntries(STRUCTURE.map((id) => [id, { enabled: true }])),
      });
      for (const selector of ui.ignore ?? []) axe = axe.exclude(selector);
      const { violations } = await axe.analyze();
      const report = violations.map((v) => `${v.id}: ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`);
      expect(report, 'fix each rule below; the id links to its fix at dequeuniversity.com/rules/axe').toEqual([]);
    });
  }

  test(`a11y ${route}: scenes and videos say what they are`, async ({ page }) => {
    await open(page, route);
    for (const y of await stops(page)) { await scrollTo(page, y); await page.waitForTimeout(200); } // lazy scenes mount on the way
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('canvas, video:not([controls])')]
        .filter((el) => !el.closest('[aria-hidden="true"]') && !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')))
        .map((el) => (window as any).__ui.describe(el)));
    expect(unnamed, 'decoration gets aria-hidden="true"; a scene that carries meaning gets role="img" and an aria-label').toEqual([]);
  });
}
