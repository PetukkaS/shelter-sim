// v1.6 browser checks: the Air movement layer and the marker comparison on the school's transfer damper.
export default async function checks16(h) {
  const { check, assert, goTo, ctl, stateOf, setTo, adv, run, out } = h;
  const val = async (p, zone) => Number(await p.locator(`[data-zone-label=${zone}] text`).evaluate((e) => parseInt(e.textContent, 10)));
  const tint = (p, zone) => p.locator(`[data-zone-tint=${zone}]`).first().getAttribute('data-value').then(Number);
  const openTD = async (p, want) => {
    await ctl(p, 'TD1').dispatchEvent('click'); await p.waitForTimeout(200);
    const lab = want === 'open' ? 'Auki' : 'Suljettu';
    await p.getByRole('button', { name: lab, exact: true }).click(); await p.waitForTimeout(150);
    assert.equal(await stateOf(p, 'TD1'), want);
  };
  const setup = async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
    await goTo(p, 'Kuusimäen');
    await p.locator('[data-testid=layer-marker]').click();
    await p.locator('[data-testid=air-legend]').waitFor();
  };

  await check('v1.6 Merkkiaine: legend, connection marks, and a visible two-room marker comparison (closed versus open)', async (p) => {
    await setup(p);
    assert.equal(await p.locator('[data-link=TD1]').getAttribute('data-open'), '0', 'closed damper shows the closed mark');
    assert.ok((await p.locator('[data-link]').count()) >= 5, 'doors and the damper are drawn as links');
    // a running unit would carry the marker out under the closed room door, so the comparison is made in still air
    await p.locator('[data-testid=layer-plan]').click(); await setTo(p, 'IK1', 'off'); await adv(p, 5000); await p.locator('[data-testid=layer-marker]').click();
    await p.locator('[data-testid=marker-zone]').selectOption('pukuA');
    await p.locator('[data-testid=marker-pulse]').click(); await p.waitForTimeout(150);
    assert.equal(await val(p, 'pukuA'), 100); assert.equal(await val(p, 'pukuB'), 0);
    // closed: the neighbour stays at zero for a long time
    await adv(p, 300000);
    assert.equal(await val(p, 'pukuB'), 0, 'sealed neighbour stays at 0 %');
    assert.equal(await tint(p, 'pukuB'), 0);
    assert.equal(await p.locator('[data-flux]').count(), 0, 'no transfer arrows while closed');
    // the paired comparison
    await p.locator('[data-testid=compare-device]').selectOption('TD1');
    await p.locator('[data-testid=marker-compare]').click(); await p.waitForTimeout(150);
    const tbl = p.locator('[data-testid=compare-result]');
    assert.equal(Number(await tbl.getAttribute('data-closed')), 0);
    assert.ok(Number(await tbl.getAttribute('data-open')) > 0.02, 'open is visibly different from closed');
    await p.screenshot({ path: `${out}/air-closed.png` });
    // live: open the damper and watch the neighbour fill; tint and number agree
    await p.locator('[data-testid=marker-reset]').click();
    await p.locator('[data-testid=marker-pulse]').click();
    await openTD(p, 'open');
    assert.equal(await p.locator('[data-link=TD1]').getAttribute('data-open'), '1');
    await adv(p, 60000);
    const b = await val(p, 'pukuB'); const a = await val(p, 'pukuA');
    assert.ok(b > 3 && b < a, `B filled (${b}) but stays below A (${a})`);
    assert.ok(Math.abs((await tint(p, 'pukuB')) * 100 - b) <= 0.51, 'tint value and number agree');
    assert.ok((await p.locator('[data-flux=TD1]').count()) >= 1, 'a calculated transfer arrow is shown while the marker moves');
    assert.equal(await p.locator('[data-flux=TD1]').first().getAttribute('data-dir'), 'ab');
    await p.screenshot({ path: `${out}/air-open.png` });
    // pause stops the change, reset clears
    await p.locator('[data-testid=marker-pause]').click(); const frozen = await val(p, 'pukuB'); await adv(p, 60000);
    assert.equal(await val(p, 'pukuB'), frozen, 'paused marker does not move');
    await p.locator('[data-testid=marker-reset]').click(); assert.equal(await p.locator('[data-zone-label]').count(), 0);
    // the shelter-level model never changed
    assert.equal((await run(p)).marker, undefined);
  });

  await check('v1.6 Merkkiaine on a phone (390 px): the panel fits, the marker works, nothing overflows', async (p) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await setup(p);
    await p.locator('[data-testid=marker-pulse]').click(); await p.waitForTimeout(150);
    const box = await p.locator('[data-testid=air-panel]').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, 'panel inside the viewport width');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
    await p.screenshot({ path: `${out}/air-phone-390.png` });
  });

  await check('v1.6 the layer is off by default, a saved run never carries the marker, and bundled saves load', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
    await goTo(p, 'Kalliohalli');
    assert.equal(await p.locator('[data-testid=air-layer]').count(), 0, 'off by default');
    await p.locator('[data-testid=layer-marker]').click();
    await p.locator('[data-testid=marker-zone]').selectOption({ index: 0 }); await p.locator('[data-testid=marker-pulse]').click();
    await p.evaluate(() => window.__suojasim.flush());
    const saved = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes('save:')).map(([, v]) => v).join('|'));
    assert.ok(!saved.includes('"marker"'), 'marker is not saved');
    assert.ok((await p.locator('[data-link]').count()) >= 3);
  });
}
