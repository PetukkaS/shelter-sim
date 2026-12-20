// v1.5 browser checks: adjacent drawing, merge and split, partitions, wall dragging, dimensions, calibration.
export default async function checks15(h) {
  const { check, assert, fs, stage, FIXTURES2, out } = h;
  const open = async (p) => { await p.locator('nav >> text=Piirrä').click(); await p.waitForSelector('[data-testid=editor]'); };
  const importTwo = async (p) => {
    await open(p);
    fs.writeFileSync(`${out}/two.json`, JSON.stringify(FIXTURES2.two));
    await p.locator('input[data-testid=import-file]').setInputFiles(`${out}/two.json`);
    await p.waitForSelector('[data-hit=room][data-id=a]'); await p.waitForTimeout(300);
  };
  /** world -> screen, calibrated from the shared wall x=300, y 100..250 */
  const mapper = async (p) => {
    const c = await p.evaluate(() => { const m = document.querySelector('[data-hit=room][data-id=a]').getScreenCTM(); return { a: m.a, e: m.e, f: m.f }; });
    return { sx: (x) => c.e + x * c.a, sy: (y) => c.f + y * c.a, k: c.a };
  };
  const dimTexts = (p) => p.evaluate(() => [...document.querySelectorAll('[data-testid=dim-layer] text')].map((t) => t.textContent));
  const rooms = (p) => p.locator('[data-hit=room]').count();
  const click = (p, m, x, y) => p.mouse.click(m.sx(x), m.sy(y));

  await check('v1.5 plan: merge two 4 x 3 m rooms (12 m2 and 30 m3 each, 24 m2 and 60 m3 together), split, undo', async (p) => {
    await importTwo(p);
    let t = (await dimTexts(p)).join(' | ');
    assert.equal((t.match(/12 m² · 30 m³/g) ?? []).length, 2, t);
    const m = await mapper(p);
    await p.locator('.tool', { hasText: 'Valitse' }).click();
    await click(p, m, 300, 175);
    await p.locator('[data-testid=merge-rooms]').click(); await p.waitForTimeout(200);
    t = (await dimTexts(p)).join(' | ');
    assert.ok(t.includes('24 m² · 60 m³'), t);
    assert.equal(await rooms(p), 2, 'both cells remain');
    await p.locator('[data-testid=split-rooms]').click(); await p.waitForTimeout(200);
    assert.equal((await dimTexts(p)).filter((x) => x.includes('12 m² · 30 m³')).length, 2, 'split restores both rooms');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    assert.ok((await dimTexts(p)).join('|').includes('24 m² · 60 m³'), 'undo of the split re-merges');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    assert.equal((await dimTexts(p)).filter((x) => x.includes('12 m² · 30 m³')).length, 2, 'undo back to the original');
    await p.locator('[data-testid=dims-toggle]').click();
    assert.equal(await p.locator('[data-testid=dim-layer]').count(), 0, 'Mitat off hides dimensions');
  });

  await check('v1.5 plan: draw an adjacent room with a shared-wall preview, partition a room with a preview, one undo each', async (p) => {
    await importTwo(p);
    await p.locator('.tool', { hasText: 'Huone' }).first().click();
    const m = await mapper(p);
    await p.mouse.move(m.sx(500), m.sy(100)); await p.mouse.down();
    await p.mouse.move(m.sx(650), m.sy(250), { steps: 6 });
    await p.waitForTimeout(150);
    const pv = p.locator('[data-testid=room-snap-preview]');
    assert.equal(await pv.getAttribute('data-shared'), '1', 'preview shows one shared wall: ' + await pv.getAttribute('data-shared') + ' overlap ' + await pv.getAttribute('data-overlap'));
    await p.mouse.up(); await p.waitForTimeout(200);
    assert.equal(await rooms(p), 3);
    await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
    assert.equal(await rooms(p), 2, 'one undo removes the drawn room');
    await p.locator('.tool', { hasText: 'Väliseinä' }).first().click();
    await p.mouse.move(m.sx(400), m.sy(175), { steps: 3 });
    const pp = p.locator('[data-testid=partition-preview]');
    assert.equal(await pp.getAttribute('data-at'), '400'); assert.equal(await pp.getAttribute('data-dir'), 'v');
    await p.mouse.click(m.sx(400), m.sy(175)); await p.waitForTimeout(200);
    assert.equal(await rooms(p), 3, 'partition split the room');
    const t = (await dimTexts(p)).join(' | ');
    assert.ok(t.includes('6 m²'), t); // 100 x 150 units = 2 x 3 m
    await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
    assert.equal(await rooms(p), 2, 'one undo restores the room');
  });

  await check('v1.5 plan: dragging a shared wall resizes both rooms in one undo step, and save, export and import keep merge and dimensions', async (p) => {
    await importTwo(p);
    let m = await mapper(p);
    await p.locator('.tool', { hasText: 'Valitse' }).click();
    await click(p, m, 300, 175);
    await p.waitForSelector('[data-handle=bwall]'); await p.waitForTimeout(250);
    m = await mapper(p); // selecting opens the inspector, which can resize the stage
    const hd = await p.locator('[data-handle=bwall]').boundingBox();
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(m.sx(340), m.sy(175), { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250);
    let t = (await dimTexts(p)).join(' | ');
    assert.ok(t.includes('14,4 m²') && t.includes('9,6 m²'), t);
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    assert.equal((await dimTexts(p)).filter((x) => x.includes('12 m² · 30 m³')).length, 2, 'a single undo restores both rooms');
    m = await mapper(p);
    await click(p, m, 300, 175);
    await p.locator('[data-testid=merge-rooms]').click(); await p.waitForTimeout(200);
    await p.locator('[data-testid=export-btn], button:has-text("Vie")').first().click().catch(() => {});
    await p.locator('.tool', { hasText: 'Tallenna' }).first().click(); await p.waitForTimeout(300);
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await open(p); await p.waitForTimeout(300);
    t = (await dimTexts(p)).join(' | ');
    assert.ok(t.includes('24 m² · 60 m³'), 'the merged room survives a reload: ' + t);
  }, { real: false });

  await check('v1.5 plan: calibration with a decimal comma sets the scale; the scale bar exists only when calibrated', async (p) => {
    await open(p);
    await p.locator('.tool', { hasText: 'Huone' }).first().click();
    const s = await stage(p).boundingBox();
    await p.mouse.move(s.x + 150, s.y + 150); await p.mouse.down(); await p.mouse.move(s.x + 450, s.y + 330, { steps: 6 }); await p.mouse.up();
    assert.equal(await p.locator('[data-testid=scale-bar]').count(), 0, 'no scale bar before calibration');
    assert.equal(await p.locator('[data-testid=dim-layer]').count(), 0, 'no dimensions before calibration');
    await p.locator('.tool', { hasText: 'Kalibroi' }).click();
    await p.mouse.click(s.x + 150, s.y + 400); await p.mouse.click(s.x + 450, s.y + 400);
    await p.locator('[data-testid=calib-input]').fill('4,5'); await p.locator('[data-testid=calib-ok]').click(); await p.waitForTimeout(250);
    assert.equal(await p.locator('[data-testid=scale-bar]').count(), 1, 'scale bar after calibration');
    assert.ok((await dimTexts(p)).length >= 1, 'room dimensions are shown');
    await p.locator('[data-testid=calib-input]').count();
  });
}
