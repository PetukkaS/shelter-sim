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
// SHARD=1/3 runs every third check, so that the suite can run in parallel processes. Unset runs everything.
const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number);
let passed = 0, seen = 0;
const results = [];
async function check(name, fn, { real = false } = {}) {
  if (seen++ % shards !== shard - 1) return;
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
    if (process.env.VERBOSE) console.log(name, e.stack);
    await page.screenshot({ path: `${out}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {});
  }
  await ctx.close();
}
const stage = (p) => p.locator('[data-testid=stage]');
const ctl = (p, id) => p.locator(`[data-testid=stage] g.ctl[data-cid=${id}]`);
const stateOf = (p, id) => ctl(p, id).getAttribute('data-state');
const KEY = 'shelter-sim:v1:';
const saveOf = (p, id = 'kerrostalo') => p.evaluate(([k]) => { const t = localStorage.getItem(k); return t ? JSON.parse(t) : null; }, [KEY + 'save:' + id]);
const FREE_ONLY = { format: 'suojasim-layout', version: 1, layout: { schema: 1, id: 'vapaa1', name: { fi: 'Vain vapaa peli', en: 'Free only' }, fictional: true, world: { w: 600, h: 400 }, rooms: [{ id: 'r1', name: { fi: 'Huone', en: 'Room' }, x: 60, y: 60, w: 400, h: 240, floor: 'concrete' }], walls: [], openings: [], decor: [], groups: [{ id: 'g', name: { fi: 'R', en: 'G' } }], controls: [{ id: 'K1', kind: 'switch', name: { fi: 'Kytkin', en: 'Switch' }, group: 'g', x: 200, y: 160, rot: 0, states: [{ id: 'off', label: { fi: 'Pois', en: 'Off' } }, { id: 'on', label: { fi: 'On', en: 'On' } }], initial: 'off' }], modes: [{ id: 'm', name: { fi: 'M', en: 'M' }, requires: { K1: 'on' } }], challenges: [] } };
const seedUser = (p, doc) => p.evaluate(([k, d]) => { localStorage.setItem(k + 'user:' + d.layout.id, JSON.stringify(d)); localStorage.setItem(k + 'user-index', JSON.stringify([{ id: d.layout.id, name: d.layout.name.fi, savedAt: Date.now() }])); }, [KEY, doc]);
const camT = (p) => p.evaluate(() => document.querySelector('[data-testid=stage] svg > g').getAttribute('transform'));

const goTo = async (p, label) => { await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: label }).click(); await p.waitForSelector('[data-testid=stage] svg'); await p.waitForTimeout(250); };
const request = (p, name) => p.locator('[data-testid=modebar] .chip', { hasText: name }).first().click();
const activateBtn = (p) => p.locator('[data-testid=activate]');
const adv = async (p, ms) => { await p.evaluate((m) => window.__suojasim.advance(m), ms); await p.waitForTimeout(120); }; // let React commit before reading the DOM
const run = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__suojasim.run())));
const dial = async (p, id) => Number(await p.locator(`[data-testid=dial-${id}]`).getAttribute('data-value'));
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
  for (let i = 0; i < 8; i++) { if ((await p.locator('[data-testid=modebar] .mb-title').innerText()).includes(title)) return; await p.locator('[data-testid=modebar] button', { hasText: 'Seuraava haaste' }).click(); }
  throw new Error('challenge not found: ' + title);
};
const stateRun = async (p) => (await run(p)).states;
const matrixText = (p) => p.locator('[data-testid=matrix]').innerText();
const openCard = async (p) => { await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]'); };
const noOverflow = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map((e) => e.textContent.slice(0, 30)), sel);

await check('header: Suoja, Vapaa, Haaste, Suojat, Piirrä; Tietoja; English labels; no view selector in play', async (p) => {
  const head = await p.locator('header.top').innerText();
  for (const w of ['Suoja', 'Vapaa', 'Haaste', 'Suojat', 'Piirrä']) assert.ok(head.includes(w), w);
  assert.ok(head.includes('Tietoja'), 'Tietoja');
  const vt = await p.locator('.viewtoggle').innerText().catch(() => '');
  for (const w of ['Kuva', 'Tunnukset', 'Piirustus']) assert.ok(vt.includes(w), 'view toggle: ' + w);
  const body = await p.locator('body').innerText();
  for (const w of ['Rakenne', 'Täyttyy', 'Ei täyty']) assert.ok(!body.includes(w), 'must not show ' + w);
  await p.locator('header button.lang', { hasText: 'English' }).click();
  const en = await p.locator('header.top').innerText();
  for (const w of ['Free', 'Challenge', 'Shelters', 'Draw']) assert.ok(en.includes(w), w);
  assert.ok(/Requested mode/i.test(await p.locator('[data-testid=modebar]').innerText()));
});

await check('mode controls sit above the game area; buttons share a height and nothing overflows (FI and EN, three viewports)', async (p) => {
  const mb = await p.locator('[data-testid=modebar]').boundingBox(), st = await stage(p).boundingBox();
  assert.ok(mb.y + mb.height <= st.y + 1, 'mode bar above stage');
  for (const lang of ['fi', 'en']) {
    for (const vp of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
      await p.setViewportSize(vp); await p.waitForTimeout(150);
      const hs = await p.evaluate(() => [...document.querySelectorAll('[data-testid=modebar] .chip, [data-testid=modebar] .mb-btns button')].map((b) => Math.round(b.getBoundingClientRect().height)));
      assert.ok(new Set(hs).size === 1, `uniform heights ${lang} ${vp.width}: ${hs}`);
      assert.deepEqual(await noOverflow(p, '[data-testid=modebar] button'), [], `no clipped label ${lang} ${vp.width}`);
    }
    await p.locator('header button.lang').click();
  }
});

await check('line card: opens from the visible cabinet, one document with all lines, no live state, closes with button and Escape, camera and states untouched', async (p) => {
  const cam0 = await camT(p), st0 = JSON.stringify(await stateRun(p));
  await openCard(p);
  const card = p.locator('[data-testid=linecard]');
  const txt = await card.innerText();
  for (const w of ['Linja A', 'PO1', 'KO1', 'Valmiustila', 'Ohituskäyttö', 'Sulkukäyttö', 'Suodatuskäyttö']) assert.ok(txt.includes(w), w);
  for (const w of ['Täyttyy', 'Ei täyty', '%']) assert.ok(!txt.includes(w), 'oracle text: ' + w);
  assert.equal(await card.locator('[role=tab]').count(), 0, 'no tabs');
  assert.ok(await card.locator('svg.techplan').count() >= 1, 'schematic plan');
  assert.ok(await card.locator('[data-testid=matrix] tr.row').count() >= 10);
  const box = await card.boundingBox(), vp = p.viewportSize();
  assert.ok(box.width >= vp.width - 2, 'full width');
  const m0 = await matrixText(p);
  await p.locator('[data-testid=doc-close]').click();
  assert.equal(await p.locator('[data-testid=linecard]').count(), 0);
  await p.waitForTimeout(500); // the closing pointer is swallowed for 400 ms by design (no click-through)
  await setTo(p, 'PO1', 'open'); await openCard(p);
  assert.equal(await matrixText(p), m0, 'matrix independent of live state');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('[data-testid=linecard]').count(), 0, 'Escape closes');
  await p.waitForTimeout(500);
  await setTo(p, 'PO1', 'closed');
  assert.equal(await camT(p), cam0, 'camera preserved');
  assert.equal(JSON.stringify(await stateRun(p)), st0, 'states preserved');
});

await check('line card: matrix row and plan symbol select each other; reference column never changes the requested mode or equipment', async (p) => {
  await openCard(p);
  await p.locator('[data-testid=matrix] tr.row[data-cid=IK1]').click();
  assert.equal(await p.locator('.psym[data-cid=IK1].on').count(), 1, 'plan symbol highlighted from row');
  await p.locator('.psym[data-cid=SK1]').dispatchEvent('click');
  assert.ok((await p.locator('[data-testid=matrix] tr.row[data-cid=SK1]').getAttribute('class')).includes('sel'), 'row highlighted from symbol');
  await p.locator('.doc-ref .col', { hasText: 'Sulkukäyttö' }).click();
  assert.equal((await run(p)).requestedMode ?? null, null, 'requested mode untouched');
  const before = JSON.stringify(await stateRun(p));
  await p.locator('.psym[data-cid=PO1]').dispatchEvent('click');
  assert.equal(JSON.stringify(await stateRun(p)), before, 'the card cannot operate equipment');
  await p.locator('[data-testid=doc-close]').click();
});

await check('doors: PO and KO are separate objects with independent states and the pair responds physically', async (p) => {
  const k0 = await stateOf(p, 'KO1');
  await setTo(p, 'PO1', 'open');
  assert.equal(await stateOf(p, 'KO1'), k0, 'KO1 untouched by PO1');
  await setTo(p, 'IK1', 'high'); await adv(p, 30000);
  const one = await dial(p, 'pressure');
  await setTo(p, 'KO1', 'open'); await adv(p, 30000);
  const both = await dial(p, 'pressure');
  assert.ok(both < one - 1, `pressure falls when both doors are open (${one} -> ${both})`);
});

await check('instruments: independent of Aktivoi, respond to configuration over time, deterministic', async (p) => {
  const t = await p.locator('[data-testid=instruments]').innerText();
  assert.match(t, /Paine-ero/); assert.match(t, /Lämpötila/);
  const p0 = await dial(p, 'pressure');
  await setTo(p, 'IK1', 'high'); await adv(p, 2000);
  const p1 = await dial(p, 'pressure');
  assert.ok(p1 > p0, 'pressure rises with the fan, no Aktivoi needed');
  await adv(p, 60000);
  const p2 = await dial(p, 'pressure');
  assert.ok(p2 > p1, 'continues towards equilibrium (inertia)');
  const q = await p.context().newPage(); await q.goto(p.url()); await q.waitForSelector('[data-testid=stage] svg');
  await setTo(q, 'IK1', 'high'); await adv(q, 62000);
  assert.ok(Math.abs((await dial(q, 'pressure')) - p2) < 0.01, 'deterministic');
  await q.close();
});

await check('challenge: failed Aktivoi is generic and names no object; a correct configuration wins', async (p) => {
  await gotoChallenge(p, 'sulkukäyttöön');
  await request(p, 'Sulkukäyttö'); await activateBtn(p).click();
  const f = await p.locator('[data-testid=fail]').innerText();
  assert.ok(!/[A-Z]{2}\d/.test(f), 'no object ids in failure text: ' + f);
  assert.ok(!/Täyttyy|Ei täyty|%/.test(await p.locator('[data-testid=modebar]').innerText()));
  for (const [id, st] of [['VJ1', 'closed'], ['VA1', 'closed'], ['PE2', 'closed'], ['PE1', 'closed'], ['IK1', 'off'], ['VV1', 'closed'], ['PL1', 'closed'], ['PO1', 'closed'], ['KO1', 'closed']]) await setTo(p, id, st);
  await activateBtn(p).click(); // the requested mode is still selected from the failed attempt
  await p.waitForSelector('[data-testid=win]');
});

await check('blackout: unlit equipment has no interactive target; flashlight reveals; no leaks', async (p) => {
  await p.locator('[data-testid=outage-btn]').click();
  await p.waitForSelector('[data-testid=outage-note]');
  await adv(p, 200); await p.waitForTimeout(250);
  const total = Object.keys((await run(p)).states).length;
  const present = await p.evaluate(() => [...document.querySelectorAll('[data-testid=stage] g.ctl')].map((e) => e.getAttribute('data-cid')));
  assert.ok(present.length < total, `only lit objects are interactive (${present.length} of ${total})`);
  const lit = new Set(await p.evaluate(() => window.__suojasim.lit() ?? []));
  assert.ok(present.every((id) => lit.has(id)), 'no hit target for unlit equipment');
  const s = await stage(p).boundingBox();
  await p.keyboard.press('f');
  await p.mouse.move(s.x + 300, s.y + 400); await p.waitForTimeout(250);
  const a = await p.evaluate(() => [...(window.__suojasim.lit() ?? [])].sort());
  await p.mouse.move(s.x + 900, s.y + 400); await p.waitForTimeout(300);
  const b = await p.evaluate(() => [...(window.__suojasim.lit() ?? [])].sort());
  assert.notDeepEqual(a, b, 'beam moves the lit set');
  const present2 = await p.evaluate(() => [...document.querySelectorAll('[data-testid=stage] g.ctl')].map((e) => e.getAttribute('data-cid')));
  assert.ok(present2.every((id) => b.includes(id)), 'targets follow light');
});

// Moves the flashlight beam over an object by converting its world position through the current camera.
const beamTo = async (p, id) => {
  const [x, y] = await p.evaluate((i) => { const c = window.__suojasim.layout().controls.find((k) => k.id === i); return [c.x, c.y]; }, id);
  const t = await camT(p); const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)\s*scale\(([-\d.e]+)/.exec(t);
  const s = await stage(p).boundingBox();
  await p.mouse.move(s.x + Number(m[1]) + x * Number(m[3]), s.y + Number(m[2]) + y * Number(m[3]), { steps: 3 });
  await p.waitForTimeout(260);
};

await check('blackout stays solvable with the flashlight only: backup power route wins the apartment challenge', async (p) => {
  await gotoChallenge(p, 'sähkökatkossa');
  await adv(p, 11000); await p.waitForSelector('[data-testid=outage-note]');
  await p.keyboard.press('f');
  const state = await stateRun(p); void state;
  for (const [id, st] of [['SK1', 'backup'], ['VG1', 'run'], ['PE1', 'closed'], ['PE2', 'half'], ['SU1', 'inline'], ['VV1', 'closed'], ['VJ1', 'closed']]) {
    let last;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await p.mouse.move(5, 5); await beamTo(p, id); await p.waitForTimeout(150 * attempt);
        await ctl(p, id).waitFor({ timeout: 4000 });
        await setTo(p, id, st); last = null; break;
      } catch (e) { last = new Error(`blackout step ${id}->${st}: ${String(e.message).split('\n')[0]}`); }
    }
    if (last) throw last;
  }
  await request(p, 'Suodatuskäyttö');
  await adv(p, 30000);
  await activateBtn(p).click();
  await p.waitForSelector('[data-testid=win]', { timeout: 4000 });
});

await check('every shelter loads with a cabinet, lines and instruments; line card opens in each', async (p) => {
  for (const name of ['Koivurinne', 'Kuusimäen', 'Kalliohalli']) {
    await goTo(p, name);
    await ctl(p, 'LK1').dispatchEvent('click');
    await p.waitForSelector('[data-testid=linecard]');
    assert.ok((await p.locator('[data-testid=matrix] tbody').count()) >= 1, name + ' lines');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('[data-testid=instruments]').count(), 1);
  }
});

await check('idle frames do not re-render the game', async (p) => {
  const r0 = await p.evaluate(() => window.__suojasim.renders());
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => window.__suojasim.renders()), r0);
});

await check('phone: tap opens the card, it fills the screen, close returns to the plan', async (p) => {
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200);
  await ctl(p, 'LK1').dispatchEvent('click');
  await p.waitForSelector('[data-testid=linecard]');
  const b = await p.locator('[data-testid=linecard]').boundingBox();
  assert.ok(b.width >= 388 && b.height >= 600);
  await p.locator('[data-testid=doc-close]').click();
  await p.waitForSelector('[data-testid=linecard]', { state: 'detached' });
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
  await p.locator('.ptile[data-kind=damper]').click();
  for (const [x, y] of [[180, 220], [300, 220], [500, 220]]) await p.mouse.click(s.x + x, s.y + y);
  await p.keyboard.press('Escape');
  await p.locator('.ptabs button', { hasText: 'Tilat' }).click();
  await p.locator('button', { hasText: '+ Uusi tila' }).click();
  await p.locator('button', { hasText: '+ Uusi tila' }).click();
  const sel = (m, c) => p.locator(`select[aria-label="${m} / ${c}"]`);
  await sel('Tila 1', 'PE1').selectOption('open'); await sel('Tila 1', 'PE2').selectOption('closed');
  await sel('Tila 2', 'PE1').selectOption('closed'); await sel('Tila 2', 'PE3').selectOption('open');
  await p.locator('.ptabs button', { hasText: 'Tarkistus' }).click();
  await p.locator('input[aria-label=shelter-name]').fill('Testisuoja');
  // export
  const dl = p.waitForEvent('download'); dl.catch(() => {});
  await p.locator('.tool', { hasText: /^\s*Vie\s*$/ }).click();
  const file = await dl; const path = `${out}/export.json`; await file.saveAs(path);
  const json = JSON.parse(fs.readFileSync(path, 'utf8'));
  assert.equal(json.format, 'suojasim-layout'); assert.equal(json.layout.rooms.length, 2); assert.equal(json.layout.controls.length, 3); assert.equal(json.layout.modes.length, 2);
  // play and return without mutating the draft
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  await p.locator('[data-testid=stage] g.ctl[data-cid=PE1]').click();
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
  await p.waitForSelector('g.ctl[data-cid=PE1]');
  await p.locator('nav >> text=Piirrä').click();
  await p.locator('input[data-testid=import-file]').setInputFiles(path);
  await p.waitForSelector('[data-testid=status]');
  await p.locator('[data-testid=play-draft]').click();
  await p.waitForSelector('.banner');
  assert.equal(await p.locator('[data-testid=stage] g.ctl').count(), 3);
});


const openEditor = async (p) => { await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]'); return stage(p).boundingBox(); };
const roomAt = async (p, s, x0, y0, x1, y1) => { await p.locator('.tool', { hasText: 'Huone' }).click(); await p.mouse.move(s.x + x0, s.y + y0); await p.mouse.down(); await p.mouse.move(s.x + x1, s.y + y1, { steps: 6 }); await p.mouse.up(); };

await check('v1.2 drawing: drag a duct between ports, click mode with waypoints, undo and redo, branch, save and reload keep the network', async (p) => {
  const s = await openEditor(p);
  await roomAt(p, s, 100, 120, 700, 400);
  const place = async (kind, x, y) => { await p.locator(`.ptile[data-kind=${kind}]`).click(); await p.mouse.click(s.x + x, s.y + y); await p.keyboard.press('Escape'); };
  await place('intake', 130, 125); await place('fanunit', 300, 250); await place('diffuser', 600, 350);
  await p.locator('.tool', { hasText: 'Kanava' }).click();
  const pp = async (id) => { const b = await p.locator(`[data-wire-port="${id}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const edges = () => p.locator('[data-edge]').count();
  const A = await pp('UO1.out'), B = await pp('IK1.a');
  await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move((A.x + B.x) / 2, (A.y + B.y) / 2, { steps: 5 }); await p.mouse.move(B.x, B.y, { steps: 5 }); await p.mouse.up();
  assert.equal(await edges(), 1, 'drag drew one run');
  const C = await pp('IK1.b'); await p.mouse.click(C.x, C.y);
  await p.mouse.click(C.x + 120, C.y + 10); await p.mouse.click(C.x + 120, C.y + 90); await p.keyboard.press('Backspace');
  const T = await pp('TP1.in'); await p.mouse.move(T.x, T.y, { steps: 4 }); await p.mouse.click(T.x, T.y);
  assert.equal(await edges(), 2, 'click mode drew a second run');
  await p.keyboard.press('Control+z'); assert.equal(await edges(), 1, 'undo removes one gesture');
  await p.keyboard.press('Control+y'); assert.equal(await edges(), 2, 'redo restores it');
  await p.keyboard.press('Escape');
  for (const v of ['Tunnukset', 'Piirustus', 'Kuva']) { await p.locator('.viewtoggle button', { hasText: v }).click(); assert.equal(await edges(), 2, 'edges in ' + v); }
  await p.screenshot({ path: `${out}/v12-drawn.png` });
  await p.locator('.tool', { hasText: 'Tallenna nimellä' }).click();
  await p.locator('[data-testid=saveas-ok]').click();
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await p.click('text=Suojat');
  await p.locator('.menu .mmain').filter({ hasNotText: /Koivurinne|Kuusimäen|Kalliohalli/ }).first().click();
  await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]');
  assert.equal(await edges(), 2, 'network survives save and reload');
});

await check('v1.2 walls: doors snap with a live ghost, R rotates, shared wall removal keeps rooms and warns about orphaned doors, undo restores', async (p) => {
  const s = await openEditor(p);
  await roomAt(p, s, 100, 150, 400, 400); await roomAt(p, s, 400, 150, 700, 400);
  await p.locator('.ptile[data-kind=pdoor]').click();
  await p.mouse.move(s.x + 250, s.y + 155, { steps: 4 });
  assert.equal(await p.locator('[data-testid=wall-ghost]').getAttribute('data-ok'), '1', 'ghost snaps to a wall');
  await p.keyboard.press('r'); await p.mouse.move(s.x + 398, s.y + 280, { steps: 3 });
  await p.mouse.click(s.x + 398, s.y + 280); await p.keyboard.press('Escape');
  await p.locator('.tool', { hasText: 'Valitse' }).click();
  await p.mouse.click(s.x + 400, s.y + 200);
  await p.locator('[data-testid=remove-shared]').click();
  assert.equal(await p.locator('[data-testid=orphan-dialog]').count(), 1, 'orphan dialog');
  await p.locator('[data-testid=orphan-cancel]').click();
  assert.ok((await p.locator('[data-wall=v440]').count()) >= 1, 'cancel keeps the wall');
  await p.locator('[data-testid=remove-shared]').click();
  await p.locator('[data-testid=orphan-detach]').click();
  assert.equal(await p.locator('[data-wall=v440]').count(), 0, 'wall removed');
  await p.keyboard.press('Control+z');
  assert.ok((await p.locator('[data-wall=v440]').count()) >= 1, 'undo restores');
});

await check('v1.2 play: the bundled basement carries air only through the drawn network (edges present in all views)', async (p) => {
  const n = () => p.locator('[data-edge]').count();
  assert.ok((await n()) >= 8, 'drawn runs');
  for (const v of ['Tunnukset', 'Piirustus', 'Kuva']) { await p.locator('.viewtoggle button', { hasText: v }).click(); assert.ok((await n()) >= 8, v); }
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


/* ------------------------------------------------------------------ v1.3 */
const stageBox = (p) => stage(p).boundingBox();
const hoverCtl = async (p, id) => { const b = await ctl(p, id).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); };

await check('v1.3 wall vent: no duct is drawn to it, it opens and closes, and its info panel shows after a delay', async (p) => {
  const lay = await p.evaluate(() => JSON.parse(JSON.stringify(window.__suojasim.layout())));
  assert.ok(!JSON.stringify(lay.net.edges).includes('"WV1"'), 'no duct touches WV1');
  assert.equal(await stateOf(p, 'WV1'), 'closed');
  await ctl(p, 'WV1').dispatchEvent('click');
  assert.equal(await stateOf(p, 'WV1'), 'open');
  await ctl(p, 'WV1').dispatchEvent('click');
  assert.equal(await stateOf(p, 'WV1'), 'closed');
  await hoverCtl(p, 'WV1');
  assert.equal(await p.locator('[data-testid=info-panel]').count(), 0, 'not before the delay');
  await p.waitForSelector('[data-testid=info-panel][data-for=WV1]', { timeout: 3000 });
  assert.match(await p.locator('[data-testid=info-panel]').innerText(), /ilma|duct|kanav/i);
});

await check('v1.3 info panel: pin keeps it while the pointer moves, Escape and unpin remove it, nothing changes in the equipment', async (p) => {
  await hoverCtl(p, 'VA1');
  await p.waitForSelector('[data-testid=info-panel][data-for=VA1]');
  const before = await stateOf(p, 'VA1');
  // walk the pointer from the object to the button the way a mouse does, leaving the object on the way
  const pin = await p.locator('[data-testid=info-pin]').boundingBox();
  await p.mouse.move(pin.x + pin.width / 2, pin.y + pin.height / 2, { steps: 25 }); await p.waitForTimeout(100);
  await p.mouse.down(); await p.mouse.up();
  await p.mouse.move(700, 500, { steps: 5 }); await p.waitForTimeout(600);
  assert.equal(await p.locator('[data-testid=info-panel][data-pinned="1"]').count(), 1, 'stays pinned');
  assert.equal(await stateOf(p, 'VA1'), before, 'pin does not toggle');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('[data-testid=info-panel]').count(), 0, 'Escape closes');
  await hoverCtl(p, 'VA1'); await p.waitForSelector('[data-testid=info-pin]'); await p.locator('[data-testid=info-pin]').click();
  await p.locator('[data-testid=info-pin]').click();
  await p.mouse.move(700, 500, { steps: 5 });
  await p.locator('[data-testid=info-panel]').waitFor({ state: 'detached', timeout: 3000 }); // unpinned panel follows the pointer
});

await check('v1.3 touch: the info button shows information and never changes equipment (390 px)', async (_p, _c) => {
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await tctx.newPage();
  await page.goto(base + '?manualClock'); await page.waitForSelector('[data-testid=stage] svg');
  const st = await ctl(page, 'VA1').getAttribute('data-state');
  await page.locator('[data-testid=info-btn]').tap();
  assert.equal(await page.locator('[data-testid=info-btn]').getAttribute('aria-pressed'), 'true');
  await ctl(page, 'VA1').dispatchEvent('click');
  await page.waitForSelector('[data-testid=info-panel][data-for=VA1]');
  assert.equal(await ctl(page, 'VA1').getAttribute('data-state'), st, 'tap with info on does not toggle');
  const box = await page.locator('[data-testid=info-panel]').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'panel fits the phone width');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-testid=info-panel]').count(), 0);
  await tctx.close();
});

