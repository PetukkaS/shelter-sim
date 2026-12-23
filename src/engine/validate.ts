import { startRun, evalPred, goalPred, hasRules, modeControls, solvedAtStart, withDerived } from './engine';
import { LIMITS, ID_RE, textOk } from './limits';
import { syncSpaces } from './plan';
import { bodyRect } from './geometry';
import { edgeFault } from './network';
import { isFreeEnd, isPortEnd } from './netgeo';
import { edgeAtPort } from './netOps';
import { CONTROL_KINDS, connOf, isDoorLike, isFixedKind, isInertKind, isReadonlyKind, isWallDevKind, portsFor } from './kinds';
import { wallInfo } from './wallconn';
import { closableKind, isDevice, paramIssues, paramsOf } from './devices';
import { canon } from './fingerprint';
import type { Challenge, Control, Layout, L10n, Mode, Pred } from './types';

/** 'unverified' means the checker gave up (search budget) and could not decide. It never blocks playing. */
export interface Issue { sev: 'error' | 'warn' | 'unverified'; target: string; msg: L10n }
const E = (target: string, fi: string, en: string): Issue => ({ sev: 'error', target, msg: { fi, en } });
const U = (target: string, fi: string, en: string): Issue => ({ sev: 'unverified', target, msg: { fi, en } });
const W = (target: string, fi: string, en: string): Issue => ({ sev: 'warn', target, msg: { fi, en } });

function predRefs(p: Pred, out: { controls: Set<string>; modes: Set<string>; states: [string, string][] }) {
  switch (p.t) {
    case 'is': out.controls.add(p.c); for (const s of Array.isArray(p.s) ? p.s : [p.s]) out.states.push([p.c, s]); break;
    case 'mode': out.modes.add(p.m); break;
    case 'and': p.all.forEach((q) => predRefs(q, out)); break;
    case 'or': p.any.forEach((q) => predRefs(q, out)); break;
    case 'not': predRefs(p.p, out); break;
    case 'visited': out.controls.add(p.c); out.states.push([p.c, p.s]); break;
    case 'count': p.cs.forEach((c) => out.controls.add(c)); p.cs.forEach((c) => out.states.push([c, p.s])); break;
    case 'same': out.controls.add(p.a); out.controls.add(p.b); break;
    default: break;
  }
}

/** Every (object, state) pair a mode names. */
function modeStates(m: Mode): [string, string][] {
  const refs = { controls: new Set<string>(), modes: new Set<string>(), states: [] as [string, string][] };
  if (m.condition) predRefs(m.condition, refs);
  return [...Object.entries(m.requires), ...Object.entries(m.permits ?? {}).flatMap(([c, ss]) => ss.map((s): [string, string] => [c, s])), ...Object.entries(m.temporary ?? {}).flatMap(([c, ss]) => ss.map((s): [string, string] => [c, s])), ...refs.states];
}

export type Sat = 'yes' | 'no' | 'unknown';
export const SEARCH_BUDGET = 300_000;

