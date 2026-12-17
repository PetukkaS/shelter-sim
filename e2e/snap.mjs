// Quick screenshot of one bundled shelter: node e2e/snap.mjs <Kerrostalo|Koulu|Kallio> <out.png> [view 0-2] [en]
import { chromium } from 'playwright';
import { preview } from 'vite';
const [name = 'Kerrostalo', out = 'e2e/out/snap.png', view = '0', lang = 'fi', w = '1440', h = '900'] = process.argv.slice(2);
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1.5 });
const p = await ctx.newPage();
await p.goto(server.resolvedUrls.local[0] + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click();
await p.click('text=' + (lang === 'en' ? 'Shelters' : 'Suojat'));
await p.locator('.menu .mmain', { hasText: new RegExp(name) }).first().click();
await p.waitForTimeout(300);
await p.locator('.viewtoggle button').nth(+view).click(); await p.waitForTimeout(150);
await p.screenshot({ path: out });
await browser.close(); server.httpServer.close();
