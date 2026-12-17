// Click-and-drag drawing of ducts, water pipes and sewers in the editor.
//
// Two ways to draw, both ending in exactly one undoable commit:
//   drag:  press on a free port (or on an existing run of the same medium), drag, release on another port.
//   click: press and release without moving, click waypoints, click a port to finish (Enter / Valmis ends the run in
//          open air, Esc cancels, Backspace removes the last waypoint).
// Snapping is in screen pixels, so it does not depend on the zoom level.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Endpoint, Layout, Medium } from '../engine/types';
import { addEdge, canJoin, splitEdge, targetsOf } from '../engine/netOps';
import type { Why } from '../engine/netOps';
import { endpointPos, nearestOnEdges, pathD, route } from '../engine/netgeo';
import type { Pt } from '../engine/netgeo';
import { MEDIUM_COLOR } from '../render/NetLayer';
import { INK } from '../render/palette';

export const SNAP_PX = 14;
const BAD = '#B4452F';

type Src = { kind: 'end'; end: Endpoint; pos: Pt & { dir?: number; medium?: Medium } } | { kind: 'edge'; edge: string; seg: number; q: Pt } | { kind: 'free'; pos: Pt };
interface Wire { medium: Medium; src: Src; vias: Pt[]; mode: 'drag' | 'click'; pid: number; downPx: Pt; moved: boolean; cur: Pt }
export type Hit =
  | { kind: 'port'; end: Endpoint; pos: Pt & { dir?: number; medium?: Medium }; why: Why; label: string }
  | { kind: 'edge'; edge: string; seg: number; q: Pt; why: Why }
  | null;

const WHY_TEXT: Record<Exclude<Why, 'ok'>, [string, string]> = {
  medium: ['Eri väliaine: kanava, vesiputki ja viemäri eivät yhdisty keskenään.', 'Different medium: ducts, water pipes and sewers cannot join each other.'],
  taken: ['Portilla on jo yhteys. Haaroita liitoksella (vedä olemassa olevasta linjasta).', 'This port already has a connection. Branch with a junction (drag from an existing run).'],
  missing: ['Kohdetta ei löydy.', 'Target not found.'],
  same: ['Linja ei voi alkaa ja päättyä samaan porttiin.', 'A run cannot start and end at the same port.'],
  limit: ['Verkon koko on rajalla.', 'The network is at its size limit.'],
};
export const whyText = (w: Why, lang: 'fi' | 'en') => (w === 'ok' ? '' : WHY_TEXT[w][lang === 'fi' ? 0 : 1]);

interface Opts {
  medium: Medium | null; draft: Layout; commit: (l: Layout) => void; z: number; grid: boolean; lang: 'fi' | 'en';
  say: (kind: 'ok' | 'err', text: string) => void; onDone: (edgeId: string) => void;
}