/** Is there some assignment satisfying the final-state predicate? Exhaustive within the budget; beyond it the answer is 'unknown', never 'yes'. */
export function satisfiable(l: Layout, p: Pred, budget: number = SEARCH_BUDGET, reduce = true): Sat {
  const refs = { controls: new Set<string>(), modes: new Set<string>(), states: [] as [string, string][] };
  predRefs(p, refs);
  for (const m of refs.modes) { const md = l.modes.find((x) => x.id === m); if (md) for (const c of modeControls(md)) refs.controls.add(c); }
  // Read-only instruments are not free variables: their state follows from the controls named in their rules.
  const queue = [...refs.controls];
  while (queue.length) {
    const qid = queue.pop();
    const c = l.controls.find((x) => x.id === qid);
    if (!c || !isReadonlyKind(c.kind)) continue;
    for (const r of c.observe?.rules ?? []) for (const k of Object.keys(r.when)) if (!refs.controls.has(k)) { refs.controls.add(k); queue.push(k); }
  }
  const cs = [...refs.controls].map((id) => l.controls.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c && !isReadonlyKind(c.kind));
  // Search domain per control. When nothing measures the environment, a state that no mode, goal or rule names behaves like
  // any other unnamed state of the same control (the final-state predicate only reads named states), so one stand-in is enough.
  const measuresEnv = !reduce || JSON.stringify(p).includes('"t":"env"');
  const named = new Set(refs.states.map(([c, s2]) => `${c}\u0000${s2}`));
  for (const m of refs.modes) { const md = l.modes.find((x) => x.id === m); if (md) for (const [c, s2] of modeStates(md)) named.add(`${c}\u0000${s2}`); }
  for (const c of cs) for (const r of l.controls.filter((x) => isReadonlyKind(x.kind) && x.observe)) for (const ru of r.observe!.rules) if (ru.when[c.id]) named.add(`${c.id}\u0000${ru.when[c.id]}`);
  const domain = cs.map((c) => {
    if (measuresEnv) return c.states;
    const keep = c.states.filter((x) => named.has(`${c.id}\u0000${x.id}`));
    const other = c.states.find((x) => !named.has(`${c.id}\u0000${x.id}`));
    return other ? [...keep, other] : keep;
  });
  let total = 1;
  for (const d of domain) { total *= d.length; if (total > budget) return 'unknown'; }
  const base = startRun(l);
  const idx = cs.map(() => 0);
  for (let n = 0; n < total; n++) {
    const raw = { ...base.states };
    cs.forEach((c, i) => { raw[c.id] = domain[i][idx[i]].id; });
    const run = withDerived(l, { ...base, states: raw });
    if (evalPred(l, run, p, true)) return 'yes';
    for (let i = 0; i < idx.length; i++) { if (++idx[i] < domain[i].length) break; idx[i] = 0; }
  }
  return 'no';
}

export function validateChallenge(l: Layout, c: Challenge): Issue[] {
  const out: Issue[] = [];
  const t = `challenge:${c.id}`;
  if (!l.modes.some((m) => m.id === c.target)) out.push(E(t, `Haasteen tavoitetilaa "${c.target}" ei ole.`, `Challenge target mode "${c.target}" does not exist.`));
  if (c.startMode && !l.modes.some((m) => m.id === c.startMode)) out.push(E(t, `Alkutilaa "${c.startMode}" ei ole.`, `Start mode "${c.startMode}" does not exist.`));
  for (const [cid, sid] of Object.entries(c.start)) {
    const ctl = l.controls.find((x) => x.id === cid);
    if (!ctl) out.push(E(t, `Alkutila viittaa puuttuvaan kohteeseen ${cid}.`, `Start refers to missing control ${cid}.`));
    else if (!ctl.states.some((s) => s.id === sid)) out.push(E(t, `Alkutila ${cid}: tilaa "${sid}" ei ole.`, `Start ${cid}: state "${sid}" does not exist.`));
  }
  const refs = { controls: new Set<string>(), modes: new Set<string>(), states: [] as [string, string][] };
  if (c.extra) predRefs(c.extra, refs);
  if (!l.sim && !l.net && JSON.stringify(c.extra ?? null).includes('"t":"env"')) out.push(E(t, 'Ehto mittaa ympäristöä, mutta suojalla ei ole simulaatiota.', 'A condition measures the environment, but the shelter has no simulation.'));
  for (const m of c.milestones ?? []) predRefs(m.when, refs);
  for (const id of refs.controls) if (!l.controls.some((x) => x.id === id)) out.push(E(t, `Ehto viittaa puuttuvaan kohteeseen ${id}.`, `Condition refers to missing control ${id}.`));
  for (const id of refs.modes) if (!l.modes.some((x) => x.id === id)) out.push(E(t, `Ehto viittaa puuttuvaan tilaan ${id}.`, `Condition refers to missing mode ${id}.`));
  for (const [cid, sid] of refs.states) {
    const ctl = l.controls.find((x) => x.id === cid);
    if (ctl && !ctl.states.some((s) => s.id === sid)) out.push(E(t, `Ehto: ${cid} ei voi olla tilassa "${sid}".`, `Condition: ${cid} cannot be in state "${sid}".`));
  }
  if (out.some((i) => i.sev === 'error')) return out;
  const mode = l.modes.find((m) => m.id === c.target)!;
  if (!hasRules(mode)) out.push(E(t, `Tavoitetilalla ${mode.name.fi} ei ole vaatimuksia.`, `Target mode ${mode.name.en} has no requirements.`));
  else {
    const g = satisfiable(l, goalPred(c));
    if (g === 'no') out.push(E(t, 'Lopulliset ehdot ovat ristiriitaiset, haastetta ei voi ratkaista.', 'Final conditions contradict each other; the challenge cannot be solved.'));
    else if (g === 'unknown') out.push(U(t, 'Ratkaistavuutta ei voitu varmistaa: ehtoja on liikaa täydelliseen tarkistukseen.', 'Solvability could not be verified: too many conditions for an exhaustive check.'));
  }
  for (const m of c.milestones ?? []) {
    const r = satisfiable(l, m.when);
    if (r === 'no') out.push(E(t, `Välitavoite "${m.label.fi}" on mahdoton.`, `Milestone "${m.label.en}" is impossible.`));
    else if (r === 'unknown') out.push(U(t, `Välitavoitetta "${m.label.fi}" ei voitu varmistaa.`, `Milestone "${m.label.en}" could not be verified.`));
  }
  if (c.meter && c.meter.threshold > c.meter.max) out.push(E(t, 'Mittarin raja on suurempi kuin sen enimmäisarvo.', 'Meter threshold exceeds its maximum.'));
  if (c.meter && c.meter.up <= 0) out.push(E(t, 'Mittari ei nouse.', 'Meter never rises.'));
  if (!out.some((i) => i.sev === 'error') && solvedAtStart(l, c)) out.push(E(t, 'Haaste on jo ratkaistu alussa. Muuta alkutilaa.', 'The challenge is already solved at the start. Change the start state.'));
  if (c.startMode && c.startMode === c.target && !out.some((i) => i.sev === 'error')) out.push(W(t, 'Alkutila ja tavoite ovat sama tila.', 'Start mode and target are the same mode.'));
  return out;
}

