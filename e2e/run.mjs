// Browser checks against the production build.
// `npm run build` first. With BASE unset this starts `vite preview` itself (dist/ under /shelter-sim/).
// Chromium: `npm run e2e:install` (or CHROMIUM_PATH=/path/to/chrome to use an existing binary).
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let server = null;
let base = process.env.BASE;
if (!base) {
  if (!fs.existsSync('dist/index.html')) { console.error('dist/ is missing: run `npm run build` first.'); process.exit(2); }
  server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
  base = server.resolvedUrls.local[0];
}
const out = process.env.OUT ?? 'e2e/out';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let passed = 0;
const results = [];
async function check(name, fn, { real = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  try {
    await page.goto(base + (real ? '' : '?manualClock'));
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
const SCHOOL_BIN = ['LA', 'LB', 'LR', 'LU', 'TA', 'TB', 'TR', 'OA', 'OB', 'OR', 'IA', 'IR', 'JA', 'KV'];
const toSchool = async (p) => { await p.click('text=Suojat'); await p.click('text=Koulun yhteisösuoja'); await p.waitForSelector('g.ctl[data-cid=LA]'); };
const pickSt = async (p, id, st) => { await ctl(p, id).click(); await p.locator(`g.chip[data-sid=${st}]`).click(); };
// The school's doors swing over neighbouring chairs, so the centre of a door's box is not always a clear point: dispatch the click on the object itself.
const schoolNight = async (p, { rest = true } = {}) => { for (const id of SCHOOL_BIN) await ctl(p, id).dispatchEvent('click'); await pickSt(p, 'KS', 'night'); if (rest) await pickSt(p, 'VS', 'rest'); };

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
  await ctl(p, 'IK1').click();
  await p.locator('g.chip[data-sid=high]').click();
  assert.equal(await stateOf(p, 'IK1'), 'high');
});

await check('free play: reference column is independent and matching modes are shown', async (p) => {
  const before = await stateOf(p, 'PV1');
  await p.locator('.colbtn', { hasText: 'Tila C' }).click();
  assert.equal(await stateOf(p, 'PV1'), before);
  assert.equal((await p.locator('.colbtn[aria-pressed=true]').innerText()).split('\n')[0], 'Tila C');
  assert.ok(await p.locator('.matches').innerText().then((t) => t.includes('Ei täsmäävää')));
  // build Tila C by hand: from the initial states only two objects differ
  await ctl(p, 'LU1').click(); await ctl(p, 'KU1').click();
  assert.ok((await p.locator('.matches').innerText()).includes('Tila C'));
});

await check('challenge: rejected activation explains why; threshold and milestone; success; broken indicator', async (p) => {
  await toSchool(p);
  await p.locator('nav >> text=Haaste').click();
  await p.locator('.chip', { hasText: 'Yö' }).first().click();
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  assert.ok(await p.locator('.fail').isVisible());
  assert.match(await p.locator('.fail').innerText(), /eivät vastaa tilaa Yö/);
  assert.match(await p.locator('.hud').innerText(), /raja 80/i);
  assert.match(await p.locator('.hud').innerText(), /Tauko-asento/);
  await schoolNight(p, { rest: false });
  await pickSt(p, 'VS', 'rest');
  await p.evaluate(() => window.__suojasim.advance(5000));
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  assert.match(await p.locator('.fail').innerText(), /Välitavoite puuttuu/);
  await pickSt(p, 'VS', 'break'); await pickSt(p, 'VS', 'rest');
  await p.evaluate(() => window.__suojasim.advance(4000));
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.waitForSelector('.win');
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*Yö/i);
  await ctl(p, 'LA').click(); // break the active configuration
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*ei mitään/i);
  await p.screenshot({ path: `${out}/challenge-after-win.png` });
  await p.locator('button', { hasText: 'Yritä uudelleen' }).click();
  assert.equal(await stateOf(p, 'KS'), 'day');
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
  await p.locator('.colbtn', { hasText: 'Tila B' }).click();
  await p.locator('.card-head .icon').click();
  assert.equal(await p.locator('.card').count(), 0);
  await p.locator('.zoombox button[aria-label="Näytä linjakortti"]').click();
  assert.equal((await p.locator('.colbtn[aria-pressed=true]').innerText()).split('\n')[0], 'Tila B');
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
  await p.waitForTimeout(120);
  const t3 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  await p.waitForTimeout(300);
  const t4 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  assert.equal(t3, t4, 'stopped');
  // leaving the canvas and blurring the window also stop an active pan
  await p.mouse.move(s.x + s.width - 10, s.y + s.height / 2, { steps: 3 });
  await p.waitForTimeout(900);
  await p.mouse.move(s.x + s.width + 40, s.y + s.height / 2);
  await p.waitForTimeout(120);
  const u1 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform')), u1, 'stopped after leaving the canvas');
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


const KEY = 'shelter-sim:v1:';
const saveOf = (p, id = 'kerrostalo') => p.evaluate(([k]) => { const t = localStorage.getItem(k); return t ? JSON.parse(t) : null; }, [KEY + 'save:' + id]);
const FREE_ONLY = { format: 'suojasim-layout', version: 1, layout: { schema: 1, id: 'vapaa1', name: { fi: 'Vain vapaa peli', en: 'Free only' }, fictional: true, world: { w: 600, h: 400 }, rooms: [{ id: 'r1', name: { fi: 'Huone', en: 'Room' }, x: 60, y: 60, w: 400, h: 240, floor: 'concrete' }], walls: [], openings: [], decor: [], groups: [{ id: 'g', name: { fi: 'R', en: 'G' } }], controls: [{ id: 'K1', kind: 'switch', name: { fi: 'Kytkin', en: 'Switch' }, group: 'g', x: 200, y: 160, rot: 0, states: [{ id: 'off', label: { fi: 'Pois', en: 'Off' } }, { id: 'on', label: { fi: 'On', en: 'On' } }], initial: 'off' }], modes: [{ id: 'm', name: { fi: 'M', en: 'M' }, requires: { K1: 'on' } }], challenges: [] } };
const seedUser = (p, doc) => p.evaluate(([k, d]) => { localStorage.setItem(k + 'user:' + d.layout.id, JSON.stringify(d)); localStorage.setItem(k + 'user-index', JSON.stringify([{ id: d.layout.id, name: d.layout.name.fi, savedAt: Date.now() }])); }, [KEY, doc]);

await check('real clock: a move in a timed challenge survives a reload after 1.3 s', async (p) => {
  await toSchool(p);
  await p.locator('nav >> text=Haaste').click();
  await p.locator('.chip', { hasText: 'Yö' }).first().click();
  await ctl(p, 'LA').click();
  await p.waitForTimeout(1300);
  const sv = await saveOf(p, 'koulu');
  assert.equal(sv?.ch?.states.LA, 'off', 'save holds the move (LA starts on in this challenge)');
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await toSchool(p);
  assert.equal(await p.locator('.seg.on').first().innerText(), 'Haaste');
  assert.equal(await stateOf(p, 'LA'), 'off');
  assert.match(await p.locator('.hud').innerText(), /pyydetty tila\s*Päivä\s*Ilta\s*Yö/i);
  assert.equal(await p.locator('.chip.sel').innerText(), 'Yö');
}, { real: true });

await check('real clock: navigation flushes a challenge move immediately', async (p) => {
  await p.locator('nav >> text=Haaste').click();
  await ctl(p, 'LU1').click(); // challenge A starts from mode C where the hatch is open
  assert.equal(await stateOf(p, 'LU1'), 'closed');
  await toSchool(p);
  const sv = await saveOf(p);
  assert.ok(sv, 'switching layouts flushed a save');
  assert.equal(sv.ch.states.LU1, 'closed');
  await p.click('text=Suojat'); await p.click('text=Kerrostalon pieni suoja');
  await p.waitForSelector('g.ctl[data-cid=PV1]');
  assert.equal(await stateOf(p, 'LU1'), 'closed', 'returns to the same challenge state');
}, { real: true });

await check('real clock: pagehide flushes pending changes at once', async (p) => {
  await ctl(p, 'PV1').click();
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal((await saveOf(p)).free.states.PV1, 'on');
}, { real: true });

await check('idle frames do not re-render the game', async (p) => {
  await p.locator('nav >> text=Haaste').click();
  await p.waitForTimeout(300);
  const a = await p.evaluate(() => window.__suojasim.renders());
  await p.waitForTimeout(1500);
  const b = await p.evaluate(() => window.__suojasim.renders());
  assert.ok(b - a <= 1, `renders during an idle 1.5 s: ${b - a}`);
}, { real: true });

await check('meter timing is still correct with the real clock', async (p) => {
  await toSchool(p);
  await p.locator('nav >> text=Haaste').click();
  await p.locator('.chip', { hasText: 'Yö' }).first().click();
  await schoolNight(p);
  await p.waitForTimeout(1500);
  const m = await p.evaluate(() => window.__suojasim.run().meters.calm);
  assert.ok(m >= 20 && m <= 40, `calm after 1.5 s at +20/s should be about 30, got ${m}`);
}, { real: true });

await check('saved progress does not outlive changed rules', async (p) => {
  await toSchool(p);
  await p.locator('nav >> text=Haaste').click();
  await p.locator('.chip', { hasText: 'Yö' }).first().click();
  await schoolNight(p, { rest: false });
  await pickSt(p, 'VS', 'break'); await pickSt(p, 'VS', 'rest');
  await p.evaluate(() => window.__suojasim.advance(6000));
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.waitForSelector('.win');
  await p.evaluate(() => window.__suojasim.flush());
  // simulate a rules edit: same IDs, different requirement
  await p.evaluate(([k]) => { const t = JSON.parse(localStorage.getItem(k)); t.fp = 'stale'; t.chFp = 'stale'; localStorage.setItem(k, JSON.stringify(t)); }, [KEY + 'save:koulu']);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await toSchool(p);
  assert.equal(await p.locator('.win').count(), 0, 'no stale victory');
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*Päivä/i, 'restarted from start mode');
  assert.equal(await p.evaluate(() => window.__suojasim.run().meters.calm), 0);
});

