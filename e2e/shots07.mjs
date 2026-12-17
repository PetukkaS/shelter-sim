// v0.7 screenshots: every bundled shelter in all three views, catalogue, selection, editor, phone, English.
// Needs `npm run build` (serves dist/ itself unless BASE is set). Output: docs/screenshots/v0.7 (or OUT).
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';

let server = null; let base = process.env.BASE;
if (!base) { server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } }); base = server.resolvedUrls.local[0]; }
const out = process.env.OUT ?? 'docs/screenshots/v0.7';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function shot(name, w, h, fn, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 1, hasTouch: !!o.touch, isMobile: !!o.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.goto(base + (o.query ?? '')); await page.waitForSelector(o.wait ?? '[data-testid=stage] svg'); await page.waitForTimeout(400);
  if (fn) await fn(page);
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}
const SHELTERS = [['apartment', null], ['school', 'Koulun yhteisösuoja'], ['hall', 'Kallioon louhittu']];
const pickShelter = async (p, label) => { if (!label) return; await p.click('text=Suojat'); await p.click(`text=${label}`); await p.waitForTimeout(500); };
const view = async (p, v) => { await p.click(`[data-view=${v}]`); await p.waitForTimeout(250); };
for (const [id, label] of SHELTERS) for (const v of ['kuva', 'tunnukset', 'piirustus']) {
  await shot(`${id}-${v}-1440x900`, 1440, 900, async (p) => { await pickShelter(p, label); await view(p, v); });
}
await shot('apartment-selected-1440x900', 1440, 900, async (p) => { await p.click('[data-cid=IK1]'); await p.locator('.insp-states button[data-sid=high]').click(); await p.click('[data-cid=PE1]'); await p.locator('g.chip[data-sid=open]').click(); await p.click('[data-cid=VA1]'); await p.click('[data-cid=GA1]', { force: true }); await p.mouse.move(700, 300); });
await shot('apartment-legend-drawing-1440x900', 1440, 900, async (p) => { await view(p, 'piirustus'); await p.click('[data-testid=legend-btn]'); });
await shot('apartment-challenge-1440x900', 1440, 900, async (p) => { await p.click('nav >> text=Haaste'); await p.locator('button', { hasText: 'Seuraava haaste' }).click(); await p.waitForTimeout(300); });
await shot('catalogue-1440x900', 1440, 900, null, { query: '?catalogue', wait: '[data-testid=catalogue]' });
await shot('editor-equipment-1440x900', 1440, 900, async (p) => {
  await p.click('nav >> text=Piirrä'); await p.waitForSelector('[data-testid=editor]');
  const s = await p.locator('[data-testid=stage]').boundingBox();
  await p.locator('.tool', { hasText: 'Huone' }).click();
  await p.mouse.move(s.x + 120, s.y + 140); await p.mouse.down(); await p.mouse.move(s.x + 400, s.y + 300, { steps: 4 }); await p.mouse.move(s.x + 640, s.y + 400, { steps: 4 }); await p.mouse.up();
  for (const [k, x, y] of [['fanunit', 220, 220], ['filter', 360, 230], ['valve', 460, 220], ['gauge', 560, 220], ['pdoor', 300, 400]]) { await p.locator(`.ptile[data-kind=${k}]`).click(); await p.mouse.click(s.x + x, s.y + y); }
  await p.keyboard.press('Escape'); await p.mouse.click(s.x + 460, s.y + 220);
  await p.locator('button', { hasText: 'Käännä 90°' }).click();
});
await shot('editor-catalogue-1440x900', 1440, 900, async (p) => { await p.click('nav >> text=Piirrä'); await p.waitForSelector('[data-testid=editor]'); await p.click('[data-testid=catalogue-btn]'); await p.waitForTimeout(300); });
await shot('apartment-english-1280x720', 1280, 720, async (p) => { await p.click('text=English'); await p.waitForTimeout(300); await p.hover('[data-cid=IK1]'); });
await shot('apartment-phone-390x844', 390, 844, async (p) => { await p.waitForTimeout(200); }, { touch: true, dpr: 2 });
await shot('apartment-phone-selected-390x844', 390, 844, async (p) => { await p.tap('[data-cid=IK1]'); await p.waitForTimeout(200); }, { touch: true, dpr: 2 });
await shot('apartment-phone-drawing-390x844', 390, 844, async (p) => { await view(p, 'piirustus'); }, { touch: true, dpr: 2 });
await browser.close(); await server?.close();
console.log('screenshots written to', out);