export function validateLayout(l: Layout): Issue[] {
  const out: Issue[] = [];
  const seen = new Map<string, string>();
  const reg = (id: string, what: string) => {
    if (seen.has(id)) out.push(E(id, `Tunniste "${id}" on jo käytössä (${seen.get(id)}).`, `ID "${id}" is already used (${seen.get(id)}).`));
    else seen.set(id, what);
  };
  const people = l.rooms.reduce((s, r) => s + (r.occupants ?? 0), 0);
  if (l.capacity !== undefined && people > l.capacity) out.push(W('', `Alkutilanteessa on ${people} henkilöä, mitoitus on ${l.capacity}.`, `${people} people at the start, the design capacity is ${l.capacity}.`));
  l.rooms.forEach((r) => reg(r.id, 'huone'));
  l.controls.forEach((c) => reg(c.id, 'kohde'));
  l.decor.forEach((d) => reg(d.id, 'sisustus'));
  l.walls.forEach((w) => reg(w.id, 'seinä'));
  l.openings.forEach((o) => reg(o.id, 'aukko'));
  // Logical rooms (schema 8): every cell exists, no cell is in two rooms, and the cells are joined by removed walls.
  { const seenCell = new Map<string, string>();
    for (const sp of l.spaces ?? []) {
      reg(sp.id, 'tila');
      for (const cid of sp.cells) {
        if (!l.rooms.some((r) => r.id === cid)) out.push(E(sp.id, `Tila "${sp.id}" viittaa puuttuvaan huoneeseen ${cid}.`, `Room "${sp.id}" refers to a missing cell ${cid}.`));
        if (seenCell.has(cid)) out.push(E(sp.id, `Huone ${cid} kuuluu kahteen tilaan.`, `Cell ${cid} belongs to two rooms.`)); else seenCell.set(cid, sp.id);
      }
    }
    if (l.spaces?.length && syncSpaces(l) !== l) out.push(W('', 'Yhdistetyn huoneen osia ei enää yhdistä poistettu seinä.', 'The parts of a merged room are no longer joined by a removed wall.'));
    if (l.scale !== undefined && !(l.scale > 0)) out.push(E('', 'Mittakaavan on oltava positiivinen.', 'The scale must be positive.'));
  }
  const modeIds = new Set<string>(); const groupIds = new Set<string>();
  for (const g of l.groups) { if (groupIds.has(g.id)) out.push(E(`group:${g.id}`, `Ryhmän tunniste "${g.id}" on kahdesti.`, `Group ID "${g.id}" is duplicated.`)); groupIds.add(g.id); }
  for (const m of l.modes) { if (modeIds.has(m.id)) out.push(E(`mode:${m.id}`, `Tilan tunniste "${m.id}" on kahdesti.`, `Mode ID "${m.id}" is duplicated.`)); modeIds.add(m.id); }
  const cap = (n: number, max: number, fi: string, en: string) => { if (n > max) out.push(E('', `${fi}: enintään ${max} (nyt ${n}).`, `${en}: at most ${max} (now ${n}).`)); };
  cap(l.rooms.length, LIMITS.rooms, 'Huoneita', 'Rooms'); cap(l.walls.length, LIMITS.walls, 'Seiniä', 'Walls'); cap(l.openings.length, LIMITS.openings, 'Aukkoja', 'Openings');
  cap(l.decor.length, LIMITS.decor, 'Kalusteita', 'Furniture'); cap(l.controls.length, LIMITS.controls, 'Ohjattavia', 'Operable objects'); cap(l.groups.length, LIMITS.groups, 'Ryhmiä', 'Groups');
  cap(l.modes.length, LIMITS.modes, 'Tiloja', 'Modes'); cap(l.challenges.length, LIMITS.challenges, 'Haasteita', 'Challenges');
  if (!textOk(l.name.fi)) out.push(E('', `Suojan nimi: 1 - ${LIMITS.text} merkkiä.`, `Shelter name: 1 to ${LIMITS.text} characters.`));
  const allIds: [string, string][] = [...l.rooms, ...l.controls, ...l.decor, ...l.walls, ...l.openings].map((x) => [x.id, x.id]);
  for (const [i] of allIds) if (!ID_RE.test(i)) out.push(E(i, `Tunniste "${i}" ei kelpaa (1 - ${LIMITS.id} merkkiä: kirjaimet, numerot, - ja _).`, `ID "${i}" is not valid (1 to ${LIMITS.id} characters: letters, digits, - and _).`));
  if (!l.rooms.length) out.push(E('', 'Piirrä vähintään yksi huone.', 'Draw at least one room.'));
  if (!l.controls.length) out.push(W('', 'Lisää esineitä, joita pelaaja voi ohjata.', 'Add objects the player can operate.'));
  for (const c of l.controls) {
    if (!c.states.some((s) => s.id === c.initial)) out.push(E(c.id, `Aloitustila "${c.initial}" ei ole kohteen tilojen joukossa.`, `Initial state "${c.initial}" is not one of the states.`));
    if (c.group !== undefined && !groupIds.has(c.group)) out.push(E(c.id, `Ryhmää "${c.group}" ei ole.`, `Group "${c.group}" does not exist.`));
    if (new Set(c.states.map((s) => s.id)).size !== c.states.length) out.push(E(c.id, 'Tilojen tunnisteet toistuvat.', 'State IDs repeat.'));
    if (isReadonlyKind(c.kind)) {
      if (!c.observe) out.push(W(c.id, 'Mittarin sääntö puuttuu.', 'The gauge has no rule.'));
      for (const r of c.observe?.rules ?? []) {
        for (const [k, v] of Object.entries(r.when)) {
          const t = l.controls.find((x) => x.id === k);
          if (!t) out.push(E(c.id, `Sääntö viittaa puuttuvaan kohteeseen ${k}.`, `Rule refers to missing control ${k}.`));
          else if (isReadonlyKind(t.kind)) out.push(E(c.id, `Sääntö ei voi perustua toiseen lukemaan (${k}).`, `A rule cannot depend on another reading (${k}).`));
          else if (!t.states.some((s) => s.id === v)) out.push(E(c.id, `Sääntö: ${k} ei voi olla tilassa "${v}".`, `Rule: ${k} cannot be in state "${v}".`));
        }
        if (!c.states.some((s) => s.id === r.show)) out.push(E(c.id, `Sääntö näyttää tilaa "${r.show}", jota ei ole.`, `Rule shows state "${r.show}", which does not exist.`));
      }
      if (c.observe && !c.states.some((s) => s.id === c.observe!.fallback)) out.push(E(c.id, 'Oletuslukemaa ei ole kohteen tilojen joukossa.', 'Fallback reading is not one of the states.'));
    } else if (c.observe) out.push(W(c.id, 'Säännöt kuuluvat vain mittareille ja paneeleille.', 'Rules belong only to gauges and panels.'));
    if (!l.rooms.some((r) => c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h)) out.push(W(c.id, 'Esine on huoneiden ulkopuolella.', 'Object is outside every room.'));
  }
  for (const m of l.modes) {
    const t = `mode:${m.id}`;
    for (const [cid, sid] of modeStates(m)) {
      const c = l.controls.find((x) => x.id === cid);
      if (!c) out.push(E(t, `Tila ${m.name.fi} viittaa puuttuvaan kohteeseen ${cid}.`, `Mode ${m.name.en} refers to missing control ${cid}.`));
      else if (!c.states.some((s) => s.id === sid)) out.push(E(t, `Tila ${m.name.fi}: ${cid} ei voi olla tilassa "${sid}".`, `Mode ${m.name.en}: ${cid} cannot be in state "${sid}".`));
    }
    for (const cid of Object.keys(m.permits ?? {})) if (m.requires[cid] !== undefined) out.push(W(t, `Tila ${m.name.fi}: ${cid} on sekä vaadittu että vapaammin sallittu. Vaadittu asento pätee.`, `Mode ${m.name.en}: ${cid} is both required and permitted. The required position applies.`));
    if (!hasRules(m)) out.push(W(t, `Tilalla ${m.name.fi} ei ole vaatimuksia.`, `Mode ${m.name.en} has no requirements.`));
  }
  const dup = new Map<string, string>();
  for (const m of l.modes) {
    const key = canon([m.requires, m.permits ?? {}, m.temporary ?? {}, m.condition ?? null]);
    if (hasRules(m) && dup.has(key)) out.push(W(`mode:${m.id}`, `Tilat ${dup.get(key)} ja ${m.id} ovat identtiset.`, `Modes ${dup.get(key)} and ${m.id} are identical.`));
    dup.set(key, m.id);
  }
  const lineIds = new Set<string>(); const tagOf = new Map<string, string>();
  for (const ln of l.lines ?? []) {
    const t = `line:${ln.id}`;
    if (lineIds.has(ln.id)) out.push(E(t, `Linjan tunniste "${ln.id}" on kahdesti.`, `Line ID "${ln.id}" is duplicated.`));
    lineIds.add(ln.id);
    const cab = l.controls.find((x) => x.id === ln.cabinet);
    if (!cab) out.push(E(t, `Linjan ${ln.id} kaappia "${ln.cabinet}" ei ole.`, `Line ${ln.id} cabinet "${ln.cabinet}" does not exist.`));
    else if (!isInertKind(cab.kind)) out.push(E(t, `Linjan ${ln.id} kaapin ${ln.cabinet} pitää olla linjakaappi.`, `Line ${ln.id} cabinet ${ln.cabinet} must be a line cabinet.`));
    const tags = new Set<string>(); const mem = new Set<string>();
    for (const m of ln.members) {
      const c = l.controls.find((x) => x.id === m.c);
      if (!c) out.push(E(t, `Linja ${ln.id} viittaa puuttuvaan kohteeseen ${m.c}.`, `Line ${ln.id} refers to missing object ${m.c}.`));
      else if (isInertKind(c.kind)) out.push(E(t, `Linjakaappi ${m.c} ei voi olla linjan jäsen.`, `Line cabinet ${m.c} cannot be a line member.`));
      if (mem.has(m.c)) out.push(E(t, `Kohde ${m.c} on linjalla ${ln.id} kahdesti.`, `Object ${m.c} appears twice on line ${ln.id}.`));
      mem.add(m.c);
      if (!m.tag.trim()) out.push(E(t, `Linjan ${ln.id} kohteelta ${m.c} puuttuu numero.`, `Line ${ln.id} object ${m.c} has no number.`));
      else if (tags.has(m.tag)) out.push(E(t, `Numero ${m.tag} toistuu linjalla ${ln.id}.`, `Number ${m.tag} repeats on line ${ln.id}.`));
      tags.add(m.tag);
      const prev = tagOf.get(m.c);
      if (prev !== undefined && prev !== m.tag) out.push(E(t, `Kohteella ${m.c} on eri numerot (${prev} ja ${m.tag}) eri linjoilla.`, `Object ${m.c} has different numbers (${prev} and ${m.tag}) on different lines.`));
      tagOf.set(m.c, m.tag);
    }
    for (const k of Object.keys(ln.pos ?? {})) if (!mem.has(k)) out.push(E(t, `Piirroksen sijainti viittaa ei-jäseneen ${k}.`, `Schematic position refers to non-member ${k}.`));
  }
  for (const c of l.controls) if (!l.net && isInertKind(c.kind) && !(l.lines ?? []).some((ln) => ln.cabinet === c.id)) out.push(W(c.id, 'Linjakaapilla ei ole linjakorttia.', 'Line cabinet has no line card.'));
  const lightIds = new Set<string>();
  for (const li of l.lights ?? []) { if (lightIds.has(li.id)) out.push(E(`light:${li.id}`, `Valon tunniste "${li.id}" on kahdesti.`, `Light ID "${li.id}" is duplicated.`)); lightIds.add(li.id); }
  if (l.power && !l.controls.some((c) => c.id === l.power!.generator)) out.push(E('', `Sähkön varavoimakonetta "${l.power.generator}" ei ole.`, `Power generator "${l.power.generator}" does not exist.`));

  /* ---- reference matrix coverage, doors and simulation wiring ---- */
  const lines = l.lines ?? [];
  if (lines.length) {
    const inLine = new Set(lines.flatMap((ln) => ln.members.map((m) => m.c)));
    const wired = new Set([...(l.sim?.entrances ?? []).flat(), ...(l.sim?.seals ?? [])]);
    // Ordinary doors and loose fixtures (water container, toilets) are used by hand and belong to no line.
    const loose = (c: Control) => (c.kind === 'door' && !wired.has(c.id)) || c.kind === 'watertank' || c.kind === 'wc' || c.kind === 'drytoilet';
    for (const c of l.controls) {
      if (loose(c) || isInertKind(c.kind) || (!!l.net && ((isFixedKind(c.kind) && !c.closable) || c.states.length < 2)) || isReadonlyKind(c.kind) || inLine.has(c.id)) continue;
      out.push(W(c.id, 'Ohjattava kohde ei kuulu mihinkään linjaan: se puuttuu linjakortin matriisista.', 'Controllable object is on no line: it is missing from the line card matrix.'));
    }
    for (const m of l.modes) for (const cid of modeControls(m)) if (!inLine.has(cid) && l.controls.some((c) => c.id === cid)) out.push(W(`mode:${m.id}`, `Tilan ${m.name.fi} vaatima ${cid} ei ole millään linjalla.`, `${cid}, required by ${m.name.en}, is on no line.`));
    for (const ln of lines) for (const [a, b] of ln.links ?? []) {
      if (!ln.members.some((x) => x.c === a) || !ln.members.some((x) => x.c === b)) out.push(E(`line:${ln.id}`, `Linjan ${ln.id} yhteys ${a} - ${b} viittaa ei-jäseneen.`, `Line ${ln.id} link ${a} - ${b} refers to a non-member.`));
    }
  }
  const doors = l.controls.filter((c) => isDoorLike(c));
  for (let i = 0; i < doors.length; i++) for (let j = i + 1; j < doors.length; j++) {
    const a = bodyRect(doors[i]), b = bodyRect(doors[j]);
    if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) out.push(W(doors[i].id, `Ovet ${doors[i].id} ja ${doors[j].id} ovat päällekkäin.`, `Doors ${doors[i].id} and ${doors[j].id} overlap.`));
  }
  if (l.sim) {
    const known = (id: string, what: string) => { if (!l.controls.some((c) => c.id === id)) out.push(E('sim', `Simulaatio (${what}) viittaa puuttuvaan kohteeseen ${id}.`, `Simulation (${what}) refers to missing object ${id}.`)); };
    for (const k of ['fans', 'extract', 'supply', 'exhaust', 'seals'] as const) for (const id of l.sim[k] ?? []) known(id, k);
    for (const g of l.sim.entrances ?? []) for (const id of g) known(id, 'entrances');
    if (l.sim.electrical) known(l.sim.electrical, 'electrical');
    if (!l.net && !(l.sim.fans ?? []).length) out.push(W('sim', 'Simulaatiossa ei ole tulopuhallinta: paine ei nouse koskaan.', 'The simulation has no supply fan: pressure never rises.'));
  }
  if (l.net) out.push(...validateNet(l));
  const chIds = new Set<string>();
  for (const c of l.challenges) {
    if (c.blackoutAt !== undefined && !(l.lights ?? []).length) out.push(W(`challenge:${c.id}`, 'Sähkökatko ilman valoja: pimeys ei näy.', 'Blackout without lights: the darkness has nothing to show.'));
    if (chIds.has(c.id)) out.push(E(`challenge:${c.id}`, 'Haasteen tunniste toistuu.', 'Challenge ID repeats.'));
    chIds.add(c.id);
    out.push(...validateChallenge(l, c));
  }
  if (l.modes.length && !l.challenges.length) out.push(W('', 'Ei haasteita: vain vapaa peli on käytettävissä.', 'No challenges: only free play is available.'));
  return out;
}