await check('v0.5 save format loads, and ids that no longer exist are dropped', async (p) => {
  await p.evaluate(([k]) => {
    const states = { PV1: 'on', PV2: 'off', LV1: 'off', JS1: 'retracted', KY1: 'day', VA1: 'work', IV1: 'off', KA1: 'closed' };
    const run = { states, activeMode: null, requestedMode: null, challengeId: null, visited: {}, latched: {}, meters: {}, acc: 0, simMs: 0, moves: 3, status: 'playing', broken: false, lastChanged: null, failures: null, attempts: 0 };
    localStorage.setItem(k, JSON.stringify({ mode: 'free', free: run, ch: null, order: ['yo', 'ilta', 'paiva'], idx: 0, refCol: 'ilta' }));
  }, [KEY + 'save:kerrostalo']);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await stateOf(p, 'PV1'), 'on');
  assert.equal(await p.locator('.colbtn[aria-pressed=true]').count(), 0, 'a reference column that no longer exists is dropped');
  assert.equal(await p.evaluate(() => Object.keys(window.__suojasim.run().states).includes('JS1')), false);
});

await check('layouts without challenges are free-only at every entry point', async (p) => {
  await seedUser(p, FREE_ONLY);
  // a stale challenge selection stored for it must not matter
  await p.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ mode: 'challenge', free: { states: { K1: 'on' }, activeMode: null, requestedMode: null, challengeId: null, visited: {}, latched: {}, meters: {}, acc: 0, simMs: 0, moves: 0, status: 'playing', broken: false, lastChanged: null, failures: null, attempts: 0 }, ch: null, order: ['yo'], idx: 2, refCol: null })), [KEY + 'save:vapaa1']);
  await p.locator('nav >> text=Haaste').click();                       // challenge tab first, then switch layout
  await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: 'Vain vapaa peli' }).click();
  await p.waitForSelector('g.ctl[data-cid=K1]');
  assert.ok(await p.locator('nav button.seg', { hasText: 'Haaste' }).isDisabled(), 'challenge tab disabled');
  assert.equal(await p.locator('.seg.on').first().innerText(), 'Vapaa peli');
  assert.equal(await stateOf(p, 'K1'), 'on', 'free state restored');
  await ctl(p, 'K1').click();
  assert.equal(await stateOf(p, 'K1'), 'off', 'free controls respond');
  await p.locator('.chip', { hasText: 'M' }).first().click();
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: 'Kerrostalon' }).click();
  await p.waitForSelector('g.ctl[data-cid=PV1]');
  assert.ok(await p.locator('nav button.seg', { hasText: 'Haaste' }).isEnabled(), 'challenge tab back for a layout with challenges');
});