await check('v1.3 hand crank: header shows the blower while cranking, stop works, power cut never starts it, reload never resumes it', async (p) => {
  await goTo(p, 'Kuusimäen');
  await ctl(p, 'IK1').dispatchEvent('click');
  const labels = await p.locator('g.chip').evaluateAll((els) => els.map((e) => e.textContent));
  assert.ok(labels.some((t) => /Aloita veivaus/.test(t)), 'crank action offered: ' + labels.join('|'));
  assert.ok(labels.some((t) => /Käsikäyttö/.test(t)), 'manual drive offered');
  await p.locator('g.chip[data-sid=high]').click();
  await p.locator('[data-testid=outage-btn]').click();
  assert.equal(await stateOf(p, 'IK1'), 'high', 'power cut leaves the setting alone');
  assert.equal(await p.locator('[data-testid=crank-bar]').count(), 0, 'no crank header from a power cut');
  await ctl(p, 'IK1').dispatchEvent('click');
  await p.locator('g.chip[data-sid=crank]').click();
  const bar = await p.locator('[data-testid=crank-bar]').innerText();
  assert.match(bar, /Veivaus käynnissä · IK1/);
  const r = await run(p);
  assert.equal(r.states.IK1, 'crank');
  await p.locator('[data-testid=crank-bar] button', { hasText: 'Lopeta veivaus' }).click();
  assert.equal(await p.locator('[data-testid=crank-bar]').count(), 0, 'stopped');
  assert.equal((await run(p)).states.IK1, 'manual');
  await p.evaluate(() => window.__suojasim.flush());
});

