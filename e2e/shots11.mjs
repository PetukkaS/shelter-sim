// v1.1 screenshots: shelters in normal light and blackout, flashlight, partial lighting, cabinet, line cards,
// paired doors, instruments, failed and successful configurations, phone, English. Needs `npm run build`.
// Output: docs/screenshots/v1.1 (or OUT).
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';

const server = process.env.BASE ? null : await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = process.env.BASE ?? server.resolvedUrls.local[0];
const out = process.env.OUT ?? 'docs/screenshots/v1.1';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const stage = (p) => p.locator('[data-testid=stage]');
const ctl = (p, id) => p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
const camT = (p) => p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
async function page(w, h, fn, { scale = 1, lang } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  if (lang === 'en') await p.locator('header button.lang').click();
  await fn(p);
  if (errs.length) console.log('CONSOLE ERRORS', errs);
  await ctx.close();
}
const goTo = async (p, label) => { await p.click('nav >> text=/Suojat|Shelters/'); await p.locator('.menu .mmain', { hasText: label }).click(); await p.waitForSelector('[data-testid=stage] svg'); await p.waitForTimeout(250); };
const adv = (p, ms) => p.evaluate((m) => window.__suojasim.advance(m), ms);
const beamTo = async (p, id) => {
  const [x, y] = await p.evaluate((i) => { const c = window.__suojasim.layout().controls.find((k) => k.id === i); return [c.x, c.y]; }, id);
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)\s*scale\(([-\d.e]+)/.exec(await camT(p));
  const s = await stage(p).boundingBox();
  await p.mouse.move(s.x + Number(m[1]) + x * Number(m[3]), s.y + Number(m[2]) + y * Number(m[3]), { steps: 3 }); await p.waitForTimeout(300);
};
const setTo = async (p, id, st) => { for (let i = 0; i < 4; i++) { if ((await ctl(p, id).getAttribute('data-state')) === st) return; await ctl(p, id).dispatchEvent('click'); const c = p.locator(`g.chip[data-sid=${st}]`); if (await c.count()) await c.click(); } };
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const SHELTERS = [['Kerrostalo', 'apartment'], ['Koulu', 'school'], ['Kallio', 'hall']];

for (const [label, id] of SHELTERS) {
  await page(1440, 900, async (p) => { await goTo(p, label); await shot(p, `normal-${id}-1440`); });
  await page(1440, 900, async (p) => { await goTo(p, label); await p.locator('[data-testid=outage-btn]').click(); await adv(p, 300); await p.waitForTimeout(300); await shot(p, `blackout-${id}-1440`); });
  await page(1440, 900, async (p) => { await goTo(p, label); await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]'); await shot(p, `linecard-${id}-1440`); });
}
// viewport matrix for the default shelter
for (const [w, h] of [[1920, 1080], [1280, 720], [820, 1180], [390, 844]]) {
  await page(w, h, async (p) => { await shot(p, `normal-apartment-${w}`); await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]'); await shot(p, `linecard-apartment-${w}`); });
  await page(w, h, async (p) => { await p.locator('[data-testid=outage-btn]').click(); await adv(p, 300); await p.keyboard.press('f'); const s = await stage(p).boundingBox(); await p.mouse.move(s.x + s.width * 0.55, s.y + s.height * 0.55); await p.waitForTimeout(350); await shot(p, `flashlight-apartment-${w}`); });
}
// flashlight reveal on the largest shelter
await page(1440, 900, async (p) => { await goTo(p, 'Kallio'); await p.locator('[data-testid=outage-btn]').click(); await adv(p, 300); await p.keyboard.press('f'); await beamTo(p, 'IK1'); await shot(p, 'flashlight-hall-1440'); });
// partial lighting: generator running, selector on backup
await page(1440, 900, async (p) => { await p.locator('[data-testid=outage-btn]').click(); await adv(p, 300); await p.keyboard.press('f'); await beamTo(p, 'SK1'); await setTo(p, 'SK1', 'backup'); await beamTo(p, 'VG1'); await setTo(p, 'VG1', 'run'); await adv(p, 2000); await p.waitForTimeout(300); await shot(p, 'partial-generator-apartment-1440'); });
// cabinet, closed and open
await page(1440, 900, async (p) => {
  const b = await ctl(p, 'LK1').boundingBox();
  await p.screenshot({ path: `${out}/cabinet-closed.png`, clip: { x: b.x - 30, y: b.y - 30, width: b.width + 60, height: b.height + 60 } });
}, { scale: 4 });
// paired doors
await page(1440, 900, async (p) => {
  const a = await ctl(p, 'PO1').boundingBox(), b = await ctl(p, 'KO1').boundingBox();
  const x = Math.min(a.x, b.x) - 60, y = Math.min(a.y, b.y) - 60;
  await p.screenshot({ path: `${out}/doors-paired-closed.png`, clip: { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x + 60, height: Math.max(a.y + a.height, b.y + b.height) - y + 60 } });
}, { scale: 3 });
// instruments: failed configuration with abnormal readings, then a successful one
await page(1440, 900, async (p) => {
  await p.locator('nav >> text=/Haaste|Challenge/').click();
  await setTo(p, 'IK1', 'high'); await setTo(p, 'PO1', 'open'); await setTo(p, 'KO1', 'open'); await adv(p, 40000);
  await p.locator('[data-testid=modebar] .chip').nth(3).click(); await p.locator('[data-testid=activate]').click(); await p.waitForTimeout(300);
  await shot(p, 'failed-abnormal-instruments');
});
await page(1440, 900, async (p) => {
  await p.locator('nav >> text=/Haaste|Challenge/').click();
  for (const [id, st] of [['VJ1', 'closed'], ['VA1', 'closed'], ['PE2', 'closed'], ['PE1', 'closed'], ['IK1', 'off'], ['VV1', 'closed'], ['PL1', 'closed'], ['PO1', 'closed'], ['KO1', 'closed']]) await setTo(p, id, st);
  await p.locator('[data-testid=modebar] .chip', { hasText: 'Sulku' }).first().click(); await p.locator('[data-testid=activate]').click(); await p.waitForTimeout(300);
  await shot(p, 'success-config');
});
await page(1440, 900, async (p) => { await p.locator('[data-testid=outage-btn]').click(); await adv(p, 300); await shot(p, 'english-blackout'); }, { lang: 'en' });
await page(1440, 900, async (p) => { await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]'); await shot(p, 'english-linecard'); }, { lang: 'en' });
await browser.close(); await server?.close();
console.log('done', fs.readdirSync(out).length);
