// Screenshots for v1.3: three shelters, three views, FI and EN, desktop and phone, blackout, flashlight, partial backup,
// crank header, information panel, editor palette and panels. Output: e2e/out/v13 (or OUT).
import { chromium } from 'playwright';
import { preview } from 'vite';
import fs from 'node:fs';
const out = process.env.OUT ?? 'e2e/out/v13'; fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const shelters = [['Koivurinne', 'apartment', 0], ['Kuusimäen', 'school', 1], ['Kalliohalli', 'hall', 2]];
const KEY = 'shelter-sim:v1:';
async function open(p, name, lang, keep) {
  const idx = shelters.findIndex((x) => x[0] === name);
  await p.goto(base + '?manualClock'); if (!keep) await p.evaluate(() => localStorage.clear()); await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  if (lang === 'en') await p.locator('header button.lang', { hasText: 'English' }).click();
  await p.click('text=' + (lang === 'en' ? 'Shelters' : 'Suojat'));
  await p.locator('.menu .mmain').nth(typeof idx === 'number' ? idx : 0).click();
  await p.waitForTimeout(300);
}
const view = async (p, i) => { await p.locator('.viewtoggle button').nth(i).click(); await p.waitForTimeout(120); };
for (const [vp, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: vp === 'phone' ? 2 : 1.5, hasTouch: vp === 'phone' });
  const p = await ctx.newPage();
  for (const [name, key, id] of shelters) {
    for (const lang of ['fi', 'en']) {
      await open(p, name, lang);
      for (const [i, v] of ['Kuva', 'Tunnukset', 'Piirustus'].entries()) {
        if (lang === 'en' && i > 0) continue;
        await view(p, i);
        await p.screenshot({ path: `${out}/${vp}-${lang}-${key}-${v}.png` });
      }
      await view(p, 0);
      if (lang !== 'fi') continue;
      // information panel, pinned
      const c = p.locator('[data-testid=stage] g.ctl[data-cid=IK1]'); const b = await c.boundingBox();
      if (b && vp === 'desktop') { await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); await p.waitForTimeout(600); await p.locator('[data-testid=info-pin]').click().catch(() => {}); await p.screenshot({ path: `${out}/${vp}-fi-${key}-info.png` }); await p.keyboard.press('Escape'); }
      // line card
      await p.locator('[data-testid=stage] g.ctl[data-cid=LK1]').dispatchEvent('click'); await p.waitForTimeout(300);
      await p.screenshot({ path: `${out}/${vp}-fi-${key}-card.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      // crank header
      if (vp === 'desktop') {
        await open(p, name, 'fi');
        await p.locator('[data-testid=stage] g.ctl[data-cid=IK1]').dispatchEvent('click');
        await p.waitForTimeout(250); if (await p.locator('g.chip[data-sid=crank]').count()) { await p.locator('g.chip[data-sid=crank]').click(); } else { await p.keyboard.press('Escape'); } await p.mouse.move(5, 500);
        await p.screenshot({ path: `${out}/${vp}-fi-${key}-crank.png` });
        await p.locator('[data-testid=outage-btn]').click(); await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/${vp}-fi-${key}-blackout.png` });
        await p.locator('[data-testid=lamp-btn]').click(); await p.mouse.move(w / 2, h / 2, { steps: 4 }); await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/${vp}-fi-${key}-flashlight.png` });
      } else {
        await p.locator('[data-testid=outage-btn]').click(); await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/${vp}-fi-${key}-blackout.png` });
      }
    }
  }
  // partial backup: outage with the cabinet on backup and the generator running
  if (vp === 'desktop') for (const [name, key, idx] of shelters) {
    const id = ['kerrostalo', 'koulu', 'halli'][idx];
    await open(p, name, 'fi');
    await p.locator('[data-testid=outage-btn]').click(); await p.locator('[data-testid=outage-btn]').click();
    await p.evaluate(() => window.__suojasim.flush());
    await p.evaluate((i) => { const k = 'save:' + i; const kk = Object.keys(localStorage).find((x) => x.endsWith(k)); const d = JSON.parse(localStorage.getItem(kk)); d.free.states.SK1 = 'backup'; d.free.states.VG1 = 'run'; d.free.outage = true; localStorage.setItem(kk, JSON.stringify(d)); }, id);
    await open(p, name, 'fi', true);
    await p.waitForTimeout(500); await p.mouse.move(5, 500);
    await p.screenshot({ path: `${out}/${vp}-fi-${key}-partial.png` });
  }
  // editor: palette, then a bundled copy with the ventilation and plumbing panels open
  if (vp === 'desktop') {
    await open(p, 'Koivurinne', 'fi');
    await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]');
    await p.screenshot({ path: `${out}/${vp}-fi-editor.png` });
    await p.locator('button', { hasText: 'Uusi' }).first().click();
    await p.locator('.menu .mmain').nth(2).click(); await p.waitForTimeout(400);
    for (const [cid, tag] of [['IK1', 'blower'], ['PE1', 'damper'], ['TO1', 'wc'], ['SO1', 'sewer']]) {
      const h = p.locator(`[data-hit=control][data-id=${cid}]`);
      if (!(await h.count())) continue;
      await h.first().click({ force: true }); await p.waitForTimeout(300);
      await p.screenshot({ path: `${out}/${vp}-fi-editor-${tag}.png` });
    }
  }
  await ctx.close();
}
await browser.close(); server.httpServer.close();