await check('Save As: 80 characters reload, 81 cannot be typed, failed save keeps earlier data', async (p) => {
  await p.locator('nav >> text=Piirrä').click();
  await p.waitForSelector('[data-testid=editor]');
  await p.locator('.tool', { hasText: 'Tallenna nimellä' }).click();
  const name = p.locator('[data-testid=saveas-name]');
  await name.fill('Å'.repeat(81));
  assert.equal((await name.inputValue()).length, 80, 'input enforces the shared limit');
  await p.locator('[data-testid=saveas-ok]').click();
  await p.waitForSelector('[data-testid=status].ok');
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await p.click('text=Suojat');
  await p.locator('.menu .mmain', { hasText: 'ÅÅÅÅÅ' }).waitFor({ timeout: 3000 });
  assert.equal(await p.locator('.menu .mmain', { hasText: 'ÅÅÅÅÅ' }).count(), 1, 'saved shelter is listed');
  await p.locator('.menu .mmain', { hasText: 'ÅÅÅÅÅ' }).click();
  await p.waitForSelector('[data-testid=stage] svg');
  // quota failure: previous save must survive and the error must be shown
  await p.locator('nav >> text=Piirrä').click();
  await p.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error('QuotaExceededError'); }; window.__restore = () => { Storage.prototype.setItem = o; }; });
  await p.locator('.tool', { hasText: 'Tallenna nimellä' }).click();
  await p.locator('[data-testid=saveas-name]').fill('Toinen');
  await p.locator('[data-testid=saveas-ok]').click();
  await p.waitForSelector('[data-testid=status].err');
  assert.match(await p.locator('[data-testid=status]').innerText(), /epäonnistui/);
  await p.evaluate(() => window.__restore());
  assert.equal(await p.evaluate(([k]) => JSON.parse(localStorage.getItem(k + 'user-index')).length, [KEY]), 1, 'no half-written entry');
});

