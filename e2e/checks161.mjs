// v1.6.1 browser checks: the guided round trip, Aukko placement and the Vastavirtaustesti. Called from run.mjs.
export default async function checks161(h) {
  const { check, assert, fs, stage, ctl, stateOf, setTo, request, adv, run, activateBtn, openEditor, roomAt, noOverflow, out } = h;
  fs.mkdirSync(`${out}/v161`, { recursive: true });
  const shot = (p, n) => p.screenshot({ path: `${out}/v161/${n}.png` });
  const dismiss = (p) => p.locator('[data-testid=guide-dismiss]').click();
  const guide = (p) => p.locator('[data-testid=guide]');
  const stepOf = (p) => guide(p).getAttribute('data-step');
  const rings = async (p) => (await p.locator('[data-testid=guide-ring]').evaluateAll((els) => els.map((e) => e.getAttribute('data-cid')))).sort();
  const left = (p) => p.locator('[data-testid=guide-outstanding] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-cid')));
  const SEALED = { VA1: 'closed', IK1: 'off', PE1: 'closed', PE2: 'closed', VV1: 'closed', VJ1: 'closed' };
  const READY = { VA1: 'open', IK1: 'low', PE1: 'open', PE2: 'open', VV1: 'open', VJ1: 'open' };
  const settled = async (p) => { await p.waitForTimeout(350); };
  const set = async (p, id, st) => {
    await setTo(p, id, st);
    await p.keyboard.press('Escape'); await p.waitForTimeout(60);
  };

  async function roundTrip(p, tag) {
    await p.locator('header nav >> text=Opastus').click(); await guide(p).waitFor(); await settled(p);
    assert.equal(await stepOf(p), 'cabinet');
    assert.equal(await p.locator('[data-testid=guide-text]').innerText(), 'Avaa linjakaappi LK1.');
    assert.deepEqual(await rings(p), ['LK1']);
    assert.equal(await p.locator('[data-testid=outage-btn], [data-testid=situations-btn]').count(), 0, 'no blackout or test events in the guide');
    await shot(p, `${tag}-1-cabinet`);
    await ctl(p, 'LK1').click(); await p.waitForSelector('[data-testid=linecard]');
    assert.equal(await stepOf(p), 'column');
    await p.locator('.doc-ref button[data-mode=sulku]').click();
    assert.equal(await stepOf(p), 'set');
    await p.locator('[data-testid=doc-close]').click(); await p.waitForTimeout(500);
    assert.deepEqual(await left(p), Object.keys(SEALED), 'satisfied requirements are not listed');
    assert.deepEqual(await rings(p), Object.keys(SEALED).sort(), 'each outstanding device is ringed');
    await shot(p, `${tag}-2-set`);
    await p.locator('[data-testid=guide-next-device]').click(); await settled(p);
    // any order: from the last requirement to the first
    for (const [id, st] of Object.entries(SEALED).reverse()) await set(p, id, st);
    assert.equal(await stepOf(p), 'activate');
    await request(p, 'Sulkukäyttö'); await activateBtn(p).click();
    assert.equal(await stepOf(p), 'return-set');
    assert.deepEqual(await rings(p), [], 'less help on the way back');
    assert.equal(await p.locator('[data-testid=guide-outstanding]').count(), 0);
    await p.locator('[data-testid=guide-next-device]').click(); await settled(p);
    assert.equal((await rings(p)).length, 1, 'one device revealed on request');
    await shot(p, `${tag}-3-return`);
    for (const [id, st] of Object.entries(READY)) await set(p, id, st);
    assert.equal(await stepOf(p), 'return-activate');
    await request(p, 'Valmiustila'); await activateBtn(p).click();
    assert.equal(await stepOf(p), 'done');
    await shot(p, `${tag}-4-done`);
    assert.deepEqual(await noOverflow(p, '[data-testid=guide] button'), []);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
  }

  await check('v1.6.1 Opastus: the round trip through real actions; restart and exit leave free play untouched', async (p) => {
    await dismiss(p);
    await set(p, 'PO1', 'open');
    await roundTrip(p, 'desktop');
    await p.locator('[data-testid=guide-restart]').click(); await settled(p);
    assert.equal(await stepOf(p), 'cabinet');
    assert.equal(await stateOf(p, 'VA1'), 'open');
    await p.locator('[data-testid=guide-exit]').click(); await settled(p);
    assert.equal(await guide(p).count(), 0);
    assert.equal(await stateOf(p, 'PO1'), 'open', 'free-play progress kept');
  });

  await check('v1.6.1 Opastus on a phone (390 px): the whole exercise fits and plays', async (p) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await dismiss(p);
    await roundTrip(p, 'phone');
    const g = await guide(p).boundingBox();
    assert.ok(g.height < 330 && g.y + g.height <= 845, 'compact panel: ' + g.height);
  });

  const ghost = (p) => p.locator('[data-testid=opening-ghost]');
  const ga = async (p, k) => ghost(p).getAttribute(`data-${k}`);
  const openingHits = (p) => p.locator('[data-hit=opening]');
  const aukko = (p) => p.locator('.tool', { hasText: 'Aukko' }).click();

  await check('v1.6.1 Aukko: live preview snaps and turns, shared wall, one click, move, resize, width, collisions, undo, reload', async (p) => {
    await dismiss(p);
    const s = await openEditor(p);
    await roomAt(p, s, 100, 150, 400, 400); await roomAt(p, s, 400, 150, 700, 400);
    const move = (x, y) => p.mouse.move(s.x + x, s.y + y, { steps: 4 });
    await aukko(p);
    await move(250, 162); assert.equal(await ga(p, 'dir'), 'h'); assert.equal(await ga(p, 'ok'), '1');
    const x0 = Number(await ga(p, 'x'));
    await move(300, 140); assert.ok(Number(await ga(p, 'x')) > x0, 'slides along the wall');
    await move(392, 280); assert.equal(await ga(p, 'dir'), 'v');
    const fromA = [await ga(p, 'x'), await ga(p, 'y')];
    await move(408, 280); assert.deepEqual([await ga(p, 'x'), await ga(p, 'y')], fromA, 'the same place from both rooms');
    await move(250, 280); assert.equal(await ghost(p).count(), 0, 'no wall nearby, no preview');
    await move(408, 280); await shot(p, 'editor-preview');
    await p.keyboard.press('Escape'); assert.equal(await ghost(p).count(), 0, 'Escape cancels'); assert.equal(await openingHits(p).count(), 0);
    await aukko(p); await move(392, 280); await p.mouse.click(s.x + 392, s.y + 280);
    assert.equal(await openingHits(p).count(), 1, 'one click places');
    const box = async () => openingHits(p).first().boundingBox();
    const mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
    // a second one on top is refused
    await aukko(p); await move(400, 280); assert.equal(await ga(p, 'ok'), '0'); await p.mouse.click(s.x + 400, s.y + 280);
    assert.equal(await openingHits(p).count(), 1, 'collision refused'); await p.keyboard.press('Escape');
    // move: drag onto the north wall of the left room, orientation follows
    let b = await box();
    await p.mouse.click(...mid(b));
    await p.mouse.move(...mid(b)); await p.mouse.down(); await move(250, 155); await p.mouse.up();
    let c = await box(); assert.ok(c.width > c.height, 'now horizontal');
    // resize by the end handle, then by number
    const h = await p.locator('[data-handle=ob]').boundingBox();
    await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await p.mouse.down(); await p.mouse.move(h.x + 60, h.y + h.height / 2, { steps: 5 }); await p.mouse.up();
    const d = await box(); assert.ok(d.width > c.width + 30, 'handle resize');
    const width = p.locator('.epanel .fld', { hasText: 'Leveys' }).locator('input').first();
    const w0 = await width.inputValue();
    await width.fill(String(w0).includes(',') || Number(w0) < 20 ? '1,6' : '80'); await width.press('Enter'); await p.waitForTimeout(120);
    const e = await box(); assert.ok(Math.abs(e.width - d.width) > 2, 'numeric width applies');
    await p.keyboard.press('Escape'); await p.locator('.tool', { hasText: 'Valitse' }).click();
    await p.keyboard.press('Control+z'); await p.waitForTimeout(120); assert.ok(Math.abs((await box()).width - d.width) < 1, 'undo width');
    await p.keyboard.press('Control+y'); await p.waitForTimeout(120); assert.ok(Math.abs((await box()).width - e.width) < 1, 'redo width');
    await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await openEditor(p);
    assert.equal(await openingHits(p).count(), 1, 'kept after reload');
    await p.mouse.click(...mid(await box())); await p.keyboard.press('Delete');
    assert.equal(await openingHits(p).count(), 0, 'deleted');
  });

  await check('v1.6.1 Aukko: a door is in the way, and snapping distance is the same on screen at other zoom levels', async (p) => {
    await dismiss(p);
    const s = await openEditor(p);
    await roomAt(p, s, 150, 200, 550, 450);
    await p.locator('.ptile[data-kind=door]').click(); await p.mouse.click(s.x + 350, s.y + 203); await p.keyboard.press('Escape');
    await aukko(p); await p.mouse.move(s.x + 350, s.y + 205, { steps: 4 });
    assert.equal(await ga(p, 'ok'), '0', 'over a door');
    for (const dir of ['+', '−', '−']) {
      await p.locator(`.zoombox button[aria-label="${dir}"]`).click(); await p.waitForTimeout(350);
      const r = await p.locator('[data-hit=room]').first().boundingBox();
      const y = r.y + r.height - 6; // inner side of the south wall (the room's hit box extends past it)
      await p.mouse.move(r.x + r.width / 2, y - 20, { steps: 3 });
      assert.equal(await ghost(p).count(), 1, `within reach after ${dir}`);
      await p.mouse.move(r.x + r.width / 2, y - 60, { steps: 3 });
      assert.equal(await ghost(p).count(), 0, `out of reach after ${dir}`);
    }
  });

  await check('v1.6.1 Vastavirtaustesti: in the Tilanteet menu with countdown, affected device, recovery and repeat', async (p) => {
    await dismiss(p);
    await p.locator('[data-testid=situations-btn]').click();
    assert.ok((await p.locator('[data-testid=event-devices]').innerText()).includes('WV1'));
    await shot(p, 'situations-desktop');
    await p.locator('[data-testid=event-btn]').click();
    await adv(p, 2000);
    assert.match(await p.locator('[data-testid=event-status]').innerText(), /käynnissä, 10 s/);
    assert.equal(await p.locator('[data-testid=event-btn]').isDisabled(), true);
    await adv(p, 200000);
    assert.equal(await p.locator('[data-testid=event-status]').getAttribute('data-phase'), 'done');
    await p.locator('[data-testid=event-btn]').click(); await adv(p, 1000);
    assert.equal(await p.locator('[data-testid=event-status]').getAttribute('data-phase'), 'active', 'repeatable');
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
    const m = await p.locator('[data-testid=situations-menu]').boundingBox();
    assert.ok(m.x >= 0 && m.x + m.width <= 391, 'menu fits the phone');
    await shot(p, 'situations-phone');
    await p.locator('nav >> text=Haaste').click(); await p.waitForTimeout(200);
    assert.equal(await p.locator('[data-testid=situations-btn]').count(), 0, 'free play only');
  });
}
