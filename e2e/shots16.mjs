// Screenshots for v1.6: paired closed/open transfer damper in the school, the rock hall zones; desktop and 390 px, FI and EN.
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';
const out = process.env.OUT ?? 'e2e/out/v16'; fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
for (const [vp, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) for (const lang of ['fi', 'en']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: vp === 'phone' ? 2 : 1.5 });
  const p = await ctx.newPage(); const shot = (n) => p.screenshot({ path: `${out}/${vp}-${lang}-${n}.png` });
  await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
  if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click();
  await p.click(lang === 'en' ? 'text=Shelters' : 'text=Suojat'); await p.locator('.menu .mmain').nth(1).click(); await p.waitForTimeout(400);
  const ctl = (id) => p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
  const adv = async (ms) => { await p.evaluate((m) => window.__suojasim.advance(m), ms); await p.waitForTimeout(150); };
  await p.locator('[data-testid=layer-marker]').click(); await p.waitForTimeout(200);
  await shot('1-legend-connections');
  await p.locator('[data-testid=marker-zone]').selectOption('pukuA'); await p.locator('[data-testid=marker-pulse]').click(); await adv(120000);
  await shot('2-closed-after-120s');
  await p.locator('[data-testid=marker-compare]').click(); await p.waitForTimeout(200); await shot('3-compare');
  await p.locator('[data-testid=marker-reset]').click(); await p.locator('[data-testid=marker-pulse]').click();
  await ctl('TD1').dispatchEvent('click'); await p.waitForTimeout(200);
  await p.getByRole('button', { name: lang === 'en' ? 'Open' : 'Auki', exact: true }).click(); await p.waitForTimeout(200);
  await adv(120000); await shot('4-open-after-120s');
  await ctx.close();
}
await browser.close(); await server.close();
