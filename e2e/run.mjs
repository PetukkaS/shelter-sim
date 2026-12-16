// Focused browser checks. Run `npm run dev` (or `vite preview`) first and set BASE if needed.
import { createRequire } from 'node:module';
const require = createRequire('/opt/node-tools/');
const { chromium } = require('playwright');
import assert from 'node:assert/strict';
import fs from 'node:fs';

const base = process.env.BASE ?? 'http://127.0.0.1:5173/shelter-sim/';
const out = process.env.OUT ?? 'e2e/out';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let passed = 0;
const results = [];
async function check(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  try {
    await page.goto(base + '?manualClock');
    await page.waitForSelector('[data-testid=stage] svg');
    await fn(page, ctx);
    assert.deepEqual(errs, [], 'console errors: ' + errs.join(' | '));
    passed++; results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name + ' :: ' + (e.message ?? e).toString().split('\n')[0]]);
    await page.screenshot({ path: `${out}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {});
  }
  await ctx.close();
}
const stage = (p) => p.locator('[data-testid=stage]');
const ctl = (p, id) => p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
const stateOf = (p, id) => ctl(p, id).getAttribute('data-state');

await check('hover is read-only and links to the card', async (p) => {
  const before = await stateOf(p, 'PV1');
  await ctl(p, 'PV1').hover();
  assert.equal(await stateOf(p, 'PV1'), before);
  await p.waitForSelector('tr.row.hot[data-cid=PV1]');
  await p.locator('tr.row[data-cid=PV2]').hover();
  assert.ok(await p.locator('[data-testid=stage] rect[stroke="#517B78"]').count() > 0);
  assert.equal(await stateOf(p, 'PV1'), before);
});

await check('click toggles a binary object and a selector picks a labelled state', async (p) => {
  assert.equal(await stateOf(p, 'PV1'), 'off');
  await ctl(p, 'PV1').click();
  assert.equal(await stateOf(p, 'PV1'), 'on');
  await ctl(p, 'KY1').click();
  await p.locator('g.chip[data-sid=night]').click();
  assert.equal(await stateOf(p, 'KY1'), 'night');
});

await check('free play: reference column is independent and matching modes are shown', async (p) => {
  const before = await stateOf(p, 'PV1');
  await p.locator('.colbtn', { hasText: 'Yö' }).click();
  assert.equal(await stateOf(p, 'PV1'), before);
  assert.equal(await p.locator('.colbtn[aria-pressed=true]').innerText(), 'Yö');
  assert.ok(await p.locator('.matches').innerText().then((t) => t.includes('Ei täsmäävää')));
  // build Yö manually
  for (const [id, st] of [['KY1', 'night'], ['VA1', 'rest']]) { await ctl(p, id).click(); await p.locator(`g.chip[data-sid=${st}]`).click(); }
  await ctl(p, 'JS1').click();
  assert.ok((await p.locator('.matches').innerText()).includes('Yö'));
});

await check('challenge: rejected activation explains why; threshold and milestone; success; broken indicator', async (p) => {
  await p.locator('nav >> text=Haaste').click();
  await p.locator('.chip', { hasText: 'Yö' }).first().click();
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  assert.ok(await p.locator('.fail').isVisible());
  assert.match(await p.locator('.fail').innerText(), /eivät vastaa tilaa Yö/);
  assert.match(await p.locator('.hud').innerText(), /raja 80/i);
  assert.match(await p.locator('.hud').innerText(), /Tauko-asento/);
  // do it in a non-scripted order different from any hint
  for (const id of ['JS1', 'PV2', 'PV1']) await ctl(p, id).click();
  for (const [id, st] of [['KY1', 'night'], ['VA1', 'rest']]) { await ctl(p, id).click(); await p.locator(`g.chip[data-sid=${st}]`).click(); }
  await p.evaluate(() => window.__suojasim.advance(5000));
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  assert.match(await p.locator('.fail').innerText(), /Välitavoite puuttuu/);
  await ctl(p, 'VA1').click(); await p.locator('g.chip[data-sid=break]').click();
  await ctl(p, 'VA1').click(); await p.locator('g.chip[data-sid=rest]').click();
  await p.evaluate(() => window.__suojasim.advance(4000));
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.waitForSelector('.win');
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*Yö/i);
  await ctl(p, 'PV1').click(); // break the active configuration
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*ei mitään/i);
  await p.screenshot({ path: `${out}/challenge-after-win.png` });
  // retry restores identical conditions
  await p.locator('button', { hasText: 'Yritä uudelleen' }).click();
  assert.equal(await stateOf(p, 'KY1'), 'day');
});

await check('all bundled shelters load and switch with independent saves', async (p) => {
  await ctl(p, 'PV1').click();
  await p.waitForTimeout(500);
  await p.click('text=Suojat'); await p.click('text=Koulun yhteisösuoja');
  await p.waitForSelector('g.ctl[data-cid=LA]');
  await ctl(p, 'LA').click();
  await p.waitForTimeout(500);
  await p.click('text=Suojat'); await p.click('text=Kerrostalon pieni suoja');
  await p.waitForSelector('g.ctl[data-cid=PV1]');
  assert.equal(await stateOf(p, 'PV1'), 'on');
  await p.click('text=Suojat'); await p.click('text=Kallioon louhittu');
  await p.waitForSelector('g.ctl[data-cid=HV1]');
  assert.ok((await p.locator('[data-testid=stage] g.ctl').count()) >= 20);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
});

await check('line card collapses without losing the reference selection', async (p) => {
  await p.locator('.colbtn', { hasText: 'Ilta' }).click();
  await p.locator('.card-head .icon').click();
  assert.equal(await p.locator('.card').count(), 0);
  await p.locator('.zoombox button[aria-label="Näytä linjakortti"]').click();
  assert.equal(await p.locator('.colbtn[aria-pressed=true]').innerText(), 'Ilta');
});

await check('edge pan after dwell when zoomed, stops when leaving', async (p) => {
  const s = await stage(p).boundingBox();
  await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -100);
  await p.waitForTimeout(250);
  const t0 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  await p.mouse.move(s.x + s.width - 10, s.y + s.height / 2, { steps: 4 });
  await p.waitForTimeout(150);
  const t1 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  assert.equal(t1, t0, 'no pan before dwell');
  await p.waitForTimeout(900);
  const t2 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  assert.notEqual(t2, t1, 'panned after dwell');
  await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await p.waitForTimeout(700);
  const t3 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  await p.waitForTimeout(300);
  const t4 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  assert.equal(t3, t4, 'stopped');
});

await check('editor: draw two rooms, three switches, two modes, play, export, reload, import and play again', async (p, ctx) => {
  await p.locator('nav >> text=Piirrä').click();
  await p.waitForSelector('[data-testid=editor]');
  const s = await stage(p).boundingBox();
  const drawRoom = async (x0, y0, x1, y1) => {
    await p.locator('.tool', { hasText: 'Huone' }).click();
    await p.mouse.move(s.x + x0, s.y + y0); await p.mouse.down(); await p.mouse.move(s.x + (x0 + x1) / 2, s.y + (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(s.x + x1, s.y + y1, { steps: 4 }); await p.mouse.up();
  };
  await drawRoom(120, 160, 420, 360);
  await drawRoom(420, 160, 700, 360);
  await p.locator('.ptile[data-kind=switch]').click();
  for (const [x, y] of [[180, 220], [300, 220], [500, 220]]) await p.mouse.click(s.x + x, s.y + y);
  await p.keyboard.press('Escape');
  await p.locator('.ptabs button', { hasText: 'Tilat' }).click();
  await p.locator('button', { hasText: '+ Uusi tila' }).click();
  await p.locator('button', { hasText: '+ Uusi tila' }).click();
  const sel = (m, c) => p.locator(`select[aria-label="${m} / ${c}"]`);
  await sel('Tila 1', 'KT1').selectOption('on'); await sel('Tila 1', 'KT2').selectOption('off');
  await sel('Tila 2', 'KT1').selectOption('off'); await sel('Tila 2', 'KT3').selectOption('on');
  await p.locator('.ptabs button', { hasText: 'Tarkistus' }).click();
  await p.locator('input[aria-label=shelter-name]').fill('Testisuoja');
  // export
  const dl = p.waitForEvent('download');
  await p.locator('.tool', { hasText: 'Vie' }).click();
  const file = await dl; const path = `${out}/export.json`; await file.saveAs(path);
  const json = JSON.parse(fs.readFileSync(path, 'utf8'));
  assert.equal(json.format, 'suojasim-layout'); assert.equal(json.layout.rooms.length, 2); assert.equal(json.layout.controls.length, 3); assert.equal(json.layout.modes.length, 2);
  // play and return without mutating the draft
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  await p.locator('[data-testid=stage] g.ctl[data-cid=KT1]').click();
  await p.locator('.chip', { hasText: 'Tila 1' }).first().click();
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.screenshot({ path: `${out}/draft-playtest.png` });
  await p.locator('.banner button').click();
  await p.waitForSelector('[data-testid=editor]');
  const undoBtn = p.locator('.tool', { hasText: 'Kumoa' });
  assert.ok(await undoBtn.isEnabled(), 'undo history survives the playtest');
  await p.screenshot({ path: `${out}/editor.png` });
  // save as, reload, import, play again
  await p.locator('.tool', { hasText: 'Tallenna nimellä' }).click();
  await p.locator('[data-testid=saveas-ok]').click();
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await p.click('text=Suojat');
  await p.locator('.menu .mmain', { hasText: 'Testisuoja' }).click();
  await p.waitForSelector('g.ctl[data-cid=KT1]');
  await p.locator('nav >> text=Piirrä').click();
  await p.locator('input[data-testid=import-file]').setInputFiles(path);
  await p.waitForSelector('[data-testid=status]');
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  assert.equal(await p.locator('[data-testid=stage] g.ctl').count(), 3);
});

await check('invalid imports are rejected safely', async (p) => {
  await p.locator('nav >> text=Piirrä').click();
  await p.waitForSelector('[data-testid=editor]');
  const name0 = await p.locator('input[aria-label=shelter-name]').inputValue();
  for (const bad of ['not json', '{"format":"x"}', JSON.stringify({ format: 'suojasim-layout', version: 99, layout: {} }), JSON.stringify({ format: 'suojasim-layout', version: 1, layout: { id: 'x', name: { fi: 'a' }, world: { w: 100, h: 100 }, rooms: [], groups: [], controls: [{ id: 'c', kind: 'eval', name: { fi: 'x' }, group: 'g', x: 1, y: 1, states: [], initial: 'a' }], modes: [] } })]) {
    fs.writeFileSync(`${out}/bad.json`, bad);
    await p.locator('input[data-testid=import-file]').setInputFiles(`${out}/bad.json`);
    await p.waitForSelector('[data-testid=status].err');
    assert.match(await p.locator('[data-testid=status]').innerText(), /hylättiin/);
    assert.equal(await p.locator('input[aria-label=shelter-name]').inputValue(), name0);
    await p.locator('[data-testid=status] button').click();
  }
});

{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  try {
    await page.goto(base + '?manualClock');
    await page.waitForSelector('[data-testid=stage] svg');
    const box = await page.locator('g.ctl[data-cid=PV1]').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await page.locator('g.ctl[data-cid=PV1]').getAttribute('data-state'), 'on', 'tap toggles');
    const t0 = await page.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
    const cdp = await ctx.newCDPSession(page);
    const pts = (d) => [{ x: 400 - d, y: 500, id: 1 }, { x: 400 + d, y: 500, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(40) });
    for (const d of [60, 90, 130, 170]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const t1 = await page.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
    assert.notEqual(t0, t1, 'pinch changes the camera');
    assert.equal(await page.locator('g.ctl[data-cid=PV1]').getAttribute('data-state'), 'on', 'pinch did not toggle anything');
    // one-finger drag pans without toggling
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 600, id: 1 }] });
    for (const x of [280, 240, 200, 160]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 600, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const t2 = await page.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
    assert.notEqual(t1, t2, 'drag pans');
    assert.deepEqual(errs, []);
    passed++; results.push(['PASS', 'touch: tap, pinch zoom, one-finger pan']);
  } catch (e) { results.push(['FAIL', 'touch :: ' + String(e.message).split('\n')[0]]); }
  await ctx.close();
}
await browser.close();
for (const r of results) console.log(r.join('  '));
console.log(`${passed}/${results.length} browser checks passed`);
process.exit(passed === results.length ? 0 : 1);
