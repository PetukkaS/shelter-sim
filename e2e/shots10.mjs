// v1.0 screenshots: all examples and views, line cards, door symbols, normal/outage/partial lighting, phone, English, editor.
// Needs `npm run build`. Output: docs/screenshots/v1.0 (or OUT). Uses the production build served by vite preview.
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';

let server = null; let base = process.env.BASE;
if (!base) { server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } }); base = server.resolvedUrls.local[0]; }
const out = process.env.OUT ?? 'docs/screenshots/v1.0';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function shot(name, w, h, fn, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 1, hasTouch: !!o.touch, isMobile: !!o.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', name, e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', name, m.text()); });
  await page.goto(base + (o.query ?? '?manualClock')); await page.waitForSelector(o.wait ?? '[data-testid=stage] svg'); await page.waitForTimeout(400);
  if (fn) await fn(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}
const SH = [['apartment', null, 'LK1'], ['school', 'Koulun yhteisösuoja', 'LK2'], ['rock', 'Kallioon louhittu', 'LK3']];
const pick = async (p, label) => { if (!label) return; await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: label }).click(); await p.waitForTimeout(450); };
const view = async (p, v) => { await p.click(`[data-view=${v}]`); await p.waitForTimeout(250); };
for (const [id, label] of SH) for (const v of ['kuva', 'tunnukset', 'piirustus']) await shot(`${id}-${v}-1440x900`, 1440, 900, async (p) => { await pick(p, label); await view(p, v); });
for (const [id, label, cab] of SH) await shot(`${id}-linecard-1440x900`, 1440, 900, async (p) => { await pick(p, label); await p.click(`[data-cid=${cab}]`); await p.locator('.col').nth(3).click(); await p.mouse.move(600, 20); });
await shot('door-types-catalogue-1440x900', 1440, 900, null, { query: '?catalogue', wait: '[data-testid=catalogue]' });
await shot('door-types-drawing-legend-1440x900', 1440, 900, async (p) => { await view(p, 'piirustus'); await p.click('[data-testid=legend-btn]'); });
await shot('apartment-normal-1440x900', 1440, 900, null);
await shot('apartment-outage-1440x900', 1440, 900, async (p) => { await p.click('[data-testid=outage-btn]'); await p.mouse.move(520, 380); await p.waitForTimeout(150); await p.mouse.move(540, 400); });
await shot('apartment-partial-backup-1440x900', 1440, 900, async (p) => {
  await p.click('[data-testid=outage-btn]');
  for (const [id, st] of [['SK1', 'backup'], ['VG1', 'run']]) { await p.locator(`g.ctl[data-cid=${id}]`).dispatchEvent('click'); const c = p.locator(`g.chip[data-sid=${st}]`); if (await c.count()) await c.click(); }
  await p.mouse.move(520, 380); await p.waitForTimeout(150); await p.mouse.move(540, 400);
});
await shot('rock-outage-1440x900', 1440, 900, async (p) => { await pick(p, 'Kallioon louhittu'); await p.click('[data-testid=outage-btn]'); await p.mouse.move(520, 380); await p.waitForTimeout(150); await p.mouse.move(560, 420); });
await shot('apartment-challenge-blackout-1440x900', 1440, 900, async (p) => {
  await p.click('nav >> text=Haaste');
  for (let i = 0; i < 4 && !(await p.locator('.ctitle').innerText()).includes('sähkökatkossa'); i++) await p.locator('.hud button', { hasText: 'Seuraava haaste' }).click();
  await p.evaluate(() => window.__suojasim.advance(10500)); await p.mouse.move(600, 360); await p.waitForTimeout(150); await p.mouse.move(620, 380);
});
await shot('apartment-card-phone-390x844', 390, 844, async (p) => { await p.click('[data-cid=LK1]').catch(() => {}); await p.click('[data-testid=card-btn]').catch(() => {}); }, { touch: true });
await shot('rock-phone-390x844', 390, 844, async (p) => { await pick(p, 'Kallioon louhittu'); }, { touch: true });
await shot('apartment-english-1440x900', 1440, 900, async (p) => { await p.click('header button.lang'); await p.click('[data-cid=LK1]'); await p.waitForTimeout(200); });
await shot('about-1440x900', 1440, 900, async (p) => { await p.locator('header button', { hasText: 'Tietoja' }).click(); });
await shot('editor-lines-1440x900', 1440, 900, async (p) => {
  await p.click('nav >> text=Suojat'); await p.locator('.menu button.mini').first().click();
  await p.waitForSelector('[data-testid=editor]'); await p.locator('.ptabs button', { hasText: 'Linjat' }).click(); await p.waitForTimeout(200);
});
await browser.close(); await server?.close();
console.log('screenshots in ' + out);
