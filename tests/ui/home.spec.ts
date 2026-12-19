// Ramble's look on the home page (design-references/STYLE.md, "Ramble"): a near-black ground and the
// owner's three type roles, each set in its own self-hosted face that has actually loaded.
// next/font names each face after its const in src/app/layout.tsx: antonio, inter, plexMono.
import { expect, open, test } from './kit';

test('home: dark ground, Antonio display, Inter reading, Plex Mono label', async ({ page }) => {
  await open(page, '/');
  const display = page.getByRole('heading', { level: 1, name: 'Ramble' });
  const reading = page.getByText('Talk to your GitHub repos and code factory by voice.');
  const label = page.getByText('Runs on localhost');
  await expect(display).toBeVisible();

  const style = (el: Element) => {
    const s = getComputedStyle(el);
    return { family: s.fontFamily.split(',')[0].trim().replace(/["']/g, ''), weight: s.fontWeight, size: parseFloat(s.fontSize), transform: s.textTransform };
  };
  const [h1, body, mono] = await Promise.all([display.evaluate(style), reading.evaluate(style), label.evaluate(style)]);
  expect(h1).toMatchObject({ family: 'antonio', weight: '600' });
  expect(h1.size).toBeGreaterThanOrEqual(36);
  expect(body.family).toBe('inter');
  expect(body.size).toBeGreaterThanOrEqual(16);
  expect(mono).toMatchObject({ family: 'plexMono', transform: 'uppercase' });
  expect(mono.size).toBeGreaterThanOrEqual(12);

  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
  expect(new Set(loaded)).toEqual(new Set(['antonio', 'inter', 'plexMono']));

  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(ground).toBe('rgb(10, 10, 11)');
});