/** Network checks: bad runs are errors, runs and ports that lead nowhere are warnings (they simply have no effect). */
export function validateNet(l: Layout): Issue[] {
  const out: Issue[] = [];
  const net = l.net; if (!net) return out;
  const ids = new Set<string>(); const portUse = new Map<string, string>();
  for (const e of net.edges) {
    if (ids.has(e.id)) out.push(E(e.id, `Yhteyden tunniste "${e.id}" toistuu.`, `Connection ID "${e.id}" repeats.`));
    ids.add(e.id);
    const f = edgeFault(l, e);
    if (f === 'missing') out.push(E(e.id, `Yhteys ${e.id} viittaa puuttuvaan porttiin tai liitokseen.`, `Connection ${e.id} refers to a missing port or junction.`));
    else if (f === 'medium') out.push(E(e.id, `Yhteys ${e.id} yhdistää eri väliaineet (kanava, vesi ja viemäri eivät yhdisty).`, `Connection ${e.id} joins different media (duct, water and sewer cannot join).`));
    else if (f === 'self') out.push(E(e.id, `Yhteys ${e.id} alkaa ja päättyy samaan paikkaan.`, `Connection ${e.id} starts and ends at the same place.`));
    else if (f === 'dangling') out.push(W(e.id, `Yhteys ${e.id} päättyy avoimeen päähän: se ei vaikuta mihinkään.`, `Connection ${e.id} ends in an open end: it has no effect.`));
    for (const ep of [e.a, e.b]) if (isPortEnd(ep)) {
      const k = `${ep.c}.${ep.p}`;
      if (portUse.has(k)) out.push(E(e.id, `Portilla ${k} on kaksi yhteyttä (${portUse.get(k)} ja ${e.id}). Haaroita liitoksella.`, `Port ${k} has two connections (${portUse.get(k)} and ${e.id}). Branch with a junction.`));
      portUse.set(k, e.id);
    }
    if (isFreeEnd(e.a) && isFreeEnd(e.b)) out.push(W(e.id, `Yhteys ${e.id} ei kiinnity mihinkään.`, `Connection ${e.id} is attached to nothing.`));
  }
  const jids = new Set<string>();
  for (const j of net.junctions) {
    if (jids.has(j.id) || ids.has(j.id)) out.push(E(j.id, `Liitoksen tunniste "${j.id}" toistuu.`, `Junction ID "${j.id}" repeats.`));
    jids.add(j.id);
    const n = net.edges.filter((e) => ('j' in e.a && e.a.j === j.id) || ('j' in e.b && e.b.j === j.id)).length;
    if (n < 2) out.push(W(j.id, `Liitoksessa ${j.id} on vain ${n} yhteyttä.`, `Junction ${j.id} has only ${n} connection(s).`));
  }
  for (const c of l.controls) {
    const spec = CONTROL_KINDS[c.kind];
    if (c.closable && (!closableKind(c.kind) || c.states.map((x) => x.id).join() !== 'auto,closed')) out.push(E(c.id, `${c.id}: suljettava laite tarvitsee tilat auto ja closed.`, `${c.id}: a closable device needs the states auto and closed.`));
    if (isDevice(c.kind)) for (const p of paramIssues(paramsOf(c))) out.push(E(c.id, `${c.id}: ${p.fi}`, `${c.id}: ${p.en}`));
    if (c.unresolved) out.push(W(c.id, `${c.id}: seinäkiinnitys on ratkaisematta.`, `${c.id}: wall anchor is unresolved.`));
    const ports = portsFor(c);
    if (isWallDevKind(c.kind) && connOf(c) === 'wall') {
      // A standalone wall device needs a wall, not a duct. It never gets a dangling-port warning.
      if (!c.anchor) out.push(E(c.id, `${c.id}: seinälaite tarvitsee seinän. Aseta se seinälle tai valitse kanavaliitäntä.`, `${c.id}: a wall device needs a wall. Place it on a wall or choose a duct connection.`));
      else {
        const w = wallInfo(l, c);
        if (w.problem === 'ambiguous') out.push(W(c.id, `${c.id}: seinän kaksi puolta ovat epäselvät. Siirrä laite pois seinien risteyksestä, korjaa päällekkäiset huoneet tai valitse puolet käsin.`, `${c.id}: the two sides of the wall are ambiguous. Move the device away from where walls meet, fix overlapping rooms or choose the sides by hand.`));
        else if (w.problem === 'same-space') out.push(W(c.id, `${c.id}: seinän molemmin puolin on sama tila. Laite ei yhdistä mitään. Siirrä se kahden tilan väliselle seinälle tai jaa huone seinästä seinään ulottuvalla väliseinällä.`, `${c.id}: the same space lies on both sides of the wall. The device connects nothing. Move it to a wall between two spaces, or divide the room with a wall that reaches from side to side.`));
      }
    }
    if (ports.length && spec.equipment && !ports.some((p) => edgeAtPort(l, c.id, p.id))) out.push(W(c.id, `${c.id} ei ole liitetty mihinkään: se ei vaikuta simulaatioon.`, `${c.id} is not connected to anything: it does not affect the simulation.`));
  }
  // One cabinet opens one line.
  const byCab = new Map<string, string[]>();
  for (const ln of l.lines ?? []) if (ln.cabinet) byCab.set(ln.cabinet, [...(byCab.get(ln.cabinet) ?? []), ln.id]);
  for (const [cab, lines] of byCab) if (lines.length > 1) out.push(E(cab, `Linjakaapilla ${cab} on ${lines.length} linjaa (${lines.join(', ')}). Yksi kaappi avaa yhden linjan.`, `Cabinet ${cab} has ${lines.length} lines (${lines.join(', ')}). One cabinet opens one line.`));
  for (const ln of l.lines ?? []) if (!ln.cabinet) out.push(E(`line:${ln.id}`, `Linjalle ${ln.id} ei ole valittu kaappia.`, `Line ${ln.id} has no cabinet assigned.`));
  for (const c of l.controls) if (isInertKind(c.kind) && !byCab.has(c.id)) out.push(E(c.id, `Linjakaappi ${c.id} ei avaa mitään linjaa: valitse sille linja.`, `Line cabinet ${c.id} opens no line: assign it a line.`));
  return out;
}
