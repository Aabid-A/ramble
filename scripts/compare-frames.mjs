// Compose local captures at equal width using the browser already installed for the UI kit.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const [reference, build, output] = process.argv.slice(2);
if (!reference || !build || !output || process.argv.length !== 5) {
  throw new Error('Usage: node scripts/compare-frames.mjs reference.png build.png new-output.png');
}

const frames = await Promise.all([reference, build].map(async (file) => (await readFile(file)).toString('base64')));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const png = await page.evaluate(async (frames) => {
    const images = await Promise.all(frames.map((data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    }));
    const width = Math.min(...images.map((img) => img.width));
    const heights = images.map((img) => Math.round(img.height * width / img.width));
    const header = 36;
    const gap = 12;
    const canvas = document.createElement('canvas');
    canvas.width = 2 * width + gap;
    canvas.height = Math.max(...heights) + header;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111';
    ctx.font = '16px sans-serif';
    images.forEach((img, index) => {
      const x = index * (width + gap);
      ctx.fillText(index === 0 ? 'Reference' : 'Build', x, 24);
      ctx.drawImage(img, x, header, width, heights[index]);
      img.close();
    });
    return canvas.toDataURL('image/png').split(',')[1];
  }, frames);
  if (!png) throw new Error('The browser could not encode the comparison.');
  await writeFile(output, Buffer.from(png, 'base64'), { flag: 'wx' });
} finally {
  await browser.close();
}
