// Screenshots for v1.4: invitation, guide stages, names settings, closable relief valve; desktop and 390 px, FI and EN.
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';
const out = process.env.OUT ?? 'e2e/out/v14'; fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const relief = JSON.parse(fs.readFileSync('e2e/out/fixtures.json', 'utf8')).relief;
const ctl = (p, id) => p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
for (const [vp, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  for (const lang of ['fi', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: vp === 'phone' ? 2 : 1.5, hasTouch: vp === 'phone' });
    const p = await ctx.newPage();
    const shot = (n) => p.screenshot({ path: `${out}/${vp}-${lang}-${n}.png` });
    await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
    if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click();
    await p.waitForTimeout(300); await shot('1-invite');
    await p.click('[data-testid=guide-start]'); await p.waitForTimeout(500); await shot('2-guide-explore');
    const hov = async (id) => { const b = await ctl(p, id).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await p.waitForTimeout(120); };
    if (vp === 'desktop') await hov('PL1'); else await ctl(p, 'PL1').focus();
    await p.waitForTimeout(300); await shot('3-guide-done');
    for (let i = 0; i < 2; i++) { await p.click('[data-testid=guide-skip]'); await p.waitForTimeout(250); }
    await p.waitForTimeout(400); await shot('4-guide-cabinet');
    await p.click('[data-testid=guide-exit]'); await p.waitForTimeout(300);
    const sel = p.locator('[data-testid=names-select]');
    for (const m of ['none', 'ids', 'short', 'full']) { await sel.selectOption(m); await p.waitForTimeout(250); await shot('5-names-' + m); }
    // closable relief
    await p.evaluate(([k, d]) => { localStorage.setItem(k + 'user:' + d.layout.id, JSON.stringify(d)); localStorage.setItem(k + 'user-index', JSON.stringify([{ id: d.layout.id, name: d.layout.name.fi, savedAt: Date.now() }])); }, ['shelter-sim:v1:', relief]);
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    await p.click(lang === 'en' ? 'text=Shelters' : 'text=Suojat'); await p.locator('.menu .mmain', { hasText: 'Paineventtiilit' }).click(); await p.waitForTimeout(300);
    await sel.selectOption('full'); await p.waitForTimeout(200);
    await ctl(p, 'RV1').dispatchEvent('click'); await p.waitForTimeout(300); await shot('6-relief-auto');
    await p.getByRole('button', { name: lang === 'en' ? 'Closed' : 'Suljettu', exact: true }).click(); await p.waitForTimeout(300); await shot('7-relief-closed');
    await ctx.close();
  }
}
await browser.close(); await server.close();