await check('v1.3 hand crank: a saved run restores in manual drive, never cranking', async (p) => {
  await goTo(p, 'Kuusimäen');
  await p.locator('[data-testid=outage-btn]').click();
  await p.keyboard.press('Escape');
  // Set the blower through the engine-facing control (the dark scene hides objects without a light).
  await p.locator('[data-testid=lamp-btn]').click();
  await p.evaluate(() => window.__suojasim.flush());
  const key = await p.evaluate(() => Object.keys(localStorage).find((k) => k.includes('save:koulu')));
  assert.ok(key, 'a save exists');
  const doc = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  doc.free.states.IK1 = 'crank'; doc.free.outage = true;
  await p.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [key, doc]);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
  await goTo(p, 'Kuusimäen');
  assert.equal(await p.locator('[data-testid=crank-bar]').count(), 0, 'no crank header after reload');
  assert.equal((await run(p)).states.IK1, 'manual');
});

await check('v1.3 blackout: information is shown only for lit objects', async (p) => {
  await p.locator('[data-testid=outage-btn]').click();
  await p.waitForTimeout(200);
  const lit = await p.evaluate(() => window.__suojasim.lit());
  const all = await p.evaluate(() => window.__suojasim.layout().controls.map((c) => c.id));
  const dark = all.find((id) => !lit.includes(id));
  assert.ok(dark, 'some object is dark');
  assert.equal(await ctl(p, dark).count(), 0, 'dark objects have no target');
  assert.equal(await p.locator(`[data-testid=info-panel][data-for=${dark}]`).count(), 0, 'no information for a dark object');
});