await check('three views switch without touching state, camera or selection; the choice persists', async (p) => {
  await ctl(p, 'PV1').click();
  await p.evaluate(() => window.__suojasim.flush());
  const s0 = await p.evaluate(() => JSON.stringify(window.__suojasim.run().states));
  const t0 = await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));
  const stagePaper = (v) => p.locator('[data-testid=stage] svg > rect[filter]').count();
  assert.equal(await stagePaper(), 1, 'Kuva view has the paper texture');
  for (const v of ['tunnukset', 'piirustus', 'kuva']) {
    await p.locator(`[data-view=${v}]`).click();
    assert.equal(await p.evaluate(() => JSON.stringify(window.__suojasim.run().states)), s0, `state intact in ${v}`);
    assert.equal(await p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform')), t0, `camera intact in ${v}`);
    assert.equal(await ctl(p, 'PV1').count(), 1);
    if (v === 'piirustus') { assert.equal(await stagePaper(), 0, 'Piirustus drops the paper texture'); await p.screenshot({ path: `${out}/view-piirustus.png` }); }
    if (v === 'tunnukset') await p.screenshot({ path: `${out}/view-tunnukset.png` });
  }
  await p.locator('[data-view=piirustus]').click();
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('[data-view=piirustus]').getAttribute('aria-pressed'), 'true', 'view preference restored');
  assert.equal(await stateOf(p, 'PV1'), 'on', 'progress restored');
  await p.locator('[data-testid=legend-btn]').click();
  assert.ok(await p.locator('[data-testid=legend]').isVisible());
  assert.ok((await p.locator('[data-testid=legend] li').count()) >= 10, 'legend lists the kinds present');
}, { real: true });

