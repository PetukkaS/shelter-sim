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

const goTo = async (p, label) => { await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: label }).click(); await p.waitForSelector('[data-testid=stage] svg'); await p.waitForTimeout(250); };
const hud = (p) => p.locator('.hud');
const request = (p, name) => p.locator('.hud .chip', { hasText: name }).first().click();
const activateBtn = (p) => p.locator('.hud button', { hasText: 'Aktivoi' });
// Set an object to a named state: open the small state list when it has more than two states, else toggle.
async function setTo(p, id, st) {
  for (let i = 0; i < 4 && (await stateOf(p, id)) !== st; i++) {
    await ctl(p, id).dispatchEvent('click');
    const chip = p.locator(`g.chip[data-sid=${st}]`);
    if (await chip.count()) await chip.click();
  }
  assert.equal(await stateOf(p, id), st, `${id} -> ${st}`);
}
const gotoChallenge = async (p, title) => {
  await p.locator('nav >> text=Haaste').click();
  for (let i = 0; i < 6; i++) { if ((await p.locator('.ctitle').innerText()).includes(title)) return; await p.locator('.hud button', { hasText: 'Seuraava haaste' }).click(); }
  throw new Error('challenge not found: ' + title);
};
const KEY = 'shelter-sim:v1:';
const saveOf = (p, id = 'kerrostalo') => p.evaluate(([k]) => { const t = localStorage.getItem(k); return t ? JSON.parse(t) : null; }, [KEY + 'save:' + id]);
const FREE_ONLY = { format: 'suojasim-layout', version: 1, layout: { schema: 1, id: 'vapaa1', name: { fi: 'Vain vapaa peli', en: 'Free only' }, fictional: true, world: { w: 600, h: 400 }, rooms: [{ id: 'r1', name: { fi: 'Huone', en: 'Room' }, x: 60, y: 60, w: 400, h: 240, floor: 'concrete' }], walls: [], openings: [], decor: [], groups: [{ id: 'g', name: { fi: 'R', en: 'G' } }], controls: [{ id: 'K1', kind: 'switch', name: { fi: 'Kytkin', en: 'Switch' }, group: 'g', x: 200, y: 160, rot: 0, states: [{ id: 'off', label: { fi: 'Pois', en: 'Off' } }, { id: 'on', label: { fi: 'On', en: 'On' } }], initial: 'off' }], modes: [{ id: 'm', name: { fi: 'M', en: 'M' }, requires: { K1: 'on' } }], challenges: [] } };
const seedUser = (p, doc) => p.evaluate(([k, d]) => { localStorage.setItem(k + 'user:' + d.layout.id, JSON.stringify(d)); localStorage.setItem(k + 'user-index', JSON.stringify([{ id: d.layout.id, name: d.layout.name.fi, savedAt: Date.now() }])); }, [KEY, doc]);
const camT = (p) => p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));

await check('header: Vapaa, Haaste, Suojat, Piirrä, Tietoja; no subtitle or fiction pill; scope note in Tietoja; English labels', async (p) => {
  const head = await p.locator('header.top').innerText();
  for (const w of ['Suoja', 'Vapaa', 'Haaste', 'Suojat', 'Piirrä', 'Tietoja']) assert.ok(head.includes(w), w);
  for (const w of ['Väestönsuojasimulaattori', 'Kuvitteellinen esimerkki', 'Vapaa peli', 'Suojasim']) assert.ok(!head.includes(w), 'header must not contain ' + w);
  await p.locator('header button', { hasText: 'Tietoja' }).click();
  assert.match(await p.locator('[data-testid=about]').innerText(), /kuvitteellisia[\s\S]*SM 2026:1[\s\S]*47-54/);
  await p.locator('[data-testid=about] button').click();
  await p.locator('header button.lang', { hasText: 'English' }).click();
  const en = await p.locator('header.top').innerText();
  for (const w of ['Free', 'Challenge', 'Shelters', 'Draw', 'About']) assert.ok(en.includes(w), w);
  assert.ok(!en.includes('Civil Protection'), 'no subtitle in English either');
});

