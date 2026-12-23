// v1.7 browser checks: map layers, room and equipment readings, pressure behaviour, mode feedback and the editor.
export default async function checks17(h) {
  const { check, assert, fs, stage, ctl, setTo, request, adv, activateBtn, openEditor, roomAt, goTo, gotoChallenge, out } = h;
  fs.mkdirSync(`${out}/v17`, { recursive: true });
  const shot = (p, n) => p.screenshot({ path: `${out}/v17/${n}.png` });
  const dismiss = (p) => p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
  const layer = async (p, id) => { await p.locator(`[data-testid=layer-${id}]`).click(); await p.waitForTimeout(150); };
  const set = async (p, id, st) => { await setTo(p, id, st); await p.keyboard.press('Escape'); };
  const pa = async (p, zone) => parseInt((await p.locator(`[data-testid=zone-pa-${zone}]`).innerText().catch(async () => p.locator(`[data-testid=zone-pa-${zone}]`).textContent())).replace('−', '-'), 10);
  const room = async (p, id) => { await p.locator(`rect[data-room=${id}]`).dispatchEvent('click'); await p.waitForSelector(`[data-testid=room-card][data-room=${id}]`); };
  const text = (p, id) => p.locator(`[data-testid=${id}]`).innerText();
  const num = (s) => Number(s.replace(',', '.').replace('−', '-').match(/-?\d+(\.\d+)?/)[0]);
  const FILTER = { VA1: 'open', PE1: 'closed', SU1: 'inline', PE2: 'half', VV1: 'closed', VJ1: 'closed', IK1: 'high' };

  for (const [name, label] of [['kerrostalo', 'Koivurinne'], ['koulu', 'Kuusimäen'], ['halli', 'Kalliohalli']]) {
    for (const [w, ht, tag] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
      await check(`v1.7 ${name} ${tag}: every map layer, a room card and no overflow`, async (p) => {
        await p.setViewportSize({ width: w, height: ht });
        await dismiss(p);
        await goTo(p, label);
        for (const [id, st] of Object.entries(FILTER)) await set(p, id, st);
        if (name === 'halli') { await set(p, 'SU2', 'inline'); await set(p, 'IK2', 'low'); }
        await adv(p, 30000);
        await shot(p, `${name}-${tag}-plan`);
        await layer(p, 'flow');
        assert.ok((await p.locator('[data-airflow]').count()) >= 4, 'arrows for the running ventilation');
        await shot(p, `${name}-${tag}-flow`);
        await layer(p, 'pressure');
        assert.ok((await p.locator('[data-pressure-tint]').count()) >= 2);
        assert.ok((await p.locator('[data-testid^=zone-pa-]').count()) >= 2);
        await shot(p, `${name}-${tag}-pressure`);
        await layer(p, 'marker');
        await p.locator('[data-testid=marker-pulse]').click(); await adv(p, 5000);
        await shot(p, `${name}-${tag}-marker`);
        await p.locator('[data-testid=marker-reset]').click();
        await layer(p, 'plan');
        assert.equal(await p.locator('[data-testid=air-layer]').count(), 0);
        const first = await p.locator('rect[data-room]').first().getAttribute('data-room');
        await room(p, first);
        for (const id of ['room-area', 'room-h', 'room-volume', 'room-pa', 'room-in', 'room-out']) assert.ok((await text(p, id)).length > 1, id);
        await shot(p, `${name}-${tag}-room`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
        const panel = await p.locator('[data-testid=air-panel]').boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= w + 1, 'layer selector inside the viewport');
      });
    }
  }

  await check('v1.7 readings agree: room card, equipment block, arrows and the Pa dial', async (p) => {
    await dismiss(p);
    for (const [id, st] of Object.entries(FILTER)) await set(p, id, st);
    await adv(p, 30000);
    await room(p, 'varasto');
    assert.equal(num(await text(p, 'room-area')), 96);
    assert.equal(num(await text(p, 'room-h')), 2.5);
    assert.equal(num(await text(p, 'room-volume')), 240);
    const roomPa = num(await text(p, 'room-pa'));
    const dial = Number(await p.locator('[data-testid=dial-pressure]').getAttribute('data-value'));
    assert.ok(roomPa > 40 && Math.abs(dial - roomPa) <= 1, `dial ${dial} Pa agrees with room ${roomPa} Pa`);
    assert.ok(num(await text(p, 'room-in')) > 20);
    await ctl(p, 'IK1').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
    await p.waitForSelector('[data-testid=air-reading]');
    assert.equal(await p.locator('[data-testid=room-card]').count(), 0, 'one contextual panel at a time');
    assert.match(await text(p, 'ar-setting'), /nopea/);
    assert.match(await text(p, 'ar-actual'), /käy, 100 %/);
    assert.match(await text(p, 'ar-flow'), /l\/s kanava → kanava/);
    await set(p, 'IK1', 'off');
    assert.match(await text(p, 'ar-reason'), /pois päältä/);
    await layer(p, 'flow');
    const deg = async (id) => Number(await p.locator(`[data-airflow=${id}]`).getAttribute('data-deg'));
    await set(p, 'IK1', 'high'); await adv(p, 30000);
    // The fan sits left of the intake valve: supply air moves westwards through both.
    assert.equal(Math.abs(await deg('IK1')), 180);
    assert.equal(Math.abs(await deg('VA1')), 180);
    assert.equal(await p.locator('[data-airflow=TP1]').getAttribute('data-to'), 'varasto');
  });

  await check('v1.7 school: an internal door equalises pressure, and pressure is kept after ventilation stops and valves close', async (p) => {
    await dismiss(p);
    await goTo(p, 'Kuusimäen');
    for (const [id, st] of Object.entries(FILTER)) await set(p, id, st);
    await adv(p, 30000);
    await layer(p, 'pressure');
    const hall = await pa(p, 'pukuB'), store = await pa(p, 'valine');
    assert.ok(hall > 30, `supplied room is over-pressured: ${hall}`);
    // Manual valve isolation, then stop: the pressure stays and only leaks away slowly.
    await set(p, 'VA1', 'closed'); await set(p, 'PE2', 'closed'); await set(p, 'IK1', 'off'); await adv(p, 3000);
    const kept = await pa(p, 'kaytava');
    assert.ok(kept > 10, `pressure retained: ${kept}`);
    await adv(p, 5000);
    assert.ok((await pa(p, 'kaytava')) > kept * 0.5, 'no sudden loss');
    await shot(p, 'school-retained');
    // Opening the blast and gas-tight doors lets it out.
    await set(p, 'PO1', 'open'); await set(p, 'KO1', 'open'); await adv(p, 20000);
    assert.ok(Math.abs(await pa(p, 'kaytava')) <= 1, 'equalised with outside: ' + await p.locator('[data-testid^=zone-pa-]').allTextContents());
    assert.ok(store >= 0);
  });

  await check('v1.7 school: closed room doors hold separate pressures until opened', async (p) => {
    await dismiss(p);
    await goTo(p, 'Kuusimäen');
    for (const [id, st] of Object.entries(FILTER)) await set(p, id, st);
    for (const id of ['O1', 'O2', 'O3', 'O4', 'O5', 'O6']) await set(p, id, 'closed');
    await adv(p, 3000);
    await layer(p, 'pressure');
    const a = await pa(p, 'pukuB'), b = await pa(p, 'valine');
    await set(p, 'O2', 'open'); await set(p, 'O4', 'open'); await adv(p, 20000);
    const a2 = await pa(p, 'pukuB'), b2 = await pa(p, 'valine');
    assert.ok(Math.abs(a2 - b2) <= 2, `equal after opening: ${a2} ${b2} (closed: ${a} ${b})`);
    assert.ok(Math.abs(a - b) > Math.abs(a2 - b2), `different while closed: ${a} ${b}`);
  });

  await check('v1.7 mode feedback: positions right but pressure short shows current and required Pa, then activates', async (p) => {
    await dismiss(p);
    await gotoChallenge(p, 'suodatuskäyttöön');
    await request(p, 'Suodatuskäyttö');
    assert.match(await text(p, 'ms-config'), /poikkeaa/);
    for (const [id, st] of Object.entries(FILTER)) await set(p, id, st);
    assert.equal(await p.locator('[data-testid=ms-config]').getAttribute('data-ok'), '1');
    assert.match(await text(p, 'ms-open'), /Paine-ero \d+ \/ 50 Pa/);
    await activateBtn(p).click();
    const fail = await text(p, 'fail');
    assert.match(fail, /Paine-ero \d+ \/ 50 Pa/);
    assert.ok(!/[A-Z]{2}\d/.test(fail), 'no object ids: ' + fail);
    await shot(p, 'pressure-short');
    await adv(p, 30000);
    assert.match(await text(p, 'ms-open'), /täyttyvät/);
    await activateBtn(p).click();
    await p.waitForSelector('[data-testid=win]');
  });

  await check('v1.7 line card: mandatory, permitted and temporary positions read differently', async (p) => {
    await dismiss(p);
    await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]');
    assert.ok((await p.locator('[data-testid=matrix] td.must').count()) > 5);
    assert.match(await p.locator('[data-testid=matrix] td.permit').first().innerText(), /sallittu/);
    assert.match(await p.locator('[data-testid=matrix] td[data-temp]').first().innerText(), /tarvittaessa/);
    assert.match(await text(p, 'pos-legend'), /pakollinen/);
    await shot(p, 'linecard');
  });

  await check('v1.7 editor: height, leakage, permitted and temporary positions and a Pa condition survive a JSON round trip', async (p) => {
    await dismiss(p);
    await p.locator('[data-testid=stage] svg').waitFor();
    await p.locator('text=Suojat').click(); await p.locator('.menu .mini[title="Kopioi muokattavaksi"], .menu [aria-label="Kopioi muokattavaksi"]').first().click().catch(() => {});
    await openEditor(p);
    await p.locator('.ptabs button', { hasText: 'Ominaisuudet' }).click().catch(() => {});
    const leak = p.locator('[data-testid=leakage-settings]');
    await leak.locator('summary').click();
    await p.locator('[data-testid=leakage]').fill('0,5'); await p.locator('[data-testid=leakage]').press('Enter');
    await p.locator('.ptabs button', { hasText: 'Tilat' }).click();
    const adv1 = p.locator('[data-testid=mode-advanced]');
    await adv1.locator('summary').click();
    await p.locator('[data-testid=adv-mode]').selectOption('sulku');
    await p.locator('[data-testid=adv-add]').selectOption('VV1');
    const rule = p.locator('[data-rule=VV1]');
    await rule.locator('[data-testid=adv-temporary] input[data-sid=open]').check();
    await rule.locator('[data-testid=adv-permits] input[data-sid=open]').check();
    assert.equal(await rule.locator('[data-testid=adv-temporary] input[data-sid=open]').isDisabled(), true);
    await rule.locator('[data-testid=adv-permits] input[data-sid=open]').uncheck();
    await rule.locator('[data-testid=adv-temporary] input[data-sid=open]').check();
    await p.locator('[data-testid=adv-add-alt]').click();
    assert.equal(await p.locator('[data-testid=adv-condition] fieldset').count(), 1);
    await shot(p, 'editor-modes');
    await p.locator('.ptabs button', { hasText: 'Haasteet' }).click();
    await p.locator('select[aria-label="Valitse haaste"]').selectOption('sulku');
    await p.locator('[data-testid=atmo-condition] summary').click();
    await p.locator('[data-testid=cond-pressure]').fill('25'); await p.locator('[data-testid=cond-pressure]').press('Enter');
    await shot(p, 'editor-condition');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.tool', { hasText: /^Vie$/ }).click()]);
    const doc = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    const l = doc.layout;
    assert.equal(l.schema, 10);
    assert.equal(l.leakage, 0.5);
    const sulku = l.modes.find((m) => m.id === 'sulku');
    assert.deepEqual(sulku.temporary.VV1, ['open']);
    assert.equal(sulku.requires.VV1, 'closed');
    assert.ok(sulku.condition);
    assert.deepEqual(l.challenges.find((c) => c.id === 'sulku').extra, { t: 'env', k: 'p', op: '>=', v: 0.25 });
  });

  await check('v1.7 editor geometry: a drawn room takes a ceiling height', async (p) => {
    await dismiss(p);
    const s = await openEditor(p);
    await roomAt(p, s, 100, 150, 400, 400);
    await p.locator('.tool', { hasText: 'Valitse' }).click();
    await p.mouse.click(s.x + 250, s.y + 270);
    const h = p.locator('[data-testid=room-height]');
    await h.fill('3,5'); await h.press('Enter');
    assert.equal(await h.inputValue(), '3,5');
  });

  await check('v1.7 layouts without per-room readings fall back gracefully', async (p) => {
    await dismiss(p);
    const doc = { format: 'suojasim-layout', version: 1, layout: { schema: 4, id: 'vanha', name: { fi: 'Vanha pohja', en: 'Old layout' }, fictional: true, world: { w: 600, h: 400 }, rooms: [{ id: 'r1', name: { fi: 'Huone', en: 'Room' }, x: 60, y: 60, w: 400, h: 240, floor: 'concrete' }], walls: [], openings: [], decor: [], groups: [], controls: [{ id: 'F1', kind: 'fanunit', name: { fi: 'Puhallin', en: 'Fan' }, x: 200, y: 160, rot: 0, states: [{ id: 'off', label: { fi: 'Pois', en: 'Off' } }, { id: 'high', label: { fi: 'Täysi', en: 'High' } }], initial: 'high' }], modes: [], challenges: [], sim: { fans: ['F1'] } } };
    await p.evaluate((d) => { const k = 'shelter-sim:v1:'; localStorage.setItem(k + 'user:vanha', JSON.stringify(d)); localStorage.setItem(k + 'user-index', JSON.stringify([{ id: 'vanha', name: 'Vanha pohja', savedAt: Date.now() }])); }, doc);
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await dismiss(p);
    await goTo(p, 'Vanha pohja');
    await adv(p, 5000);
    await layer(p, 'pressure');
    assert.equal(await p.locator('[data-testid=pressure-layer]').getAttribute('data-lumped'), '1');
    assert.equal(await p.locator('[data-testid=no-room-readings]').count(), 1);
    await layer(p, 'flow');
    await room(p, 'r1');
    assert.equal(await p.locator('[data-testid=room-fallback]').count(), 1);
    await shot(p, 'legacy');
  });

  await check('v1.7 reduced motion stops the arrows, and drawing a frame stays cheap', async (p) => {
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await dismiss(p);
    await goTo(p, 'Kalliohalli');
    for (const [id, st] of Object.entries({ ...FILTER, SU2: 'inline', IK2: 'low' })) await set(p, id, st);
    await layer(p, 'flow');
    assert.equal(await p.locator('.airdash').first().evaluate((e) => getComputedStyle(e).animationName), 'none');
    const perf = {};
    for (const id of ['plan', 'flow', 'pressure', 'marker']) {
      await layer(p, id);
      if (id === 'marker') await p.locator('[data-testid=marker-pulse]').click();
      await set(p, 'IK1', 'off'); await set(p, 'IK1', 'high'); // keep the air moving
      perf[id] = await p.evaluate(async () => {
        const t0 = performance.now();
        for (let i = 0; i < 40; i++) { window.__suojasim.advance(50); await new Promise((r) => setTimeout(r, 0)); }
        return (performance.now() - t0) / 40;
      });
    }
    console.log('ms per 50 ms step, rock shelter:', JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, v]) => [k, +v.toFixed(1)]))));
    assert.ok(Object.values(perf).every((v) => v < 25), JSON.stringify(perf));
  });
}
