import type { IsoDate } from '../model';
import { addMonths, daysBetween, MONTH_NAMES } from '../metrics/dates';

/**
 * The geometry of the Strength hill: scales, ticks, the smoothed line and the
 * strata cut into the ground beneath it. Pure numbers and path strings, so the
 * chart can be tested; `progress/HillChart.svelte` only paints them.
 *
 * Units are the drawing's own (viewBox 0 0 358 214), which the card scales.
 */

export const CHART = {
  width: 358,
  height: 214,
  /** The plot: from the card's edge to the room the right-hand figures need. */
  left: 0,
  right: 304,
  /** The highest tick; above it, room for the stone. */
  top: 24,
  /** The lowest tick, above the baseline, so the lowest day still stands on some ground. */
  floor: 158,
  bottom: 188,
  /** Figures at the right are right-aligned here, clear of the stone on the last day. */
  labelX: 346,
  /** The baseline of the month names, under the hill. */
  monthY: 206,
} as const;

/** The names of the first months are left out where the card's edge would cut them. */
const MONTH_MARGIN = 16;

/** How far below the line each incised stratum runs. */
export const STRATA_OFFSETS = [13, 27] as const;

export interface Point {
  x: number;
  y: number;
}

export function scaleLinear(
  d0: number,
  d1: number,
  r0: number,
  r1: number,
): (value: number) => number {
  // A collapsed domain (one point, a flat line) sits in the middle rather than dividing by zero.
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/** Steps a lifter would read off a plate: 1, 2, 2.5, 5, 10, and so on. */
const STEPS = [1, 2, 2.5, 5, 10];

/**
 * Round figures covering [min, max], about `count` of them (never more than one
 * extra). The first is at or below `min` and the last at or above `max`, so the
 * line never leaves the plot. A flat series gets a step either side to stand in.
 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  const build = (step: number) => {
    let lo = Math.floor(min / step + 1e-9) * step;
    let hi = Math.ceil(max / step - 1e-9) * step;
    if (lo === hi) {
      lo -= step;
      hi += step;
    }
    const ticks: number[] = [];
    for (let t = lo; t <= hi + step / 1e6; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
    return ticks;
  };
  if (max === min) return build(Math.abs(min) >= 50 ? 2.5 : 1);

  const base = 10 ** Math.floor(Math.log10((max - min) / count));
  for (let magnitude = base; ; magnitude *= 10) {
    for (const step of STEPS.map((s) => s * magnitude)) {
      const ticks = build(step);
      if (ticks.length <= count + 1) return ticks;
    }
  }
}

/** The vertical scale for a set of values: its ticks and where a value lands. */
export function valueScale(values: readonly number[]): {
  ticks: number[];
  y: (v: number) => number;
} {
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 3);
  return { ticks, y: scaleLinear(ticks[0], ticks[ticks.length - 1], CHART.floor, CHART.top) };
}

/**
 * The horizontal scale: days across the plot, so a gap in training shows as a
 * gap. A range of no length puts everything in the middle.
 */
export function dateScale(from: IsoDate, to: IsoDate): (date: IsoDate) => number {
  const days = daysBetween(from, to);
  const x = scaleLinear(0, days, CHART.left, CHART.right);
  return (date) => x(daysBetween(from, date));
}

/**
 * A smooth line through the points that never overshoots them: a monotone
 * cubic (Fritsch and Carlson), so a strong day is a peak and not a bulge that
 * climbs past the number. Points must run left to right.
 */
export function monotonePath(points: readonly Point[]): string {
  const n = points.length;
  if (n === 0) return '';
  const f = (v: number) => Math.round(v * 100) / 100;
  const start = `M${f(points[0].x)},${f(points[0].y)}`;
  if (n === 1) return start;
  if (n === 2) return `${start} L${f(points[1].x)},${f(points[1].y)}`;

  const dx = points.slice(1).map((p, i) => p.x - points[i].x);
  const slope = points.slice(1).map((p, i) => (dx[i] === 0 ? 0 : (p.y - points[i].y) / dx[i]));
  const tangent = new Array<number>(n);
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    // A turning point is flat; elsewhere the mean of the two slopes, harmonically.
    tangent[i] =
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) /
          ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]);
  }
  let d = start;
  for (let i = 0; i < n - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const h = dx[i] / 3;
    d += ` C${f(a.x + h)},${f(a.y + tangent[i] * h)} ${f(b.x - h)},${f(b.y - tangent[i + 1] * h)} ${f(b.x)},${f(b.y)}`;
  }
  return d;
}

/** The least room, across the plot, between two peaks that can still be told apart. */
const PEAK_ROOM = 7;

/**
 * The points the line runs through: all of them while there is room, else the
 * highest in each stretch of `room`. Years of heavy and light days drawn one by
 * one are a thicket; their peaks are the hill. The first and the last always
 * stay, since the hill begins at one and the stone rests on the other.
 */