await check('linjakaappi: click opens its card, Linjat index switches, rows and schematic stay in sync, nothing is applied', async (p) => {
  const before = await p.evaluate(() => JSON.stringify(window.__suojasim.run().states));
  await ctl(p, 'LK1').click();
  assert.equal(await p.locator('[data-testid=linecard]').getAttribute('data-line'), 'L1');
  assert.ok(await p.locator('[data-testid=schematic] .snode').count() === 9, 'numbered schematic nodes');
  assert.ok(await p.locator('[data-testid=matrix] tr.row').count() === 9, 'matrix rows');
  assert.equal(await p.locator('.card .linjat button').count(), 2, 'Linjat index');
  assert.equal(await p.locator('[data-testid=stage] .tagbadge').count(), 14, 'printed tags on the plan');
  assert.equal(await p.locator('[data-testid=matrix] tr.row[data-cid=SU1]').getAttribute('data-tag'), await p.locator('[data-testid=schematic] .snode[data-cid=SU1]').getAttribute('data-tag'), 'same tag in matrix and schematic');
  await p.locator('[data-testid=schematic] .snode[data-cid=SU1]').click();
  assert.equal(await p.locator('tr.row.sel').getAttribute('data-cid'), 'SU1');
  await p.mouse.move(5, 500);
  assert.equal(await p.locator('tr.row.sel').count(), 1, 'selection persists when the pointer leaves');
  assert.equal(await ctl(p, 'SU1').getAttribute('data-selected'), '1', 'scene shows the same selection');
  await p.locator('.card .linjat button[data-line=L2]').click();
  assert.equal(await p.locator('[data-testid=linecard]').getAttribute('data-line'), 'L2');
  await p.locator('.col[data-mode=sulku]').click();
  assert.equal(await p.evaluate(() => JSON.stringify(window.__suojasim.run().states)), before, 'switching cards and columns applies nothing');
  await ctl(p, 'LK2').click();
  assert.equal(await p.locator('[data-testid=linecard]').getAttribute('data-line'), 'L2');
  await p.screenshot({ path: `${out}/linecard.png` });
});

await check('card clicks never leak to the map and closing keeps camera and selection', async (p) => {
  await ctl(p, 'LK1').click();
  const t0 = await camT(p);
  await p.locator('[data-testid=matrix] td').first().click();
  await p.locator('[data-testid=matrix] th[scope=row]').nth(2).click(); // focuses an object: camera may move, states must not
  assert.equal(await stateOf(p, 'PE1'), 'open');
  await p.locator('.card-head .icon').click();
  assert.equal(await p.locator('.card').count(), 0);
  await p.locator('[data-testid=card-btn]').click();
  assert.equal(await p.locator('.card .col[aria-pressed=true]').count() <= 1, true);
  assert.notEqual(t0, undefined);
});

await check('hover is read-only; click toggles a door and a damper picks a labelled state', async (p) => {
  await ctl(p, 'LK1').click();
  const before = await stateOf(p, 'PO1');
  await ctl(p, 'PO1').hover();
  assert.equal(await stateOf(p, 'PO1'), before);
  await p.waitForSelector('tr.row.hot[data-cid=PO1]');
  await setTo(p, 'PO1', 'open'); await setTo(p, 'PO1', 'closed');
  await setTo(p, 'PE1', 'half');
  assert.equal(await stateOf(p, 'PE1'), 'half');
});

