// Screenshots for v1.3: three bundled shelters, three views, FI and EN, desktop and phone, normal and blackout.
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';
const out = process.env.OUT ?? 'e2e/out/v13'; fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const shelters = [['Kerrostalo', 'basement'], ['Koulu', 'school'], ['Kallio', 'rock']];
for (const [vp, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  for (const lang of ['fi', 'en']) {
    if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click().catch(() => {});
    for (const [name, key] of shelters) {
      await p.click('text=' + (lang === 'en' ? 'Shelters' : 'Suojat')).catch(() => {});
      await p.locator('.menu .mmain', { hasText: new RegExp(name === 'Kallio' ? 'Kallio|Rock' : name === 'Koulu' ? 'Koulu|School' : 'Kerrostalo|Apartment') }).first().click().catch(() => {});
      await p.waitForTimeout(250);
      for (const v of ['Kuva', 'Tunnukset', 'Piirustus']) {
        const btn = p.locator('.viewtoggle button').nth(['Kuva', 'Tunnukset', 'Piirustus'].indexOf(v));
        await btn.click().catch(() => {}); await p.waitForTimeout(120);
        if (lang === 'fi' || v === 'Kuva') await p.screenshot({ path: `${out}/${vp}-${lang}-${key}-${v}.png` });
      }
      await p.locator('.viewtoggle button').nth(0).click().catch(() => {});
    }
  }
  await ctx.close();
}
await browser.close(); server.httpServer.close();
