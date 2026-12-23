// v1.8 browser checks: the real clock at higher speeds, CO2 with people inside, and what a reload keeps. No new panels yet.
export default async function checks18({ check, assert, goTo, gotoChallenge, setTo }) {
  const sim = (p) => p.evaluate(() => { const s = window.__suojasim, r = s.run(); return { ms: r.simMs, co2: r.co2, occ: r.occupants, n: r.history.samples.length, last: r.history.samples.at(-1).t, speed: s.clock().speed, actual: s.clock().actual(), allowed: s.clock().allowed }; });
  await check('v1.8 real clock: 60x runs far ahead of 1x, pause stops it, CO2 rises with people and survives a reload', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
    await goTo(p, 'Koivurinne');
    await p.evaluate(() => window.__suojasim.occupy('varasto', 0)); // the example people keep the clock running
    await p.waitForTimeout(400);
    const idle = await sim(p); await p.waitForTimeout(400);
    assert.equal((await sim(p)).ms, idle.ms, 'the clock rests while nobody is inside and nothing moves');
    await p.evaluate(() => window.__suojasim.occupy('varasto', 40));
    const span = async (s, ms) => { await p.evaluate((v) => window.__suojasim.clock().setSpeed(v), s); await p.waitForTimeout(150); const a = await sim(p); await p.waitForTimeout(ms); return (await sim(p)).ms - a.ms; };
    const one = await span(1, 1500), sixty = await span(60, 1500);
    assert.ok(one > 700 && one < 2300, `1x: ${one} ms`); assert.ok(sixty > 15 * one, `60x: ${sixty} ms against ${one}`);
    assert.equal(await span(0, 500), 0);
    const r = await sim(p);
    assert.ok(r.co2.varasto > 430e-6, `CO2 ${r.co2.varasto}`); assert.ok(r.n > 10 && r.last <= r.ms / 1000);
    await p.locator('[data-testid=clock-btn]').click(); assert.equal((await sim(p)).speed, 60, 'resume keeps the chosen speed');
    await p.locator('[data-testid=clock-btn]').click();
    const before = await sim(p); await p.evaluate(() => window.__suojasim.flush());
    await p.reload(); await p.waitForSelector('[data-testid=stage] svg'); await p.evaluate(() => window.__suojasim.clock().setSpeed(0));
    const after = await sim(p); assert.deepEqual(after.occ, before.occ); assert.ok(after.ms >= before.ms); assert.ok(after.n >= before.n - 1); assert.ok(after.co2.varasto >= before.co2.varasto);
  }, { real: true });
  await check('v1.8 an action at 60x is never lost, and a challenge stays at normal speed', async (p) => {
    await p.locator('[data-testid=guide-dismiss]').click().catch(() => {});
    await goTo(p, 'Koivurinne');
    await p.evaluate(() => { window.__suojasim.occupy('varasto', 20); window.__suojasim.clock().setSpeed(60); });
    for (const s of ['open', 'closed', 'open', 'closed', 'open']) { await setTo(p, 'PO1', s); assert.equal(await p.evaluate(() => window.__suojasim.run().states.PO1), s); await p.waitForTimeout(120); assert.equal(await p.evaluate(() => window.__suojasim.run().states.PO1), s); }
    await gotoChallenge(p, 'sulkukäyttöön');
    const c = await sim(p); assert.equal(c.speed, 1); assert.deepEqual(c.allowed, [0, 1]);
    await p.evaluate(() => window.__suojasim.occupy('varasto', 99)); await p.waitForTimeout(100);
    assert.deepEqual((await sim(p)).occ, { varasto: 24 }, 'occupancy is fixed in a challenge');
  }, { real: true });
}