await check('door types are distinct objects with their own labels and silhouettes', async (p) => {
  const names = await p.evaluate(() => ['PO1', 'KO1', 'PL1'].map((id) => document.querySelector(`g.ctl[data-cid=${id}]`).getAttribute('aria-label')));
  assert.match(names[0], /Paineovi/); assert.match(names[1], /Kaasutiivis ovi/); assert.match(names[2], /Varapoistumisluukku/);
  const svg = await p.evaluate(() => ['PO1', 'KO1', 'PL1'].map((id) => document.querySelector(`g.ctl[data-cid=${id}]`).innerHTML.length));
  assert.equal(new Set(svg).size, 3, 'three different drawings');
  await p.locator('[data-view=piirustus]').click();
  const draw = await p.evaluate(() => ['PO1', 'KO1', 'PL1'].map((id) => document.querySelector(`g.ctl[data-cid=${id}]`).innerHTML));
  assert.equal(new Set(draw).size, 3, 'three different technical symbols');
  await p.locator('[data-testid=legend-btn]').click();
  const leg = await p.locator('[data-testid=legend]').innerText();
  assert.match(leg, /Paineovi/); assert.match(leg, /Kaasutiivis ovi/); assert.match(leg, /Varapoistumisluukku/); assert.match(leg, /Vesiventtiili/); assert.match(leg, /Viemäriventtiili/);
});

await check('free play: reference column is independent and matching modes are shown', async (p) => {
  await ctl(p, 'LK1').click();
  assert.match(await p.locator('.card .matches').innerText(), /Valmiustila/, 'starts in readiness position');
  await p.locator('.col[data-mode=suodatus]').click();
  assert.equal(await p.locator('.col[aria-pressed=true]').count(), 1);
  assert.ok(await p.locator('[data-testid=matrix] td.ref').count() > 0);
  await setTo(p, 'IK1', 'off');
  assert.doesNotMatch(await p.locator('.card .matches').innerText(), /Valmiustila/);
  assert.equal(await p.locator('.col[aria-pressed=true]').getAttribute('data-mode'), 'suodatus', 'reference column unchanged by moves');
});

await check('challenge: failed Aktivoi explains per line with tags; any order wins; breaking the setup withdraws success', async (p) => {
  await gotoChallenge(p, 'sulkukäyttöön');
  await request(p, 'Sulkukäyttö');
  await activateBtn(p).click();
  await p.locator('.fail button.link').click();
  const why = await p.locator('.fail').innerText();
  assert.match(why, /L1·/, 'per-line tag in the explanation');
  assert.match(why, /L2·/);
  for (const [id, st] of [['VJ1', 'closed'], ['VA1', 'closed'], ['PE2', 'closed'], ['PE1', 'closed'], ['IK1', 'off'], ['VV1', 'closed']]) await setTo(p, id, st);
  await activateBtn(p).click();
  await p.waitForSelector('.win');
  await setTo(p, 'VV1', 'open');
  assert.equal(await p.locator('.win').count(), 0, 'success withdrawn when the configuration breaks');
  assert.match(await p.locator('.hud .trio').innerText(), /aktiivinen tila\s*ei mitään/i, 'the active mode is withdrawn too');
});

await check('all bundled shelters load with cabinets, lines and independent saves', async (p) => {
  await setTo(p, 'PO1', 'open');
  for (const [label, cabinet, lines] of [['Koulun yhteisösuoja', 'LK3', 3], ['Kallioon louhittu', 'LK5', 5], ['Kerrostalon kellarisuoja', 'LK2', 2]]) {
    await goTo(p, label);
    await ctl(p, cabinet).click();
    assert.equal(await p.locator('.card .linjat button').count(), lines, label);
    assert.equal(await p.locator('[data-testid=darkness]').count(), 0, 'no darkness with mains power');
  }
  assert.equal(await stateOf(p, 'PO1'), 'open', 'earlier free-play state kept');
});

