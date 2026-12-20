// Screenshots for v1.5: dimensions, adjacent drawing preview, partition preview, merged room, shared-wall drag; desktop and 390 px, FI and EN.
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';
const out = process.env.OUT ?? 'e2e/out/v15'; fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const two = JSON.parse(fs.readFileSync('e2e/out/fixtures2.json', 'utf8')).two;
fs.writeFileSync(`${out}/two.json`, JSON.stringify(two));
for (const [vp, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) for (const lang of ['fi', 'en']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: vp === 'phone' ? 2 : 1.5 });
  const p = await ctx.newPage(); const shot = (n) => p.screenshot({ path: `${out}/${vp}-${lang}-${n}.png` });
  await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click();
  await p.locator('header nav button').filter({ hasText: lang === 'en' ? 'Draw' : 'Piirrä' }).click(); await p.waitForSelector('[data-testid=editor]');
  await p.locator('input[data-testid=import-file]').setInputFiles(`${out}/two.json`); await p.waitForTimeout(400);
  const ctm = () => p.evaluate(() => { const m = document.querySelector('[data-hit=room][data-id=a]').getScreenCTM(); return { a: m.a, e: m.e, f: m.f }; });
  let c = await ctm(); const S = (x, y) => [c.e + x * c.a, c.f + y * c.a];
  await shot('1-two-rooms-dims');
  await p.locator('.tool').filter({ hasText: /^.?\s?(Huone|Room)$/ }).first().click(); c = await ctm();
  await p.mouse.move(...S(500, 100)); await p.mouse.down(); await p.mouse.move(...S(650, 250), { steps: 6 }); await p.waitForTimeout(200); await shot('2-adjacent-preview'); await p.mouse.up();
  await p.keyboard.press('Control+z');
  await p.locator('.tool').filter({ hasText: /(Väliseinä|Partition)/ }).first().click(); c = await ctm();
  await p.mouse.move(...S(400, 175), { steps: 3 }); await p.waitForTimeout(200); await shot('3-partition-preview');
  await p.keyboard.press('Escape');
  await p.locator('.tool').filter({ hasText: /(Valitse|Select)/ }).first().click(); c = await ctm();
  await p.mouse.click(...S(300, 175)); await p.waitForTimeout(200); await shot('4-shared-wall');
  await p.locator('[data-testid=merge-rooms]').click(); await p.waitForTimeout(250); await shot('5-merged');
  await ctx.close();
}
await browser.close(); await server.close();