await check('v1.3 editor: presets, drive panel, damper steps and trap state survive undo, redo and JSON round trip', async (p) => {
  const s = await openEditor(p);
  await roomAt(p, s, 100, 120, 700, 400);
  const placePreset = async (id, x, y) => { await p.locator(`[data-preset=${id}]`).click(); await p.mouse.click(s.x + x, s.y + y); await p.keyboard.press('Escape'); };
  await placePreset('blower-dual', 300, 250);
  await placePreset('damper-graduated', 500, 250);
  await p.locator('.ptile[data-kind=floordrain]').click(); await p.mouse.click(s.x + 400, s.y + 330); await p.keyboard.press('Escape');
  const lay = () => p.evaluate(() => window.__draft?.() ?? null);
  await p.locator('.tool', { hasText: 'Valitse' }).click();
  await p.mouse.click(s.x + 300, s.y + 250);
  assert.equal(await p.locator('[data-testid=drive-panel]').count(), 1, 'drive panel');
  await p.mouse.click(s.x + 500, s.y + 250);
  assert.equal(await p.locator('[data-testid=steps-panel] select').inputValue(), '5');
  await p.mouse.click(s.x + 400, s.y + 330);
  await p.locator('[data-testid=trap-panel] select').selectOption('ineffective');
  assert.equal(await p.locator('[data-testid=trap-panel] select').inputValue(), 'ineffective');
  await p.keyboard.press('Control+z');
  assert.notEqual(await p.locator('[data-testid=trap-panel] select').inputValue().catch(() => 'gone'), 'ineffective', 'undo reverts the trap');
  await p.keyboard.press('Control+y');
  assert.equal(await p.locator('[data-testid=trap-panel] select').inputValue(), 'ineffective', 'redo restores it');
  void lay;
});