await check('inspect: read-only instruments cannot be set, equipment can be set from the inspector', async (p) => {
  await ctl(p, 'GA1').click();
  assert.equal(await stateOf(p, 'GA1'), 'low');
  assert.match(await p.locator('[data-testid=inspector]').innerText(), /vain lukema/i);
  assert.equal(await p.locator('.insp-states button').count(), 0, 'no state buttons for an instrument');
  await ctl(p, 'IK1').click();
  await p.locator('g.chip[data-sid=low]').click();
  await p.locator('.insp-states button[data-sid=high]').click();
  assert.equal(await stateOf(p, 'IK1'), 'high');
  assert.equal(await stateOf(p, 'GA1'), 'mid', 'the gauge follows the fan');
  await ctl(p, 'PE1').click(); await p.locator('g.chip[data-sid=open]').click();
  await ctl(p, 'VA1').click();
  assert.equal(await stateOf(p, 'GA1'), 'high', 'fan high, damper and valve open');
  await ctl(p, 'SK1').click(); await p.locator('g.chip[data-sid=backup]').click();
  await ctl(p, 'VG1').click();
  assert.equal(await stateOf(p, 'PA1'), 'b');
  assert.match(await p.locator('tr.row[data-cid=GA1]').innerText(), /Korkea/);
});

await check('equipment challenge is solvable in two different orders and needs the instruments', async (p) => {
  const solve = async (order) => {
    for (const [id, st] of order) { if (st) { await ctl(p, id).click(); await p.locator(`g.chip[data-sid=${st}]`).click(); } else await ctl(p, id).click(); }
  };
  const steps = [['SK1', 'backup'], ['VG1'], ['IK1', 'high'], ['SU1'], ['VS1'], ['PV2'], ['KA1']];
  await p.locator('nav >> text=Haaste').click();
  await p.locator('button', { hasText: 'Seuraava haaste' }).click();
  assert.match(await p.locator('.ctitle').innerText(), /tilaan B/);
  await solve(steps);
  assert.equal(await stateOf(p, 'GA1'), 'high'); assert.equal(await stateOf(p, 'PA1'), 'b');
  await p.locator('.chip', { hasText: 'Tila B' }).first().click();
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.waitForSelector('.win');
  await p.locator('button', { hasText: 'Yritä uudelleen' }).click();
  await solve([...steps].reverse());
  await p.locator('.chip', { hasText: 'Tila B' }).first().click();
  await p.locator('button', { hasText: 'Aktivoi' }).click();
  await p.waitForSelector('.win');
  await p.screenshot({ path: `${out}/equipment-challenge-won.png` });
});