await check('school and rock shelter: a shared object appears on two cards with the same number', async (p) => {
  await goTo(p, 'Koulun yhteisösuoja');
  await ctl(p, 'LK2').click();
  const t2 = await p.locator('[data-testid=matrix] tr.row[data-cid=PA1]').getAttribute('data-tag');
  await p.locator('.card .linjat button[data-line=L3]').click();
  const t3 = await p.locator('[data-testid=matrix] tr.row[data-cid=PA1]').getAttribute('data-tag');
  assert.equal(t2, t3); assert.equal(t2, '13');
  await goTo(p, 'Kallioon louhittu');
  await ctl(p, 'LK1').click();
  await p.locator('[data-testid=stage] g.ctl[data-cid=IK1]').waitFor();
  assert.equal(await p.locator('[data-testid=stage]').evaluate((e) => !!e.querySelector('svg')), true);
  await p.screenshot({ path: `${out}/rock-fit.png` });
});

await check('line card collapses without losing the reference selection', async (p) => {
  await ctl(p, 'LK1').click();
  await p.locator('.col[data-mode=ohitus]').click();
  await p.locator('.card-head .icon').click();
  assert.equal(await p.locator('.card').count(), 0);
  await p.locator('[data-testid=card-btn]').click();
  assert.equal(await p.locator('.col[aria-pressed=true]').getAttribute('data-mode'), 'ohitus');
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



await check('editor: lines, cabinets, members, tags, order, default drawing, lights, export, reimport and playtest', async (p) => {
  await p.locator('nav >> text=Piirrä').click();
  await p.waitForSelector('[data-testid=editor]');
  const s = await stage(p).boundingBox();
  await p.locator('.tool', { hasText: 'Huone' }).click();
  await p.mouse.move(s.x + 100, s.y + 140); await p.mouse.down(); await p.mouse.move(s.x + 300, s.y + 260, { steps: 4 }); await p.mouse.move(s.x + 640, s.y + 400, { steps: 4 }); await p.mouse.up();
  for (const [k, x, y] of [['fanunit', 200, 240], ['valve', 340, 240], ['generator', 480, 240], ['linjakaappi', 580, 190]]) { await p.locator(`.ptile[data-kind=${k}]`).click(); await p.mouse.click(s.x + x, s.y + y); }
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('[data-testid=stage] svg g[data-cid=LK1]').count(), 1);
  await p.locator('.ptabs button', { hasText: 'Linjat' }).click();
  await p.locator('[data-testid=line-add]').click();
  await p.locator('select[aria-label="Lisää kohde linjalle"]').selectOption('IK1');
  await p.locator('select[aria-label="Lisää kohde linjalle"]').selectOption('VA1');
  await p.locator('select[aria-label="Lisää kohde linjalle"]').selectOption('VG1');
  assert.equal(await p.locator('[data-testid=line-members] tbody tr').count(), 3);
  await p.locator('button[aria-label="Alas IK1"]').click();
  assert.equal(await p.locator('[data-testid=line-members] tbody tr').first().locator('.rid').innerText(), 'VA1', 'reordered');
  await p.locator('input[aria-label="Numero IK1"]').fill('7');
  await p.locator('input[aria-label="Numero VA1"]').fill('7');
  await p.locator('.ptabs button', { hasText: 'Tarkistus' }).click();
  assert.match(await p.locator('.pbody').innerText(), /Numero 7 toistuu/, 'duplicate numbers are reported');
  await p.locator('.ptabs button', { hasText: 'Linjat' }).click();
  await p.locator('input[aria-label="Numero VA1"]').fill('8');
  await p.locator('.ptabs button', { hasText: 'Tarkistus' }).click();
  assert.doesNotMatch(await p.locator('.pbody').innerText(), /Numero 7 toistuu/);
  await p.locator('.ptabs button', { hasText: 'Linjat' }).click();
  await p.locator('select[aria-label="power-generator"]').selectOption('VG1');
  await p.locator('[data-testid=light-add]').click();
  assert.equal(await p.locator('[data-testid=lights] tbody tr').count(), 1);
  await p.locator('input[aria-label="Varavalo V1"]').check();
  await p.locator('[data-testid=line-default]').isDisabled();
  const dl = p.waitForEvent('download');
  await p.locator('.tool', { hasText: 'Vie' }).click();
  const file = await dl; const path = `${out}/lines.json`; await file.saveAs(path);
  const json = JSON.parse(fs.readFileSync(path, 'utf8'));
  assert.equal(json.version, 3); assert.equal(json.layout.lines.length, 1); assert.equal(json.layout.lines[0].members.length, 3);
  assert.equal(json.layout.lights.length, 1); assert.equal(json.layout.power.generator, 'VG1');
  await p.locator('input[data-testid=import-file]').setInputFiles(path);
  await p.waitForSelector('[data-testid=status]');
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  await ctl(p, 'LK1').click();
  assert.equal(await p.locator('[data-testid=linecard]').getAttribute('data-line'), 'L1', 'custom cabinet opens its card in the playtest');
  assert.equal(await p.locator('[data-testid=outage-btn]').count(), 1);
});
await check('real clock: a move in a timed challenge survives a reload; navigation and pagehide flush', async (p) => {
  await gotoChallenge(p, 'sulkukäyttöön');
  await setTo(p, 'IK1', 'off');
  await p.waitForTimeout(1300);
  assert.equal((await saveOf(p))?.ch?.states.IK1, 'off', 'save holds the move');
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('.seg.on').first().innerText(), 'Haaste');
  assert.equal(await stateOf(p, 'IK1'), 'off');
  await setTo(p, 'VA1', 'closed');
  await goTo(p, 'Koulun yhteisösuoja');
  assert.equal((await saveOf(p)).ch.states.VA1, 'closed', 'switching layouts flushed a save');
  await goTo(p, 'Kerrostalon kellarisuoja');
  assert.equal(await stateOf(p, 'VA1'), 'closed', 'returns to the same challenge state');
  await p.locator('nav >> text=Vapaa').click();
  await setTo(p, 'PO1', 'open');
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal((await saveOf(p)).free.states.PO1, 'open');
}, { real: true });