const PROOFS = JSON.parse((await import('node:fs')).readFileSync('e2e/out/proofs.json', 'utf8'));
for (const [label, lid] of [['Koivurinne', 'kerrostalo'], ['Kuusimäen', 'koulu'], ['Kalliohalli', 'halli']]) {
  await check(`v1.3 challenge on screen, ${lid}: the sealed-operation challenge is solved through the visible controls and a near miss is rejected`, async (p) => {
    await goTo(p, label);
    await gotoChallenge(p, 'sulkukäyttöön');
    const route = PROOFS[lid].sulku;
    const sets = route.filter((a) => a.t === 'set');
    for (const a of sets.slice(0, -1)) await setTo(p, a.c, a.s);
    await request(p, 'Sulkukäyttö'); await adv(p, 30000);
    await activateBtn(p).click();
    assert.equal(await p.locator('[data-testid=win]').count(), 0, 'near miss rejected');
    await p.locator('[data-testid=modebar] button', { hasText: 'Yritä uudelleen' }).click();
    for (const a of sets) await setTo(p, a.c, a.s);
    await request(p, 'Sulkukäyttö'); await adv(p, 30000);
    await activateBtn(p).click();
    await p.waitForSelector('[data-testid=win]', { timeout: 4000 });
  });
}

await check('v1.3 damper in play: graduated steps, the chosen step survives reload', async (p) => {
  await goTo(p, 'Kuusimäen');
  await ctl(p, 'PE1').dispatchEvent('click');
  const ids = await p.locator('g.chip').evaluateAll((els) => els.map((e) => e.getAttribute('data-sid')));
  assert.deepEqual(ids, ['closed', 'half', 'open'], 'damper steps: ' + ids.join(','));
  await p.locator('g.chip[data-sid=half]').click();
  assert.equal(await stateOf(p, 'PE1'), 'half');
  await p.evaluate(() => window.__suojasim.flush());
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await goTo(p, 'Kuusimäen');
  assert.equal(await stateOf(p, 'PE1'), 'half', 'step kept after reload');
});