export function useWiring(o: Opts) {
  const { medium, draft, commit, z, grid, lang, say, onDone } = o;
  const [wire, setWire] = useState<Wire | null>(null);
  const wref = useRef<Wire | null>(null);
  const [hover, setHover] = useState<Hit>(null);
  const t = (fi: string, en: string) => (lang === 'fi' ? fi : en);
  const targets = useMemo(() => targetsOf(draft), [draft]);
  const set = (w: Wire | null) => { wref.current = w; setWire(w); };

  const snapGrid = (p: Pt): Pt => (grid ? { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 } : { x: Math.round(p.x), y: Math.round(p.y) });

  /** What is under the cursor for this medium: nearest port or junction within SNAP_PX, else a run of the same medium. */
  const hit = useCallback((p: Pt, m: Medium): Hit => {
    const r = SNAP_PX / z;
    let best: (typeof targets)[number] | null = null; let bd = r;
    for (const tg of targets) { const d = Math.hypot(tg.x - p.x, tg.y - p.y); if (d <= bd) { bd = d; best = tg; } }
    if (best) {
      const why = canJoin(draft, best.end, m);
      const pos0 = endpointPos(draft, best.end);
      // Junctions have no direction, so no exit stub is routed for them.
      const pos = pos0 && !('j' in best.end) ? pos0 : { x: best.x, y: best.y };
      return { kind: 'port', end: best.end, pos, why, label: best.label };
    }
    const on = nearestOnEdges(draft, p, m, 10 / z);
    if (on) return { kind: 'edge', edge: on.edge.id, seg: on.seg, q: on.q, why: 'ok' };
    return null;
  }, [draft, targets, z]);

  const startFor = (h: Hit, p: Pt): Src | null => {
    if (h?.kind === 'port') return h.why === 'ok' ? { kind: 'end', end: h.end, pos: h.pos } : null;
    if (h?.kind === 'edge') return { kind: 'edge', edge: h.edge, seg: h.seg, q: h.q };
    return { kind: 'free', pos: snapGrid(p) };
  };
  const srcPos = (s: Src): Pt & { dir?: number; medium?: Medium } => (s.kind === 'end' ? s.pos : s.kind === 'edge' ? s.q : s.pos);

  const cancel = useCallback(() => { set(null); setHover(null); }, []);

  /** Finish the run. `to` is the hit under the cursor (null: end in open air at `p`). One commit, one undo step. */
  const finish = (w: Wire, to: Hit, p: Pt) => {
    if (to?.kind === 'port' && to.why !== 'ok') { say('err', whyText(to.why, lang)); return false; }
    let base = draft; let a: Endpoint; let b: Endpoint;
    const edgeSplit = new Set<string>();
    const resolve = (s: Src | Hit): Endpoint | null => {
      if (!s) return null;
      if ('end' in s) return s.end;
      if (s.kind === 'edge') {
        if (edgeSplit.has(s.edge)) return null;
        const r = splitEdge(base, s.edge, s.seg, s.q);
        if (!r) return null;
        edgeSplit.add(s.edge); base = r.layout; return { j: r.junction };
      }
      return null;
    };
    const sp = srcPos(w.src);
    const a0 = w.src.kind === 'free' ? ({ x: sp.x, y: sp.y } as Endpoint) : resolve(w.src);
    if (!a0) { say('err', t('Linjaa ei voitu aloittaa tästä.', 'Cannot start a run here.')); return false; }
    a = a0;
    const free = snapGrid(p);
    const bPos: (Pt & { dir?: number; medium?: Medium }) | null = to?.kind === 'port' ? to.pos : to?.kind === 'edge' ? to.q : free;
    let b0: Endpoint | null = null;
    if (to?.kind === 'port') b0 = to.end; else if (to?.kind === 'edge') b0 = resolve(to);
    b = b0 ?? ({ x: bPos.x, y: bPos.y } as Endpoint);
    if (Math.hypot(bPos.x - sp.x, bPos.y - sp.y) < 4 && !w.vias.length) return false;
    // A run that starts in open air and ends in open air has no use; one end must attach to something.
    if ('x' in a && 'x' in b) { say('err', t('Aloita tai päätä linja laitteen porttiin tai toiseen linjaan.', 'Start or end the run at a port or another run.')); return false; }
    const bends = route(sp as never, 'dir' in bPos || b0 ? (bPos as never) : (bPos as never), w.vias);
    const r = addEdge(base, w.medium, a, b, bends);
    if ('error' in r) { say('err', whyText(r.error, lang)); return false; }
    commit(r.layout);
    onDone(r.id);
    return true;
  };

  const down = (p: Pt, pid: number, px: Pt): boolean => {
    if (!medium) return false;
    const w = wref.current;
    const h = hit(p, medium);
    if (w) {
      // click mode: a click on a port ends the run, anywhere else adds a waypoint
      if (h?.kind === 'port') { if (finish(w, h, p)) set(null); return true; }
      if (h?.kind === 'edge') { if (finish(w, h, p)) set(null); return true; }
      set({ ...w, vias: [...w.vias, snapGrid(p)], pid, downPx: px, moved: false });
      return true;
    }
    const s = startFor(h, p);
    if (!s) { if (h?.kind === 'port') say('err', whyText(h.why, lang)); return true; }
    set({ medium, src: s, vias: [], mode: 'drag', pid, downPx: px, moved: false, cur: snapGrid(p) });
    return true;
  };

  const move = (p: Pt, px: Pt) => {
    if (!medium) { setHover(null); return; }
    const w = wref.current;
    const h = hit(p, medium);
    setHover(h);
    if (!w) return;
    const dpx = Math.hypot(px.x - w.downPx.x, px.y - w.downPx.y);
    set({ ...w, cur: h?.kind === 'port' ? h.pos : h?.kind === 'edge' ? h.q : snapGrid(p), moved: w.moved || dpx > 6 });
  };

  const up = (p: Pt, pid: number): boolean => {
    const w = wref.current;
    if (!w || w.pid !== pid || w.mode !== 'drag') return false;
    if (!w.moved) { set({ ...w, mode: 'click', moved: false }); return true; }
    const h = medium ? hit(p, medium) : null;
    if (h?.kind === 'port' && h.why !== 'ok') { say('err', whyText(h.why, lang)); set(null); return true; }
    finish(w, h, p);
    set(null);
    return true;
  };

  const finishOpen = () => { const w = wref.current; if (!w) return; if (finish(w, null, w.cur)) set(null); };
  const undoWaypoint = () => { const w = wref.current; if (w?.vias.length) set({ ...w, vias: w.vias.slice(0, -1) }); else if (w) set(null); };

  /** Keyboard while a run is in progress. Returns true when the key was used. */
  const key = (e: KeyboardEvent): boolean => {
    if (!wref.current) return false;
    if (e.key === 'Escape') { cancel(); return true; }
    if (e.key === 'Backspace') { undoWaypoint(); return true; }
    if (e.key === 'Enter') { finishOpen(); return true; }
    return false;
  };

  const preview = useMemo(() => {
    if (!wire) return null;
    const sp = srcPos(wire.src);
    const via = [...wire.vias];
    const end = hover?.kind === 'port' && hover.why === 'ok' ? hover.pos : wire.cur;
    const bends = route(sp as never, end as never, via);
    return [{ x: sp.x, y: sp.y }, ...bends, { x: end.x, y: end.y }];
  }, [wire, hover]);

  const col = medium ? MEDIUM_COLOR[medium] : '#ccc';
  const overlay: ReactNode = medium ? (
    <g data-layer="wiring" style={{ pointerEvents: 'none' }}>
      {/* compatible, free ports are highlighted; incompatible ones are marked with a cross when hovered */}
      {targets.filter((tg) => tg.medium === medium && (tg.free || 'j' in tg.end)).map((tg) => (
        <circle key={tg.label} data-wire-port={tg.label} cx={tg.x} cy={tg.y} r={(wire ? 6 : 5) / z} fill="rgba(217,154,54,.28)" stroke="#D99A36" strokeWidth={1.6 / z} />
      ))}
      {preview && (
        <g data-wire-preview="1">
          <path d={pathD(preview)} fill="none" stroke={INK} strokeWidth={(medium === 'air' ? 10 : 6.4) } strokeLinejoin="round" opacity={0.5} />
          <path d={pathD(preview)} fill="none" stroke={col} strokeWidth={medium === 'air' ? 7.6 : 4.4} strokeLinejoin="round" strokeDasharray={`${8} ${5}`} />
          {wire!.vias.map((v, i) => <circle key={i} cx={v.x} cy={v.y} r={4 / z} fill="#fff" stroke={INK} strokeWidth={1.4 / z} />)}
        </g>
      )}
      {hover?.kind === 'port' && hover.why === 'ok' && <circle cx={hover.pos.x} cy={hover.pos.y} r={9 / z} fill="none" stroke="#2f7d4f" strokeWidth={2.4 / z} data-wire-target="ok" />}
      {hover?.kind === 'port' && hover.why !== 'ok' && (
        <g transform={`translate(${hover.pos.x} ${hover.pos.y})`} data-wire-target="bad">
          <circle r={9 / z} fill="#FFF6E3" stroke={BAD} strokeWidth={1.8 / z} />
          <path d={`M${-4.5 / z} ${-4.5 / z}L${4.5 / z} ${4.5 / z}M${4.5 / z} ${-4.5 / z}L${-4.5 / z} ${4.5 / z}`} stroke={BAD} strokeWidth={2 / z} strokeLinecap="round" />
        </g>
      )}
      {hover?.kind === 'edge' && <circle cx={hover.q.x} cy={hover.q.y} r={6 / z} fill={col} stroke={INK} strokeWidth={1.6 / z} data-wire-target="junction" />}
    </g>
  ) : null;

  const barOpen = !!wire && wire.mode === 'click';
  const hoverMsg = hover?.kind === 'port' && hover.why !== 'ok' ? whyText(hover.why, lang) : '';
  return { wire, overlay, down, move, up, key, cancel, finishOpen, undoWaypoint, barOpen, hoverMsg, drawing: !!wire, hover };
}