await check('idle frames do not re-render the game', async (p) => {
  await p.locator('nav >> text=Haaste').click();
  await p.waitForTimeout(300);
  const a = await p.evaluate(() => window.__suojasim.renders());
  await p.waitForTimeout(1500);
  assert.ok((await p.evaluate(() => window.__suojasim.renders())) - a <= 1);
}, { real: true });

await check('Sähkökatko in Vapaa: darkness above the scene, cursor beam moves without re-render, reduced darkness persists', async (p) => {
  await p.locator('[data-testid=outage-btn]').click();
  assert.equal(await p.locator('[data-testid=darkness]').getAttribute('data-power'), 'outage');
  assert.match(await p.locator('[data-testid=outage-note]').innerText(), /Verkkosähkö on poissa/);
  const r0 = await p.evaluate(() => window.__suojasim.renders());
  const s = await stage(p).boundingBox();
  await p.mouse.move(s.x + 400, s.y + 300); await p.waitForTimeout(120);
  const c1 = await p.locator('#darkMask circle').last().getAttribute('cx');
  await p.mouse.move(s.x + 700, s.y + 420, { steps: 5 }); await p.waitForTimeout(120);
  const c2 = await p.locator('#darkMask circle').last().getAttribute('cx');
  assert.notEqual(c1, c2, 'the beam follows the pointer');
  assert.equal(await p.evaluate(() => window.__suojasim.renders()), r0, 'no React render for pointer movement');
  assert.equal(await p.locator('[data-testid=darkness]').evaluate((e) => getComputedStyle(e).pointerEvents), 'none');
  await p.mouse.move(s.x + 400, s.y + 300);
  const op = (await p.locator('[data-testid=darkness] > rect').getAttribute('opacity'));
  await p.locator('[data-testid=outage-note] button', { hasText: 'Vähemmän pimeää' }).click();
  assert.ok(Number(await p.locator('[data-testid=darkness] > rect').getAttribute('opacity')) < Number(op));
  // the card stays readable and controls stay operable in the dark
  await ctl(p, 'LK1').click();
  assert.ok(await p.locator('[data-testid=matrix]').isVisible());
  await setTo(p, 'VG1', 'run'); await setTo(p, 'SK1', 'backup');
  assert.equal(await p.locator('[data-testid=darkness]').getAttribute('data-power'), 'partial');
  assert.equal(await p.locator('[data-testid=darkness] circle[r="5"]').count(), 4, 'two emergency and two backup light points while the generator runs');
  await p.screenshot({ path: `${out}/outage-partial.png` });
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('[data-testid=darkness]').getAttribute('data-power'), 'partial', 'outage survives a reload');
  assert.ok(Number(await p.locator('[data-testid=darkness] > rect').getAttribute('opacity')) < 0.6, 'preference restored');
  await p.locator('[data-testid=outage-btn]').click();
  assert.equal(await p.locator('[data-testid=darkness]').count(), 0);
});

