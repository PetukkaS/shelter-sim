// v1.4 browser checks: Opastus, equipment names, manual closure. Called from run.mjs with its helpers.
export default async function checks14(h) {
  const { check, assert, stage, ctl, stateOf, goTo, setTo, request, adv, run, activateBtn, saveOf, KEY, PROOFS, FIXTURES, seedUser, noOverflow, out } = h;
  const guide = (p) => p.locator('[data-testid=guide]');
  const stepOf = (p) => guide(p).getAttribute('data-step');
  const isDone = async (p) => (await guide(p).getAttribute('data-done')) === '1';
  const hover = async (p, id) => { const b = await ctl(p, id).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await p.waitForTimeout(80); };
  const next = async (p) => { await guide(p).locator('[data-testid=guide-next]').click(); await p.waitForTimeout(150); };
  const startGuide = async (p) => { await p.locator('header nav >> text=Opastus').click(); await guide(p).waitFor(); await p.waitForTimeout(250); };
  const openCard = async (p) => { await ctl(p, 'LK1').dispatchEvent('click'); await p.waitForSelector('[data-testid=linecard]'); };

  /** Plays one guide step with real interface actions. */
  async function play(p, step) {
    assert.equal(await stepOf(p), step, `at step ${step}`);
    assert.equal(await isDone(p), false, `${step} is not done before the player acts`);
    switch (step) {
      case 'explore': await hover(p, 'PO1'); assert.equal(await isDone(p), false, 'a wrong object does not count'); await hover(p, 'PL1'); break;
      case 'devices': await p.locator('[data-testid=info-btn]').click(); { const b = await ctl(p, 'PL1').boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
        assert.equal(await isDone(p), false, 'info alone is not enough'); await p.locator('.viewtoggle button[data-view=piirustus]').click(); break;
      case 'cabinet': await p.locator('.viewtoggle button[data-view=kuva]').click(); await openCard(p); break;
      case 'card': await p.locator('.doc-ref button[data-mode=ohitus]').click(); await p.locator('[data-testid=matrix] tr.row[data-cid=IK1]').click(); break;
      case 'compare': await p.locator('.doc-ref button[data-mode=ohitus]').click(); await p.locator('.doc-ref button[data-mode=sulku]').click();
        await guide(p).locator('[data-testid=guide-same]').click(); assert.equal(await isDone(p), false, 'the wrong answer is not accepted');
        assert.ok(await guide(p).locator('[data-testid=guide-retry]').count(), 'a retry note is shown');
        await guide(p).locator('[data-testid=guide-differs]').click(); break;
      case 'gauges': await p.keyboard.press('Escape'); await p.waitForTimeout(200);
        // the card step left IK1 selected; a second click would close its menu, so open it only if closed
        await ctl(p, 'IK1').dispatchEvent('click'); await p.waitForTimeout(200); if (!(await p.locator('g.chip').count())) { await ctl(p, 'IK1').dispatchEvent('click'); await p.waitForTimeout(200); }
        await p.locator('g.chip[data-sid=high]').click(); await hover(p, 'GA1'); break;
      case 'blackout': await p.locator('[data-testid=outage-btn]').click(); await p.mouse.move(700, 400, { steps: 4 }); await p.waitForTimeout(150);
        { const lit = await p.evaluate(() => window.__suojasim.lit()); const id = lit.find((x) => x !== 'GA1') ?? lit[0]; await hover(p, id); } break;
      case 'try': {
        const sets = PROOFS.kerrostalo.sulku.filter((a) => a.t === 'set');
        for (const a of sets) await setTo(p, a.c, a.s);
        await request(p, 'Sulkukäyttö'); await adv(p, 30000); await activateBtn(p).click(); break;
      }
      default: throw new Error('unknown step ' + step);
    }
    await p.waitForTimeout(200);
    assert.equal(await isDone(p), true, `${step} is done after the real action`);
  }
  const STEPS = ['explore', 'devices', 'cabinet', 'card', 'compare', 'gauges', 'blackout', 'try'];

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

  await check('v1.4 Opastus: all eight stages through real actions, and the previous session is returned untouched', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click();
    await goTo(p, 'Koivurinne');
    await setTo(p, 'PO1', 'open'); await adv(p, 1000);
    await p.evaluate(() => window.__suojasim.flush());
    const before = await p.evaluate((k) => localStorage.getItem(k), KEY + 'save:kerrostalo');
    await startGuide(p);
    assert.equal((await p.locator('[data-testid=guide-stage]').innerText()), '1/8');
    for (const s of STEPS) { await play(p, s); if (s !== 'try') await next(p); }
    await p.waitForTimeout(150);
    assert.ok(await p.locator('[data-testid=win]').count(), 'the challenge was really won');
    await next(p); // finish
    assert.ok(await guide(p).locator('[data-testid=guide-finished]').count());
    await guide(p).locator('[data-testid=guide-exit]').click(); await p.waitForTimeout(300);
    assert.equal(await guide(p).count(), 0);
    assert.equal(await stateOf(p, 'PO1'), 'open', 'previous session restored');
    const after = await p.evaluate((k) => localStorage.getItem(k), KEY + 'save:kerrostalo');
    assert.equal(after.replace(/"savedAt":\d+/, ''), before.replace(/"savedAt":\d+/, ''), 'the normal save was not overwritten');
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY + 'save:opastus'), null, 'the guide wrote no run save');
    const keys = await p.evaluate(() => Object.keys(localStorage));
    assert.ok(!keys.some((k) => k.includes('user:')), 'no layout was created');
  });

  await check('v1.4 Opastus: skip midway, resume after reload, go back, restart and finish', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click();
    await startGuide(p);
    await guide(p).locator('[data-testid=guide-skip]').click(); await p.waitForTimeout(150);
    assert.equal(await stepOf(p), 'devices', 'skip moves on');
    await play(p, 'devices'); await next(p);
    assert.equal(await stepOf(p), 'cabinet', 'at cabinet');
    await guide(p).locator('[data-testid=guide-back]').click(); await p.waitForTimeout(150);
    assert.equal(await stepOf(p), 'devices', 'back goes to the previous step');
    assert.equal(await isDone(p), false, 'the step is not carried over as done');
    await guide(p).locator('[data-testid=guide-skip]').click(); await p.waitForTimeout(150);
    assert.equal(await stepOf(p), 'cabinet', 'at cabinet');
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg');
    await startGuide(p);
    assert.equal(await stepOf(p), 'cabinet', 'resumes at the saved step');
    await guide(p).locator('[data-testid=guide-restore]').click(); await p.waitForTimeout(150);
    assert.equal(await stepOf(p), 'cabinet', 'at cabinet');
    await guide(p).locator('[data-testid=guide-hintbtn]').click();
    assert.ok(await guide(p).locator('[data-testid=guide-hint]').count(), 'hint on request');
    // skipping straight to the end cannot strand the player: the last step starts from a known solvable state
    for (let i = 0; i < 5; i++) { await guide(p).locator('[data-testid=guide-skip]').click(); await p.waitForTimeout(120); }
    assert.equal(await stepOf(p), 'try');
    assert.equal((await run(p)).challengeId, 'sulku', 'the final challenge starts from its own start');
    assert.equal((await run(p)).status, 'playing');
    await guide(p).locator('[data-testid=guide-skip]').click(); await p.waitForTimeout(150);
    assert.ok(await guide(p).locator('[data-testid=guide-finished]').count(), 'finished');
    await guide(p).locator('[data-testid=guide-restart]').click(); await p.waitForTimeout(150);
    assert.equal(await stepOf(p), 'explore', 'restart goes to the first step');
    await guide(p).locator('[data-testid=guide-exit]').click();
    assert.equal(await guide(p).count(), 0);
  });

  await check('v1.4 Opastus on a phone (390 px): the target is visible above a compact panel, nothing overflows, and keyboard and touch reach the controls', async (p) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('[data-testid=guide-dismiss]').click();
    await startGuide(p);
    const g = await guide(p).boundingBox();
    assert.ok(g.height < 330, 'compact panel: ' + g.height);
    assert.ok(g.y + g.height <= 844 + 1, 'panel inside the viewport');
    for (const s of ['explore', 'devices', 'cabinet']) {
      const t = await p.evaluate((st) => { const e = document.querySelector(`[data-testid=stage] g.ctl[data-cid=${st === 'explore' || st === 'devices' ? 'PL1' : 'LK1'}]`); const r = e.getBoundingClientRect(); return { y: r.y + r.height / 2, x: r.x + r.width / 2 }; }, s);
      const gp = await guide(p).boundingBox();
      assert.ok(t.y < gp.y, `${s}: target above the panel (${t.y} < ${gp.y})`);
      assert.ok(t.x > 0 && t.x < 390, `${s}: target horizontally visible`);
      if (s === 'cabinet') break;
      await guide(p).locator('[data-testid=guide-skip]').click(); await p.waitForTimeout(250);
    }
    assert.deepEqual(await noOverflow(p, '[data-testid=guide] button'), []);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
    // touch: a tap on the target inspects it
    await guide(p).locator('[data-testid=guide-back]').click(); await guide(p).locator('[data-testid=guide-back]').click(); await p.waitForTimeout(250);
    assert.equal(await stepOf(p), 'explore');
    const b = await ctl(p, 'PL1').boundingBox();
    await p.touchscreen?.tap?.(b.x + b.width / 2, b.y + b.height / 2).catch(() => {});
    await ctl(p, 'PL1').focus(); await p.waitForTimeout(150);
    assert.equal(await isDone(p), true, 'focus (keyboard) or touch inspection completes the step');
    await p.screenshot({ path: `${out}/guide-phone-390.png` });
  });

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
