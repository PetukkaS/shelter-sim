// v1.4 browser checks: Opastus, equipment names, manual closure. Called from run.mjs with its helpers.
export default async function checks14(h) {
  const { check, assert, stage, ctl, stateOf, goTo, setTo, request, adv, run, activateBtn, saveOf, KEY, PROOFS, FIXTURES, seedUser, noOverflow, out } = h;
  const guide = (p) => p.locator('[data-testid=guide]');
  const startGuide = async (p) => { await p.locator('header nav >> text=Opastus').click(); await guide(p).waitFor(); await p.waitForTimeout(250); };

  await check('v1.4 Opastus: a dismissible first-visit invitation that never blocks, remembered, replayable and resettable', async (p) => {
    const inv = p.locator('[data-testid=guide-invite]');
    await inv.waitFor();
    assert.ok((await inv.innerText()).includes('Aloita opastus') && (await inv.innerText()).includes('Ohita'));
    await setTo(p, 'PO1', 'open'); // the page is usable with the invitation showing
    assert.equal(await stateOf(p, 'PO1'), 'open');
    await p.locator('[data-testid=guide-dismiss]').click();
    assert.equal(await inv.count(), 0);
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    assert.equal(await inv.count(), 0, 'dismissal is remembered');
    assert.ok((await p.locator('header.top').innerText()).includes('Opastus'), 'Opastus stays available in the header');
    await p.locator('header button.about-btn').click(); await p.locator('[data-testid=guide-reset]').click();
    await inv.waitFor();
  }, { real: false });

  const labelsOf = (p) => p.locator('[data-testid=stage] svg [data-layer=labels] text, [data-testid=stage] svg text.lbl').allInnerTexts();

  await check('v1.4 Nimet: four settings, stored preference, restored after the guide, no overflow at 390 px', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click();
    const sel = p.locator('[data-testid=names-select]');
    const count = async () => (await p.locator('[data-testid=stage] svg').evaluate((e) => [...e.querySelectorAll('text')].map((t) => t.textContent).join(' '))).length;
    await sel.selectOption('none'); await p.waitForTimeout(150);
    const none = await count();
    await sel.selectOption('full'); await p.waitForTimeout(150);
    const full = await count();
    assert.ok(full > none, `full names show more text than none (${full} > ${none})`);
    await sel.selectOption('ids'); await p.locator('.viewtoggle button[data-view=tunnukset]').click(); await p.waitForTimeout(150);
    const text = await p.locator('[data-testid=stage] svg').evaluate((e) => [...e.querySelectorAll('text')].map((t) => t.textContent).join(' '));
    assert.ok(/\bIK1\b/.test(text) && !/Ilmanvaihtokone/.test(text), 'ids mode shows identifiers only');
    await p.locator('.viewtoggle button[data-view=kuva]').click();
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    assert.equal(await sel.inputValue(), 'ids', 'the preference is stored');
    await startGuide(p);
    { const t = await p.locator('[data-testid=stage] svg').evaluate((e) => [...e.querySelectorAll('text')].map((x) => x.textContent).join(' | ')); assert.ok(/Varapoistumisluukku/i.test(t), 'the guide shows full names: ' + t); }
    await guide(p).locator('[data-testid=guide-exit]').click(); await p.waitForTimeout(250);
    assert.equal(await sel.inputValue(), 'ids', 'the previous preference is back after the guide');
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(250);
    await sel.selectOption('full'); await p.waitForTimeout(250);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll with full names');
    await p.screenshot({ path: `${out}/names-full-390.png` });
  }, { real: false });

  await check('v1.4 manual closure: closable relief valve closes, fixed one does not, effective passage is shown, JSON round trip', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click();
    await seedUser(p, FIXTURES.relief); await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    await p.click('text=Suojat'); await p.screenshot({ path: `${out}/relief-menu.png` }); await p.locator('.menu .mmain', { hasText: 'Paineventtiilit' }).click({ timeout: 4000 }); await p.waitForTimeout(300);
    assert.equal(await stateOf(p, 'RV1'), 'auto');
    const insp = (id) => p.locator('.inspector, [data-testid=inspector]').first();
    await ctl(p, 'RV1').dispatchEvent('click'); await p.waitForTimeout(200);
    await p.getByRole('button', { name: 'Suljettu', exact: true }).click(); await p.waitForTimeout(200);
    assert.equal(await stateOf(p, 'RV1'), 'closed');
    assert.equal(await p.locator('[data-testid=wall-setting]').innerText(), 'Suljettu');
    assert.ok(/^0\s?%/.test(await p.locator('[data-testid=wall-passage]').innerText()), 'effective passage is 0 % when closed');
    await ctl(p, 'RV2').dispatchEvent('click'); await p.waitForTimeout(200);
    assert.equal(await p.getByRole('button', { name: 'Suljettu', exact: true }).count(), 0, 'the fixed valve offers no closed setting');
    await p.evaluate(() => window.__suojasim.flush()); await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    await p.click('text=Suojat'); await p.locator('.menu .mmain', { hasText: 'Paineventtiilit' }).click(); await p.waitForTimeout(300);
    assert.equal(await stateOf(p, 'RV1'), 'closed', 'the manual setting survives a reload');
  }, { real: false });
}