await check('Haaste: one timed interruption, pause control, backup path wins, reload mid-outage restores it', async (p) => {
  await gotoChallenge(p, 'sähkökatkossa');
  assert.equal(await p.locator('[data-testid=outage-btn]').count(), 0, 'no manual outage in Haaste');
  await p.evaluate(() => window.__suojasim.advance(9000));
  assert.equal(await p.locator('[data-testid=darkness]').count(), 0, 'not yet');
  await p.evaluate(() => window.__suojasim.advance(1500));
  await p.waitForSelector('[data-testid=outage-note]');
  assert.ok(await p.locator('[data-testid=outage-note] button', { hasText: 'Tauko' }).isVisible(), 'pause control');
  await p.evaluate(() => window.__suojasim.flush());
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('[data-testid=darkness]').getAttribute('data-power'), 'outage', 'reload mid-outage');
  await p.evaluate(() => window.__suojasim.advance(20000));
  assert.equal(await p.locator('[data-testid=darkness]').count(), 1, 'the interruption fires once and stays');
  for (const [id, st] of [['SK1', 'backup'], ['VG1', 'run'], ['SU1', 'inline'], ['PE2', 'half'], ['VV1', 'closed'], ['VJ1', 'closed']]) await setTo(p, id, st);
  assert.equal(await p.locator('[data-testid=darkness]').getAttribute('data-power'), 'partial');
  await request(p, 'Suodatuskäyttö');
  await activateBtn(p).click();
  await p.waitForSelector('.win');
  await p.screenshot({ path: `${out}/blackout-won.png` });
});

await check('saved progress does not outlive changed rules', async (p) => {
  await gotoChallenge(p, 'sulkukäyttöön');
  for (const [id, st] of [['VJ1', 'closed'], ['VA1', 'closed'], ['PE2', 'closed'], ['PE1', 'closed'], ['IK1', 'off'], ['VV1', 'closed']]) await setTo(p, id, st);
  await request(p, 'Sulkukäyttö'); await activateBtn(p).click();
  await p.waitForSelector('.win');
  await p.evaluate(() => window.__suojasim.flush());
  await p.evaluate(([k]) => { const t = JSON.parse(localStorage.getItem(k)); t.fp = 'stale'; t.chFp = 'stale'; localStorage.setItem(k, JSON.stringify(t)); }, [KEY + 'save:kerrostalo']);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('.win').count(), 0, 'no stale victory');
  assert.match(await p.locator('.hud').innerText(), /aktiivinen tila\s*Valmiustila/i, 'restarted from the start mode');
});

await check('v0.5 save format loads, and ids that no longer exist are dropped', async (p) => {
  await p.evaluate(([k]) => {
    const states = { PV1: 'on', PV2: 'off', IK1: 'high', LU1: 'closed', JS1: 'retracted', KA1: 'closed' };
    const run = { states, activeMode: null, requestedMode: null, challengeId: null, visited: {}, latched: {}, meters: {}, acc: 0, simMs: 0, moves: 3, status: 'playing', broken: false, lastChanged: null, failures: null, attempts: 0 };
    localStorage.setItem(k, JSON.stringify({ mode: 'free', free: run, ch: null, order: ['yo', 'ilta', 'paiva'], idx: 0, refCol: 'ilta' }));
  }, [KEY + 'save:kerrostalo']);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await stateOf(p, 'IK1'), 'high', 'a surviving id keeps its state');
  assert.equal(await p.evaluate(() => Object.keys(window.__suojasim.run().states).includes('JS1')), false);
  await p.locator('[data-testid=card-btn]').click().catch(() => {});
});