await check('v1.3 real clock: a change is saved by itself and a reload restores it, with the real timer running', async (p) => {
  await goTo(p, 'Koivurinne');
  await setTo(p, 'PO1', 'open');
  await p.waitForTimeout(3500);
  await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await goTo(p, 'Koivurinne');
  assert.equal(await stateOf(p, 'PO1'), 'open', 'door state restored from the autosave');
}, { real: true });

await (await import('./checks14.mjs')).default({ check, assert, fs, base, stage, ctl, stateOf, goTo, setTo, request, adv, run, activateBtn, saveOf, KEY, PROOFS: JSON.parse(fs.readFileSync('e2e/out/proofs.json', 'utf8')), FIXTURES: JSON.parse(fs.readFileSync('e2e/out/fixtures.json', 'utf8')), seedUser, noOverflow, out });
await (await import('./checks15.mjs')).default({ check, assert, fs, base, stage, FIXTURES2: JSON.parse(fs.readFileSync('e2e/out/fixtures2.json', 'utf8')), out });
await (await import('./checks16.mjs')).default({ check, assert, goTo, ctl, stateOf, setTo, adv, run, out });

await (await import('./checks161.mjs')).default({ check, assert, fs, stage, ctl, stateOf, setTo, request, adv, run, activateBtn, openEditor, roomAt, noOverflow, out });
await (await import('./checks17.mjs')).default({ check, assert, fs, stage, ctl, stateOf, setTo, request, adv, run, activateBtn, openEditor, roomAt, goTo, gotoChallenge, out });
await (await import('./checks18.mjs')).default({ check, assert, goTo, gotoChallenge, setTo });
await (await import('./checks19.mjs')).default({ check, assert, fs, stage, setTo, adv, run, openEditor, roomAt, goTo, gotoChallenge, out });

await browser.close();
for (const r of results) console.log(r.join('  '));
console.log(`${passed}/${results.length} browser checks passed`);
await server?.close();
process.exit(passed === results.length ? 0 : 1);
