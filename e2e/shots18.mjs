// v1.8 README screenshots from the production build: `npm run build && node e2e/shots18.mjs` (writes docs/screenshots/v18-*.png).
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const base = server.resolvedUrls.local[0] + '?manualClock';
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
async function open(viewport, scale = 1) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(base); await p.waitForSelector('[data-testid=stage] svg');
  await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
  return p;
}
const shot = async (p, name) => { await p.waitForTimeout(500); await p.screenshot({ path: `docs/screenshots/v18-${name}.png` }); };
const goTo = async (p, label) => { await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: label }).click(); await p.waitForSelector('[data-testid=stage] svg'); await p.waitForTimeout(300); };
const setTo = async (p, id, st) => {
  const c = p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
  for (let i = 0; i < 4 && (await c.getAttribute('data-state')) !== st; i++) { await c.dispatchEvent('click'); const chip = p.locator(`g.chip[data-sid=${st}]`); if (await chip.count()) await chip.click(); }
  await p.keyboard.press('Escape');
};
const adv = async (p, min) => { for (let i = 0; i < min; i++) await p.evaluate(() => window.__suojasim.advance(60000)); await p.waitForTimeout(200); };
const click = (p, t) => p.locator(`[data-testid=${t}]`).click();

const p = await open({ width: 1440, height: 900 });
await goTo(p, 'Kuusimäen');
await adv(p, 40);
await click(p, 'layer-co2'); await shot(p, 'co2');
await setTo(p, 'IK1', 'high'); await setTo(p, 'PE1', 'open'); await adv(p, 3);
await click(p, 'layer-flow'); await shot(p, 'airflow');
await click(p, 'layer-co2'); await click(p, 'dock-history');
await adv(p, 25); await p.locator('[data-testid=chart]').hover({ position: { x: 150, y: 60 } }); await shot(p, 'history');
await click(p, 'layer-density'); await click(p, 'dock-people'); await shot(p, 'occupancy');

await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]');
const s = await p.locator('[data-testid=stage]').boundingBox();
const tool = (n) => p.locator('.tool', { hasText: n }).first().click();
const drag = async (name, a, b) => { await tool(name); await p.mouse.move(s.x + a[0], s.y + a[1]); await p.mouse.down(); await p.mouse.move(s.x + b[0], s.y + b[1], { steps: 6 }); await p.mouse.up(); };
await drag('Huone', [160, 120], [760, 460]);
await drag(/Seinä$/, [460, 120], [460, 460]);
await drag('Huone', [760, 120], [920, 460]);
await tool('Valitse');
await click(p, 'volumes-toggle');
await p.locator('[data-testid=status] button[aria-label=x]').click().catch(() => {});
await shot(p, 'editor-volumes');
await p.locator('.ptile[data-kind=relief]').first().click(); await p.mouse.click(s.x + 462, s.y + 300); await tool('Valitse');
await click(p, 'volumes-toggle'); await shot(p, 'editor-valve');

const m = await open({ width: 390, height: 844 }, 2);
await goTo(m, 'Kuusimäen'); await adv(m, 40);
await click(m, 'layer-co2'); await shot(m, 'mobile');
await click(m, 'dock-people'); await shot(m, 'mobile-people');

await browser.close(); await server.close();
if (errors.length) { console.error(errors); process.exit(1); }
console.log('ok');
