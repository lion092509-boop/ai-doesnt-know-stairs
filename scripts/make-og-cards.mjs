/**
 * Draws the 1200x630 share cards into public/og/. Run it only when a place, photo or floor count changes:
 *   npm install --no-save playwright-core && CHROME_PATH=/path/to/chrome node scripts/make-og-cards.mjs
 * PRETENDARD_CSS can point at a local copy of the font stylesheet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/og');
const FONT_CSS =
  process.env.PRETENDARD_CSS ||
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css';
const COLOR = { safe: '#1b6b4a', caution: '#a35410', trap: '#c83e2b' };

const html = (c) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${FONT_CSS}">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; display: grid; grid-template-columns: 640px 1fr; background: #fbfbf9; color: #16181a;
    font-family: 'Pretendard Variable', sans-serif; word-break: keep-all; }
  img { width: 640px; height: 630px; object-fit: cover; display: block; }
  div { padding: 60px 44px 52px 52px; display: flex; flex-direction: column; }
  h1 { font-size: 54px; line-height: 1.2; letter-spacing: -0.035em; text-wrap: balance; }
  p { margin-top: auto; font-size: 27px; color: #4a4d52; }
  strong { font-size: ${Math.min(88, Math.floor(620 / c.value.length))}px; line-height: 1.1; letter-spacing: -0.045em; color: ${COLOR[c.grade]}; white-space: nowrap; }
  small { margin-top: 40px; font-size: 24px; font-weight: 600; }
</style>
<img src="${pathToFileURL(path.join(ROOT, 'public/photos', `${c.photo}.jpg`))}">
<div><h1>${c.title}</h1><p>${c.kicker}</p><strong>${c.value}</strong>${c.og === 'home' ? '' : '<small>AI는 계단을 몰라요</small>'}</div>`;

const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ogCards } = await vite.ssrLoadModule('/src/pages/renderSite.tsx');
const cards = ogCards();
await vite.close();

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const tmp = path.join(OUT, '.card.html');
for (const card of cards) {
  fs.writeFileSync(tmp, html(card));
  await page.goto(pathToFileURL(tmp).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, `${card.og}.jpg`), type: 'jpeg', quality: 82 });
}
fs.rmSync(tmp);
await browser.close();
console.log(`[og] ${cards.length} cards`);
