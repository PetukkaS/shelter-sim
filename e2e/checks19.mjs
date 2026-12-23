// v1.8 interface: occupancy, map layers, speed controls, history, the editor's connections and settings, and migration.
export default async function checks19(h) {
  const { check, assert, fs, stage, setTo, adv, run, openEditor, roomAt, goTo, gotoChallenge, out } = h;
  fs.mkdirSync(`${out}/v18`, { recursive: true });
  const KEY = 'shelter-sim:v1:';
  const dismiss = (p) => p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
  const id = (p, t) => p.locator(`[data-testid=${t}]`);
  const text = (p, t) => id(p, t).innerText();
  const num = (s) => Number(s.replace(/[\s\u00a0]/g, '').replace(',', '.').replace('−', '-').match(/-?\d+(\.\d+)?/)[0]);
  const type = async (p, t, v) => { await id(p, t).fill(String(v)); await id(p, t).press('Enter'); };
  const layer = async (p, l) => { await id(p, `layer-${l}`).click(); await p.waitForTimeout(120); };
  const hours = async (p, n) => { for (let i = 0; i < n * 6; i++) await p.evaluate(() => window.__suojasim.advance(600000)); await p.waitForTimeout(150); };
  const noBadNumbers = async (p) => assert.doesNotMatch(await p.locator('body').evaluate((b) => b.innerText + [...b.querySelectorAll('svg text')].map((t) => t.textContent).join(' ') + [...b.querySelectorAll('svg path')].map((t) => t.getAttribute('d')).join(' ')), /NaN|Infinity|undefined/);
  const occupied = async (p) => (await run(p)).occupants;

  await check('v1.8 occupancy: set and move people, capacity, room figures and the summary follow', async (p) => {
    await dismiss(p); await goTo(p, 'Kuusimäen');
    assert.match(await text(p, 'sum-people'), /40 \/ 80/);
    await id(p, 'dock-people').click();
    await type(p, 'occ-pukuA', 30);
    await id(p, 'occ-plus-pukuB').click(); await id(p, 'occ-plus-pukuB').click(); await id(p, 'occ-minus-pukuB').click();
    assert.deepEqual(await occupied(p), { pukuA: 30, pukuB: 7, kaytava: 12 });
    await type(p, 'move-n', 500);
    await id(p, 'move-from').selectOption('pukuA'); await id(p, 'move-to').selectOption('ilma'); await id(p, 'move-go').click();
    assert.deepEqual(await occupied(p), { ilma: 30, pukuB: 7, kaytava: 12 }, 'no more move than are there');
    await type(p, 'occ-ilma', 90);
    assert.match(await text(p, 'sum-free'), /29 yli mitoituksen/);
    await id(p, 'occ-clear').click(); assert.deepEqual(await occupied(p), {}); assert.match(await text(p, 'sum-free'), /80 paikkaa vapaana/);
    await id(p, 'occ-example').click(); assert.deepEqual(await occupied(p), { pukuA: 22, pukuB: 6, kaytava: 12 });
    await p.locator('[data-zone=pukuA] .rname').click();
    await p.waitForSelector('[data-testid=room-card][data-room=pukuA]');
    const d = num(await text(p, 'room-density')), a = num(await text(p, 'room-area-per')), v = num(await text(p, 'room-volume-per'));
    assert.ok(Math.abs(d - 22 / 24) < 0.02 && Math.abs(a - 24 / 22) < 0.06 && Math.abs(v - 60 / 22) < 0.06, `${d} ${a} ${v}`);
    assert.equal(num(await text(p, 'room-co2')), 425);
    await p.evaluate(() => window.__suojasim.flush());
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await goTo(p, 'Kuusimäen');
    assert.deepEqual(await occupied(p), { pukuA: 22, pukuB: 6, kaytava: 12 });
  });

  await check('v1.8 layers: volumes, density and CO2 show their values, and CO2 accumulates at different rates', async (p) => {
    await dismiss(p); await goTo(p, 'Kuusimäen');
    await layer(p, 'zones');
    const fills = await p.locator('rect[data-volume]').evaluateAll((e) => [...new Set(e.map((x) => x.getAttribute('data-volume') + '|' + x.getAttribute('fill')))]);
    assert.ok(fills.length >= 8 && (await p.locator('[data-testid=zone-list] li').count()) === fills.length);
    await layer(p, 'density');
    assert.match(await p.locator('[data-testid=zone-density-pukuA]').textContent(), /0,92\/m²/);
    await layer(p, 'co2');
    assert.match(await p.locator('[data-testid=zone-co2-pukuA]').textContent(), /425 ppm/);
    await adv(p, 600000);
    const ppm = async (z) => num(await p.locator(`[data-testid=zone-co2-${z}]`).textContent());
    const a = await ppm('pukuA'), b = await ppm('pukuB'), idle = await ppm('wc');
    assert.ok(a > b + 100 && b > idle, `pukuA ${a}, pukuB ${b}, wc ${idle}`);
    assert.ok(num(await text(p, 'sum-max')) >= a && num(await text(p, 'sum-mean')) < a);
    await p.screenshot({ path: `${out}/v18/co2-overlay.png` });
    for (const l of ['flow', 'pressure', 'marker', 'plan']) await layer(p, l);
    await noBadNumbers(p);
  });

  await check('v1.8 history: quantities, rooms, inspection, reset and a run of several simulated hours', async (p) => {
    await dismiss(p); await goTo(p, 'Kalliohalli');
    await id(p, 'dock-history').click();
    assert.equal(await id(p, 'chart').getAttribute('data-points'), '1', 'a single sample draws');
    await noBadNumbers(p);
    await hours(p, 4);
    for (const k of ['co2', 'pressure', 'flow', 'occupants']) {
      await id(p, `hist-${k}`).click();
      for (const room of ['', 'halli']) {
        await id(p, 'hist-room').selectOption(room);
        const n = Number(await id(p, 'chart').getAttribute('data-points'));
        assert.ok(n > 2 && n <= 1000, `${k} ${room}: ${n} points`);
        await noBadNumbers(p);
      }
    }
    await id(p, 'hist-co2').click(); await id(p, 'hist-room').selectOption('halli');
    const now = num(await text(p, 'hist-now'));
    assert.ok(now > 2000 && now < 100000, `ppm ${now}`);
    await id(p, 'chart').hover({ position: { x: 150, y: 60 } });
    assert.match(await text(p, 'chart-readout'), /ppm/);
    await id(p, 'chart').focus(); await p.keyboard.press('ArrowLeft');
    assert.equal(await id(p, 'chart-cursor').count(), 1);
    await p.screenshot({ path: `${out}/v18/history.png` });
    const r = await run(p);
    assert.ok(Object.values(r.co2).every(Number.isFinite) && r.history.samples.length <= 1000);
    await id(p, 'hist-reset').click();
    assert.equal(await id(p, 'chart').getAttribute('data-points'), '1');
    assert.equal((await run(p)).history.samples.length, 1);
  });

  await check('v1.8 speed controls: choose, pause, resume; challenges offer 1x only', async (p) => {
    await dismiss(p); await goTo(p, 'Koivurinne');
    await id(p, 'speed-30').click();
    assert.equal(await id(p, 'speed-30').getAttribute('aria-pressed'), 'true');
    await id(p, 'clock-btn').click(); assert.equal(await p.evaluate(() => window.__suojasim.clock().paused), true);
    await id(p, 'clock-btn').click(); assert.equal(await p.evaluate(() => window.__suojasim.clock().speed), 30);
    await adv(p, 65000); assert.equal(await text(p, 'sim-time'), '1:05');
    await gotoChallenge(p, 'sulkukäyttöön');
    for (const s of [5, 30, 60]) assert.equal(await id(p, `speed-${s}`).isDisabled(), true);
    await id(p, 'dock-people').click();
    assert.equal(await id(p, 'people-locked').count(), 1);
    assert.equal(await id(p, 'occ-varasto').isDisabled(), true); assert.equal(await id(p, 'move-form').count(), 0);
  });

  await check('v1.8 guide: no occupancy controls and nobody inside', async (p) => {
    await p.locator('nav >> text=Opastus').click();
    await p.waitForSelector('[data-testid=guide-stage]');
    assert.equal(await id(p, 'summary').count(), 0); assert.deepEqual(await occupied(p), {});
  });

  await check('v1.8 phone: controls, layers, people and history fit 390 px', async (p) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await dismiss(p); await goTo(p, 'Kuusimäen');
    for (const l of ['zones', 'density', 'co2']) await layer(p, l);
    for (const d of ['dock-people', 'dock-history']) {
      await id(p, d).click(); await p.waitForTimeout(150);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, d);
      assert.equal(await p.locator('.dock').evaluate((e) => e.scrollWidth - e.clientWidth), 0, `${d} dock`);
      const s = await stage(p).boundingBox(); assert.ok(s.height > 200, `map height ${s.height}`);
      await p.screenshot({ path: `${out}/v18/phone-${d}.png` });
    }
  });

  /* ---- editor ---- */
  const wall = async (p, s, x0, y0, x1, y1) => { await p.locator('.tool', { hasText: /Seinä$/ }).click(); await p.mouse.move(s.x + x0, s.y + y0); await p.mouse.down(); await p.mouse.move(s.x + x1, s.y + y1, { steps: 6 }); await p.mouse.up(); await p.locator('.tool', { hasText: 'Valitse' }).click(); };
  const valve = async (p, s, x, y) => { await p.locator('.ptile[data-kind=relief]').first().click(); await p.mouse.move(s.x + x, s.y + y, { steps: 3 }); await p.mouse.click(s.x + x, s.y + y); await p.locator('.tool', { hasText: 'Valitse' }).click(); };
  const connects = (p) => id(p, 'conn-card').getAttribute('data-connects');
  const path = (p) => text(p, 'conn-path');
  const checkText = async (p) => { await p.locator('.ptabs button', { hasText: 'Tarkistus' }).click(); const t = await p.locator('.pbody').innerText(); await p.locator('.ptabs button', { hasText: 'Kohde' }).click(); return t; };
  const exportDoc = async (p) => { const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.tool', { hasText: /^Vie$/ }).click()]); return JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); };

  await check('v1.8 editor: a valve on a wall that divides a room connects the two new spaces; rotating reverses it; reload keeps it', async (p) => {
    await dismiss(p); const s = await openEditor(p);
    await roomAt(p, s, 120, 140, 620, 440);
    await wall(p, s, 370, 140, 370, 440);
    await valve(p, s, 372, 290);
    assert.equal(await connects(p), 'internal');
    const before = await path(p); assert.match(before, /→/); assert.doesNotMatch(before, /Ulkoilma/);
    assert.equal(await id(p, 'connection-shade').locator('[data-side]').count(), 2);
    await p.screenshot({ path: `${out}/v18/editor-valve.png` });
    await p.keyboard.press('r');
    const after = await path(p);
    assert.deepEqual(after.split(' → '), before.split(' → ').reverse(), `${before} / ${after}`);
    assert.equal(await connects(p), 'internal');
    assert.doesNotMatch(await checkText(p), /sama tila/);
    await id(p, 'volumes-toggle').click();
    assert.equal(await p.locator('rect[data-volume]').evaluateAll((e) => new Set(e.map((x) => x.getAttribute('data-volume'))).size), 2);
    await p.screenshot({ path: `${out}/v18/editor-volumes.png` });
    await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await dismiss(p);
    await openEditor(p);
    await p.locator('[data-hit=control][data-id=YP1]').click();
    assert.equal(await connects(p), 'internal'); assert.equal(await path(p), after);
  });

  await check('v1.8 editor: an incomplete partition keeps the same-space warning and says how to fix it; finishing the wall fixes it', async (p) => {
    await dismiss(p); const s = await openEditor(p);
    await roomAt(p, s, 120, 140, 620, 440);
    await wall(p, s, 370, 140, 370, 300);
    await valve(p, s, 372, 220);
    assert.equal(await connects(p), 'same-space');
    assert.match(await text(p, 'conn-card'), /Sama ilmatila/); assert.match(await text(p, 'conn-card'), /seinästä seinään/);
    assert.match(await text(p, 'wall-connection'), /Siirrä/);
    assert.match(await checkText(p), /sama tila/);
    await wall(p, s, 370, 300, 370, 440);
    await p.mouse.click(s.x + 372, s.y + 220); // the device, not the wall it sits on
    assert.equal(await connects(p), 'internal');
  });

  await check('v1.8 editor: adjacent rooms, horizontal wall, exterior wall, an opening, merged rooms and a removed wall', async (p) => {
    await dismiss(p); const s = await openEditor(p);
    await roomAt(p, s, 120, 140, 520, 300);
    await roomAt(p, s, 120, 300, 520, 460);
    await p.locator('.tool', { hasText: 'Aukko' }).click(); await p.mouse.move(s.x + 180, s.y + 300, { steps: 3 }); await p.mouse.click(s.x + 180, s.y + 300);
    await valve(p, s, 420, 302);
    assert.equal(await connects(p), 'internal', 'the opening lets air through, the rooms stay two volumes');
    assert.equal(await p.locator('[data-hit=control]').count(), 1);
    await valve(p, s, 318, 142);
    assert.equal(await connects(p), 'exterior'); assert.match(await path(p), /Ulkoilma/);
    // merged rooms: select the shared boundary and merge
    await p.mouse.click(s.x + 280, s.y + 300);
    await p.locator('.pbody button', { hasText: 'Yhdistä huoneet' }).click();
    // The wall is gone, so the editor asks before the valve loses it.
    await id(p, 'orphan-detach').click();
    await p.locator('[data-hit=control][data-id=YP1]').click();
    assert.equal(await connects(p), 'no-wall');
    assert.match(await text(p, 'conn-card'), /Seinä puuttuu/);
    await p.locator('.tool', { hasText: 'Kumoa' }).click();
    assert.equal(await connects(p), 'internal');
  });

  await check('v1.8 editor: initial occupants, capacity and CO2 values are saved and exported', async (p) => {
    await dismiss(p); const s = await openEditor(p);
    await roomAt(p, s, 120, 140, 520, 440);
    await p.locator('.tool', { hasText: 'Valitse' }).click(); await p.mouse.click(s.x + 300, s.y + 260);
    await type(p, 'room-occupants', 12);
    await p.mouse.click(s.x + 700, s.y + 500);
    await type(p, 'capacity', 30);
    await id(p, 'co2-settings').locator('summary').click();
    await type(p, 'co2-outdoor', 440); await type(p, 'co2-initial', 800); await type(p, 'co2-per-person', '0,0061');
    assert.equal(await id(p, 'co2-per-person').inputValue(), '0,0061');
    const doc = await exportDoc(p);
    assert.deepEqual([doc.layout.capacity, doc.layout.rooms[0].occupants, doc.layout.co2], [30, 12, { outdoor: 440, initial: 800, perPerson: 0.0061 }]);
    await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await dismiss(p);
    await openEditor(p);
    assert.equal(await id(p, 'capacity').inputValue(), '30');
    assert.match(await text(p, 'initial-total'), /Alussa 12/);
  });

  await check('v1.8 migration: a stored draft with a dividing wall is divided visibly, and Undo and the backup keep the original', async (p) => {
    const layout = { schema: 9, id: 'vanha-luonnos', name: { fi: 'Vanha luonnos', en: 'Old draft' }, fictional: true, world: { w: 1200, h: 800 }, rooms: [{ id: 'r1', name: { fi: 'Sali', en: 'Hall' }, x: 100, y: 100, w: 400, h: 300, floor: 'concrete' }], walls: [{ id: 'w1', x1: 300, y1: 100, x2: 300, y2: 400 }], openings: [], decor: [], groups: [], controls: [], modes: [], challenges: [] };
    await p.evaluate(([k, l]) => localStorage.setItem(k + 'draft', JSON.stringify({ format: 'suojasim-layout', version: 9, layout: l })), [KEY, layout]);
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await dismiss(p);
    await openEditor(p);
    assert.match(await text(p, 'status'), /Kumoa/);
    const stored = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k + 'draft')).layout, KEY);
    assert.equal((await stored()).rooms.length, 1, 'nothing is written before an edit');
    assert.equal((await p.evaluate((k) => JSON.parse(localStorage.getItem(k + 'draft-before-divide')).layout.walls.length, KEY)), 1);
    assert.equal((await exportDoc(p)).layout.rooms.length, 2);
    await p.locator('.tool', { hasText: 'Kumoa' }).click();
    const back = await exportDoc(p);
    assert.equal(back.layout.rooms.length, 1); assert.equal(back.layout.walls.length, 1);
  });
}