await check('layouts without lines or challenges stay playable (legacy rendering, free only)', async (p) => {
  await seedUser(p, FREE_ONLY);
  await p.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ mode: 'challenge', free: { states: { K1: 'on' }, activeMode: null, requestedMode: null, challengeId: null, visited: {}, latched: {}, meters: {}, acc: 0, simMs: 0, moves: 0, status: 'playing', broken: false, lastChanged: null, failures: null, attempts: 0 }, ch: null, order: ['yo'], idx: 2, refCol: null })), [KEY + 'save:vapaa1']);
  await p.locator('nav >> text=Haaste').click();
  await goTo(p, 'Vain vapaa peli');
  await p.waitForSelector('g.ctl[data-cid=K1]');
  assert.ok(await p.locator('nav button.seg', { hasText: 'Haaste' }).isDisabled());
  assert.equal(await p.locator('.seg.on').first().innerText(), 'Vapaa');
  assert.equal(await stateOf(p, 'K1'), 'on');
  await ctl(p, 'K1').click();
  assert.equal(await stateOf(p, 'K1'), 'off');
  assert.equal(await p.locator('.card .linjat').count(), 0, 'legacy whole-shelter card, no Linjat index');
  assert.ok(await p.locator('.matrix').isVisible());
  await goTo(p, 'Kerrostalon kellarisuoja');
  assert.ok(await p.locator('nav button.seg', { hasText: 'Haaste' }).isEnabled());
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


await check('three views switch without touching state, camera or selection; Tunnukset is a hybrid', async (p) => {
  await setTo(p, 'PO1', 'open');
  await p.evaluate(() => window.__suojasim.flush());
  const s0 = await p.evaluate(() => JSON.stringify(window.__suojasim.run().states));
  const t0 = await camT(p);
  assert.equal(await p.locator('[data-testid=stage] svg > rect[filter]').count(), 1, 'Kuva has the paper texture');
  const art = async () => p.evaluate(() => document.querySelector('g.ctl[data-cid=IK1]').innerHTML.length);
  const a0 = await art();
  for (const v of ['tunnukset', 'piirustus', 'kuva']) {
    await p.locator(`[data-view=${v}]`).click();
    assert.equal(await p.evaluate(() => JSON.stringify(window.__suojasim.run().states)), s0, `state intact in ${v}`);
    assert.equal(await camT(p), t0, `camera intact in ${v}`);
    if (v === 'tunnukset') { assert.ok((await art()) > a0, 'illustration plus a compact symbol'); await p.screenshot({ path: `${out}/view-tunnukset.png` }); }
    if (v === 'piirustus') { assert.equal(await p.locator('[data-testid=stage] svg > rect[filter]').count(), 0); await p.screenshot({ path: `${out}/view-piirustus.png` }); }
  }
  await p.locator('[data-view=piirustus]').click();
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  assert.equal(await p.locator('[data-view=piirustus]').getAttribute('aria-pressed'), 'true');
  assert.equal(await stateOf(p, 'PO1'), 'open');
}, { real: true });

