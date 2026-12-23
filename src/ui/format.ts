/** Pure helpers for the v1.8 readouts: numbers, simulated time and chart axes. No React. */
import { fmtNum } from '../engine/plan';
import type { Lang } from '../engine/types';

export const L = (lang: Lang, fi: string, en: string): string => (lang === 'fi' ? fi : en);

/** Elapsed simulated time as m:ss, or h:mm:ss from one hour on. */
export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}
/** A number that may be missing (empty room, no air model). */
export const fmtOpt = (v: number | null | undefined, lang: Lang, digits = 1): string => (v === null || v === undefined || !Number.isFinite(v) ? '–' : fmtNum(v, lang, digits));
export const fmtPpm = (v: number | null | undefined, lang: Lang): string => (v === null || v === undefined || !Number.isFinite(v) ? '–' : fmtNum(Math.round(v), lang, 0));

export interface Axis { lo: number; hi: number; ticks: number[]; /** Decimals the tick labels need. */ digits: number }
/**
 * A readable axis around the values. Works for no values, one value and constant values: the result is always finite and
 * `hi > lo`. `least` is the smallest span worth showing, so noise is not blown up to the full height.
 */
export function niceAxis(min: number, max: number, least = 1): Axis {
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 0; }
  if (max < min) [min, max] = [max, min];
  const span = max - min;
  if (span < least) { const mid = (min + max) / 2; min = mid - least / 2; max = mid + least / 2; }
  const raw = (max - min) / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = ([1, 2, 5, 10].find((k) => k * mag >= raw - 1e-12) ?? 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks: number[] = [];
  for (let i = 0; i <= Math.round((hi - lo) / step); i++) ticks.push(Number((lo + i * step).toFixed(digits)) + 0);
  return { lo, hi, ticks, digits };
}

/** Direction of the latest values: the present one against the one about a tenth of the record back. */
export function seriesTrend(points: { t: number; v: number }[], now: number, threshold: number): -1 | 0 | 1 {
  if (!points.length) return 0;
  const last = points[points.length - 1].t, back = Math.max(10, (last - points[0].t) / 10);
  let ref = points[0];
  for (const p of points) { if (p.t > last - back) break; ref = p; }
  const d = now - ref.v;
  return Math.abs(d) <= threshold ? 0 : d > 0 ? 1 : -1;
}