await check('catalogue page and the editor catalogue', async (p) => {
  await p.goto(base + '?catalogue');
  await p.waitForSelector('[data-testid=catalogue]');
  assert.ok((await p.locator('.cat-card').count()) >= 26, 'every control kind has a card');
  assert.ok((await p.locator('.cat-card[data-kind=pdoor] figure').count()) === 2);
  await p.goto(base + '?manualClock'); await p.waitForSelector('[data-testid=stage] svg');
  await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]');
  assert.ok((await p.locator('.pfam').count()) >= 8, 'palette is grouped by family');
  await p.locator('[data-testid=catalogue-btn]').click();
  await p.waitForSelector('[role=dialog] [data-testid=catalogue]');
  await p.locator('.cat-card[data-kind=valve] button', { hasText: 'Aseta' }).click();
  assert.equal(await p.locator('[role=dialog]').count(), 0);
  assert.equal(await p.locator('.ptile.on').getAttribute('data-kind'), 'valve');
});

await check('editor: place, rotate, flip, add an instrument rule, playtest, return, then delete with a reference check', async (p) => {
  await p.locator('nav >> text=Piirrä').click();
  await p.waitForSelector('[data-testid=editor]');
  const s = await stage(p).boundingBox();
  await p.locator('.tool', { hasText: 'Huone' }).click();
  await p.mouse.move(s.x + 120, s.y + 160); await p.mouse.down(); await p.mouse.move(s.x + 300, s.y + 260, { steps: 4 }); await p.mouse.move(s.x + 520, s.y + 360, { steps: 4 }); await p.mouse.up();
  await p.locator('.ptile[data-kind=valve]').click();
  await p.mouse.click(s.x + 220, s.y + 220);
  await p.locator('.ptile[data-kind=gauge]').click();
  await p.mouse.click(s.x + 400, s.y + 220);
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('[data-testid=stage] svg g[data-cid=VA1]').count(), 1, 'valve placed with its own id');
  assert.equal(await p.locator('[data-testid=stage] svg g[data-cid=MI1]').count(), 1);
  await p.locator('.tool', { hasText: 'Valitse' }).click().catch(() => {});
  await p.mouse.click(s.x + 220, s.y + 220);
  assert.ok(await p.locator('[data-testid=symbol-preview] svg').count() === 2, 'props panel previews both symbols');
  await p.locator('button', { hasText: 'Käännä 90°' }).click();
  await p.locator('button', { hasText: 'Peilaa' }).click();
  assert.match(await p.locator('[data-testid=stage] svg g[data-cid=VA1]').getAttribute('transform'), /rotate\(90\)/);
  await p.mouse.click(s.x + 400, s.y + 220);
  assert.ok(await p.locator('[data-testid=observe-editor]').isVisible(), 'instrument shows the observation editor');
  await p.locator('[data-testid=observe-editor] button', { hasText: 'Sääntö' }).click();
  assert.equal(await p.locator('[data-testid=observe-editor] [data-rule]').count(), 1);
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  assert.equal(await p.locator('[data-testid=stage] g.ctl').count(), 2);
  await p.locator('.banner button').click();
  await p.waitForSelector('[data-testid=editor]');
  assert.ok(await p.locator('.tool', { hasText: 'Kumoa' }).isEnabled());
  // deleting the valve, which the gauge rule refers to, asks first
  await p.mouse.click(s.x + 220, s.y + 220);
  await p.locator('[data-testid=delete-control]').click();
  assert.ok(await p.locator('[data-testid=delete-refs]').isVisible(), 'references listed before deleting');
  assert.equal(await p.locator('[data-testid=stage] svg g[data-cid=VA1]').count(), 1, 'not deleted yet');
  await p.locator('[data-testid=delete-control]').click();
  assert.equal(await p.locator('[data-testid=stage] svg g[data-cid=VA1]').count(), 0);
  await p.screenshot({ path: `${out}/editor-equipment.png` });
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
    assert.equal(await page.locator('g.ctl[data-cid=PV1]').getAttribute('data-state'), 'off', 'first tap only inspects');
    assert.ok(await page.locator('[data-testid=inspector]').isVisible(), 'inspector opens');
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await page.locator('g.ctl[data-cid=PV1]').getAttribute('data-state'), 'on', 'second tap operates the selected object');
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
await server?.close();
process.exit(passed === results.length ? 0 : 1);
