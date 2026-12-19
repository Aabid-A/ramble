// The main screen (design-references/STYLE.md, "Ramble"; direction A, Orbit): a near-black ground, the
// wordmark and count line in Plex Mono, actions in Inter. ui.config.json serves the page with a fake `gh`
// that lists no repos, so the empty state's words show. next/font names each face after its const in
// src/app/layout.tsx: antonio, inter, plexMono.
import { expect, open, test } from './kit';

test('home: dark ground, Plex Mono header, Inter actions, the empty state', async ({ page }) => {
  await open(page, '/');
  const brand = page.getByRole('heading', { level: 1, name: 'Ramble' });
  const start = page.getByRole('button', { name: /Start a ramble/ });
  await expect(brand).toBeVisible();
  await expect(page.getByRole('button', { name: /Play update/ })).toBeVisible();
  await expect(page.getByText("No repos pushed to in the last 30 days. Say 'watch' and a repo name.")).toBeVisible();

  const style = (el: Element) => {
    const s = getComputedStyle(el);
    return { family: s.fontFamily.split(',')[0].trim().replace(/["']/g, ''), size: parseFloat(s.fontSize), transform: s.textTransform };
  };
  const [mono, action] = await Promise.all([brand.evaluate(style), start.evaluate(style)]);
  expect(mono).toMatchObject({ family: 'plexMono', transform: 'uppercase' });
  expect(mono.size).toBeGreaterThanOrEqual(12);
  expect(action.family).toBe('inter');
  expect(action.size).toBeGreaterThanOrEqual(16);

  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
  expect(loaded).toEqual(expect.arrayContaining(['inter', 'plexMono']));

  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(ground).toBe('rgb(10, 10, 11)');
});
