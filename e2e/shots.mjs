import { createRequire } from 'node:module';
const require = createRequire('/opt/node-tools/');
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:5173/shelter-sim/';
const out = process.env.OUT ?? 'e2e/out';
import fs from 'node:fs';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
async function shot(name, w, h, fn, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dpr ?? 1, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.goto(base);
  await page.waitForSelector('[data-testid=stage] svg');
  await page.waitForTimeout(400);
  if (fn) await fn(page);
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}
const only = process.argv[2];
const jobs = {
  apt1440: () => shot('apartment-1440x900', 1440, 900),
  apt1280: () => shot('apartment-1280x720', 1280, 720),
  zoom: () => shot('apartment-zoomed', 1440, 900, async (p) => { const s = await p.locator('[data-testid=stage]').boundingBox(); await p.mouse.move(s.x + 400, s.y + 300); for (let i = 0; i < 5; i++) await p.mouse.wheel(0, -100); await p.waitForTimeout(300); await p.hover('[data-testid=stage] [data-cid=PV2]'); await p.waitForTimeout(200); }),
  school: () => shot('school-1440x900', 1440, 900, async (p) => { await p.click('text=Suojat'); await p.click('text=Koulun yhteisösuoja'); await p.waitForTimeout(400); }),
  hall: () => shot('hall-1440x900', 1440, 900, async (p) => { await p.click('text=Suojat'); await p.click('text=Kallioon louhittu'); await p.waitForTimeout(400); }),
  challenge: () => shot('challenge-1440x900', 1440, 900, async (p) => { await p.click('nav >> text=Haaste'); await p.waitForTimeout(300); }),
  fail: () => shot('challenge-rejected-1440x900', 1440, 900, async (p) => { await p.click('nav >> text=Haaste'); await p.locator('.chip', { hasText: 'Yö' }).first().click(); await p.locator('button', { hasText: 'Aktivoi' }).click(); await p.locator('.fail .link').click(); await p.waitForTimeout(200); }),
  english: () => shot('english-hall-1280x720', 1280, 720, async (p) => { await p.click('text=English'); await p.click('nav >> text=Shelters'); await p.click('text=Underground sports hall'); await p.waitForTimeout(300); await p.locator('.colbtn', { hasText: 'Night' }).click(); await p.hover('[data-testid=stage] [data-cid=HV1]'); }),
  phone: () => shot('phone-390x844', 390, 844, null, { touch: true, dpr: 2 }),
  tablet: () => shot('tablet-820x1180', 820, 1180, null, { touch: true }),
};
for (const [k, f] of Object.entries(jobs)) if (!only || only === k) await f();
await browser.close();