export function ridgeOf(points: readonly Point[], room = PEAK_ROOM): Point[] {
  const n = points.length;
  if (n < 3 || (points[n - 1].x - points[0].x) / (n - 1) >= room) return [...points];
  const peaks = new Map<number, Point>();
  for (const p of points.slice(1, -1)) {
    const at = Math.floor((p.x - points[0].x) / room);
    const held = peaks.get(at);
    if (!held || p.y < held.y) peaks.set(at, p);
  }
  return [points[0], ...peaks.values(), points[n - 1]];
}

/**
 * The record days as marks. One the thinned line passes by keeps its mark, at
 * its own height in the ground: every record is there, and those at a peak lead.
 */
export function recordSpots(
  points: readonly Point[],
  isRecord: (index: number) => boolean,
  ridge: readonly Point[],
): (Point & { onRidge: boolean })[] {
  const peaks = new Set(ridge);
  return points.flatMap((p, i) => (isRecord(i) ? [{ ...p, onRidge: peaks.has(p) }] : []));
}

/** The ground under the line, down to the baseline. */
export function areaPath(points: readonly Point[], baseline: number = CHART.bottom): string {
  if (points.length < 2) return '';
  const first = points[0];
  const last = points[points.length - 1];
  return `${monotonePath(points)} L${last.x},${baseline} L${first.x},${baseline} Z`;
}

/** The line repeated lower down, once per offset: the strata, clipped to the area by the caller. */
export function strataPaths(
  points: readonly Point[],
  offsets: readonly number[] = STRATA_OFFSETS,
): string[] {
  if (points.length < 2) return [];
  return offsets.map((dy) => monotonePath(points.map((p) => ({ x: p.x, y: p.y + dy }))));
}

/**
 * Many dots as one path: moves of no length, which round caps draw as dots. A
 * lift trained for years has thousands of sets, too many for an element each.
 */
export function dotsPath(points: readonly Point[]): string {
  const f = (v: number) => Math.round(v * 10) / 10;
  return points.map((p) => `M${f(p.x)},${f(p.y)}h0`).join('');
}

/**
 * The index of the day nearest `x` across the plot, whatever the height: a
 * touch picks a day, never one of its sets. -1 when there are none; ties go left.
 */
export function nearestDay(xs: readonly number[], x: number): number {
  let best = -1;
  let gap = Infinity;
  xs.forEach((dayX, i) => {
    const dx = Math.abs(dayX - x);
    if (dx < gap) {
      best = i;
      gap = dx;
    }
  });
  return best;
}

/**
 * Where a key leaves the selected day (null for none) among `count` days, as
 * `{ day }`; undefined for a key the chart does not use. The arrows start from
 * the nearest end when nothing is selected, and stop at the ends.
 */
export function stepDay(
  current: number | null,
  key: string,
  count: number,
): { day: number | null } | undefined {
  if (key === 'Escape') return { day: null };
  if (count === 0) return undefined;
  const last = count - 1;
  if (key === 'Home') return { day: 0 };
  if (key === 'End') return { day: last };
  const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  if (step === 0) return undefined;
  const from = current ?? (step > 0 ? -1 : count);
  return { day: Math.min(last, Math.max(0, from + step)) };
}

/** Where a pointer at `clientX` falls in the drawing's own units. */
export function toChartX(clientX: number, boxLeft: number, boxWidth: number): number {
  return boxWidth === 0 ? 0 : ((clientX - boxLeft) / boxWidth) * CHART.width;
}

const SHORT_MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));

export interface MonthMark {
  x: number;
  /** "Apr" */
  label: string;
  /** January also names the year, so a long range stays legible. */
  year: number | null;
}

/**
 * The first of each month inside [from, to]: where a month name goes. Over
 * more than a year the names would crowd, so every `step`th month is kept,
 * chosen so no more than `max` show.
 */
export function monthMarks(from: IsoDate, to: IsoDate, max = 7): MonthMark[] {
  const x = dateScale(from, to);
  const firsts: IsoDate[] = [];
  const [fy, fm] = from.split('-').map(Number);
  let cursor: IsoDate = `${fy}-${String(fm).padStart(2, '0')}-01`;
  if (cursor < from) cursor = addMonths(cursor, 1);
  for (; cursor <= to; cursor = addMonths(cursor, 1)) firsts.push(cursor);
  const step = Math.max(1, Math.ceil(firsts.length / max));
  return firsts
    .filter((_, i) => i % step === 0)
    .map((date) => {
      const [y, m] = date.split('-').map(Number);
      return { x: x(date), label: SHORT_MONTHS[m - 1], year: m === 1 ? y : null };
    })
    .filter((m) => m.x >= CHART.left + MONTH_MARGIN);
}