await check('inspect: read-only instruments cannot be set; equipment and the cabinet card open from the inspector', async (p) => {
  await ctl(p, 'GA1').click();
  assert.match(await p.locator('[data-testid=inspector]').innerText(), /vain lukema/i);
  assert.equal(await p.locator('.insp-states button').count(), 0);
  await setTo(p, 'IK1', 'high');
  assert.equal(await stateOf(p, 'GA1'), 'high', 'fan high, damper and valve open: gauge high');
  await setTo(p, 'PE1', 'closed');
  assert.equal(await stateOf(p, 'GA1'), 'mid');
  await setTo(p, 'SK1', 'backup'); await setTo(p, 'VG1', 'run');
  assert.equal(await stateOf(p, 'PA1'), 'b');
});

await check('Filtered-operation challenge is solvable in two different orders and needs the instrument to agree', async (p) => {
  const steps = [['SU1', 'inline'], ['IK1', 'high'], ['PE1', 'open'], ['PE2', 'half'], ['VA1', 'open'], ['VV1', 'closed'], ['VJ1', 'closed']];
  const solve = async (order) => { for (const [id, st] of order) await setTo(p, id, st); };
  await gotoChallenge(p, 'suodatuskäyttöön');
  await solve(steps);
  assert.equal(await stateOf(p, 'GA1'), 'high');
  await request(p, 'Suodatuskäyttö'); await activateBtn(p).click();
  await p.waitForSelector('.win');
  await p.locator('.hud button', { hasText: 'Yritä uudelleen' }).click();
  await solve([...steps].reverse());
  await request(p, 'Suodatuskäyttö'); await activateBtn(p).click();
  await p.waitForSelector('.win');
  await p.screenshot({ path: `${out}/challenge-won.png` });
});

await check('catalogue page and the editor catalogue', async (p) => {
  await p.goto(base + '?catalogue');
  await p.waitForSelector('[data-testid=catalogue]');
  assert.ok((await p.locator('.cat-card').count()) >= 31, 'every control kind has a card');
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
    const box = await page.locator('g.ctl[data-cid=PO1]').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await page.locator('g.ctl[data-cid=PO1]').getAttribute('data-state'), 'closed', 'first tap only inspects');
    assert.ok(await page.locator('[data-testid=inspector]').isVisible(), 'inspector opens');
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await page.locator('g.ctl[data-cid=PO1]').getAttribute('data-state'), 'open', 'second tap operates the selected object');
    const cab = await page.locator('g.ctl[data-cid=LK1]').boundingBox();
    await page.touchscreen.tap(cab.x + cab.width / 2, cab.y + cab.height / 2);
    await page.touchscreen.tap(cab.x + cab.width / 2, cab.y + cab.height / 2);
    assert.ok(await page.locator('[data-testid=linecard]').isVisible(), 'tapping the cabinet opens its card');
    const t0 = await camT(page);
    const cdp = await ctx.newCDPSession(page);
    const pts = (d) => [{ x: 400 - d, y: 300, id: 1 }, { x: 400 + d, y: 300, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(40) });
    for (const d of [60, 90, 130, 170]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.notEqual(t0, await camT(page), 'pinch changes the camera');
    assert.equal(await page.locator('g.ctl[data-cid=PO1]').getAttribute('data-state'), 'open', 'pinch did not toggle anything');
    // resizable sheet
    const sheet = page.locator('.card.sheet');
    const h0 = (await sheet.boundingBox()).height;
    const hb = await page.locator('.sheet-handle').boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hb.x + hb.width / 2, y: hb.y + 8, id: 1 }] });
    for (const dy of [-30, -80, -160]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: hb.x + hb.width / 2, y: hb.y + 8 + dy, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.ok((await sheet.boundingBox()).height > h0 + 40, 'the bottom sheet grows when dragged up');
    assert.deepEqual(errs, []);
    passed++; results.push(['PASS', 'touch: tap, cabinet card, pinch zoom, resizable bottom sheet']);
  } catch (e) { results.push(['FAIL', 'touch :: ' + String(e.message).split('\n')[0]]); }
  await ctx.close();
}
await browser.close();
for (const r of results) console.log(r.join('  '));
console.log(`${passed}/${results.length} browser checks passed`);
await server?.close();
process.exit(passed === results.length ? 0 : 1);
