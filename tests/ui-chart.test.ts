import { describe, expect, it } from 'vitest';
import {
  areaPath,
  CHART,
  dateScale,
  dotsPath,
  monotonePath,
  monthMarks,
  nearestDay,
  recordSpots,
  niceTicks,
  ridgeOf,
  scaleLinear,
  stepDay,
  strataPaths,
  STRATA_OFFSETS,
  toChartX,
  valueScale,
} from '../src/ui/chart';

describe('scaleLinear', () => {
  it('maps the domain onto the range, inverted when asked', () => {
    expect(scaleLinear(0, 10, 0, 100)(5)).toBe(50);
    expect(scaleLinear(100, 200, 176, 14)(200)).toBe(14);
  });

  it('puts a collapsed domain in the middle', () => {
    expect(scaleLinear(5, 5, 0, 100)(5)).toBe(50);
  });
});

describe('niceTicks', () => {
  it('rounds to figures a lifter reads off a plate, covering the data', () => {
    expect(niceTicks(148, 163)).toEqual([145, 150, 155, 160, 165]);
    expect(niceTicks(102.5, 140, 4)).toEqual([100, 110, 120, 130, 140]);
  });

  it('gives a flat series a step either side', () => {
    expect(niceTicks(100, 100)).toEqual([97.5, 100, 102.5]);
  });

  it('never leaves the data outside its first and last tick', () => {
    for (const [min, max] of [
      [60, 61],
      [87.3, 91.9],
      [0.4, 3.2],
      [180, 400],
    ]) {
      const t = niceTicks(min, max);
      expect(t[0]).toBeLessThanOrEqual(min);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('is empty for what is not a number', () => {
    expect(niceTicks(NaN, 3)).toEqual([]);
  });
});

describe('valueScale', () => {
  it('puts the lowest tick on the floor, over the baseline, and the highest on the top', () => {
    const { ticks, y } = valueScale([148, 163]);
    expect(y(ticks[0])).toBe(CHART.floor);
    expect(CHART.floor).toBeLessThan(CHART.bottom);
    expect(y(ticks[ticks.length - 1])).toBe(CHART.top);
  });
});

describe('dateScale', () => {
  it('runs by days, so a gap in training shows', () => {
    const x = dateScale('2026-04-01', '2026-04-11');
    expect(x('2026-04-01')).toBe(CHART.left);
    expect(x('2026-04-11')).toBe(CHART.right);
    expect(x('2026-04-02')).toBeCloseTo(CHART.left + (CHART.right - CHART.left) / 10);
  });

  it('centres a range of no length', () => {
    expect(dateScale('2026-04-01', '2026-04-01')('2026-04-01')).toBe(
      (CHART.left + CHART.right) / 2,
    );
  });
});

describe('monotonePath', () => {
  it('is empty, a move, or a line for fewer than three points', () => {
    expect(monotonePath([])).toBe('');
    expect(monotonePath([{ x: 1, y: 2 }])).toBe('M1,2');
    expect(
      monotonePath([
        { x: 1, y: 2 },
        { x: 5, y: 6 },
      ]),
    ).toBe('M1,2 L5,6');
  });

  it('passes through every point', () => {
    const d = monotonePath([
      { x: 0, y: 10 },
      { x: 10, y: 4 },
      { x: 20, y: 8 },
    ]);
    expect(d.startsWith('M0,10 C')).toBe(true);
    expect(d).toContain(' 10,4 C');
    expect(d.endsWith(' 20,8')).toBe(true);
  });

  it('never overshoots: every control point stays inside the data', () => {
    const pts = [
      { x: 0, y: 100 },
      { x: 10, y: 20 },
      { x: 20, y: 22 },
      { x: 30, y: 100 },
    ];
    const nums = [...monotonePath(pts).matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });

  it('is flat across a turning point', () => {
    const d = monotonePath([
      { x: 0, y: 10 },
      { x: 10, y: 0 },
      { x: 20, y: 10 },
    ]);
    expect(d).toMatch(/,0 10,0 C/);
  });
});

describe('ridgeOf', () => {
  it('keeps every point while there is room for them', () => {
    const wide = [0, 10, 20, 30].map((x) => ({ x, y: x }));
    expect(ridgeOf(wide)).toEqual(wide);
  });

  it('keeps the peaks of a crowd, and its two ends', () => {
    // Heavy and light by turns, two units apart: the light days are not the hill.
    const crowd = Array.from({ length: 101 }, (_, i) => ({ x: i * 2, y: i % 2 ? 50 : 90 }));
    const ridge = ridgeOf(crowd);
    expect(ridge[0]).toBe(crowd[0]);
    expect(ridge.at(-1)).toBe(crowd[100]);
    expect(ridge.length).toBeLessThan(35);
    expect(ridge.slice(1, -1).every((p) => p.y === 50)).toBe(true);
  });
});

describe('areaPath and strata', () => {
  const pts = [
    { x: 8, y: 100 },
    { x: 100, y: 60 },
    { x: 200, y: 50 },
  ];

  it('closes the line down to the baseline', () => {
    expect(areaPath(pts)).toMatch(/L200,188 L8,188 Z$/);
    expect(areaPath([pts[0]])).toBe('');
  });

  it('repeats the line lower down, once for each stratum', () => {
    const strata = strataPaths(pts);
    expect(strata).toHaveLength(STRATA_OFFSETS.length);
    expect(strata[0]).toBe(monotonePath(pts.map((p) => ({ ...p, y: p.y + STRATA_OFFSETS[0] }))));
    expect(strataPaths([pts[0]])).toEqual([]);
  });
});

describe('recordSpots', () => {
  it('keeps every record, those the thinned line passes by apart', () => {
    const days = Array.from({ length: 60 }, (_, i) => ({ x: i * 2, y: 100 - (i % 5) }));
    const ridge = ridgeOf(days);
    const spots = recordSpots(days, (i) => i < 10, ridge);
    expect(spots).toHaveLength(10);
    expect(spots.filter((s) => s.onRidge).length).toBeGreaterThan(0);
    expect(spots.filter((s) => !s.onRidge).length).toBeGreaterThan(0);
  });
});

describe('dotsPath', () => {
  it('writes every dot into one path', () => {
    expect(
      dotsPath([
        { x: 1.04, y: 2 },
        { x: 3, y: 4.56 },
      ]),
    ).toBe('M1,2h0M3,4.6h0');
    expect(dotsPath([])).toBe('');
  });
});

describe('nearestDay', () => {
  it('finds the closest x, the left one on a tie', () => {
    const xs = [10, 50, 90];
    expect(nearestDay(xs, 60)).toBe(1);
    expect(nearestDay(xs, 70)).toBe(1);
    expect(nearestDay(xs, 71)).toBe(2);
    expect(nearestDay(xs, -40)).toBe(0);
    expect(nearestDay([], 5)).toBe(-1);
  });
});

describe('stepDay', () => {
  it('steps a day at a time and stops at the ends', () => {
    expect(stepDay(2, 'ArrowRight', 5)).toEqual({ day: 3 });
    expect(stepDay(2, 'ArrowLeft', 5)).toEqual({ day: 1 });
    expect(stepDay(4, 'ArrowRight', 5)).toEqual({ day: 4 });
    expect(stepDay(0, 'ArrowLeft', 5)).toEqual({ day: 0 });
  });

  it('starts from the near end when no day is picked', () => {
    expect(stepDay(null, 'ArrowRight', 5)).toEqual({ day: 0 });
    expect(stepDay(null, 'ArrowLeft', 5)).toEqual({ day: 4 });
  });

  it('jumps to the ends and lets go on Escape', () => {
    expect(stepDay(2, 'Home', 5)).toEqual({ day: 0 });
    expect(stepDay(2, 'End', 5)).toEqual({ day: 4 });
    expect(stepDay(2, 'Escape', 5)).toEqual({ day: null });
  });

  it('leaves other keys, and an empty chart, alone', () => {
    expect(stepDay(2, 'a', 5)).toBeUndefined();
    expect(stepDay(null, 'ArrowRight', 0)).toBeUndefined();
    expect(stepDay(null, 'Escape', 0)).toEqual({ day: null });
  });
});

describe('toChartX', () => {
  it('turns a pointer position into the drawing own units', () => {
    expect(toChartX(200, 100, CHART.width)).toBe(100);
    expect(toChartX(300, 0, 2 * CHART.width)).toBeCloseTo(150);
    expect(toChartX(5, 0, 0)).toBe(0);
  });
});

describe('monthMarks', () => {
  it('marks the first of each month inside the range', () => {
    const marks = monthMarks('2026-04-10', '2026-10-05');
    expect(marks.map((m) => m.label)).toEqual(['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    expect(marks[0].x).toBeGreaterThan(CHART.left);
  });

  it('thins a long range and names the year at January', () => {
    const marks = monthMarks('2023-10-01', '2026-10-05', 40).filter((m) => m.label === 'Jan');
    expect(marks.map((m) => m.year)).toEqual([2024, 2025, 2026]);
    expect(monthMarks('2023-10-01', '2026-10-05').length).toBeLessThanOrEqual(7);
  });

  it('leaves out a month the edge of the card would cut', () => {
    expect(monthMarks('2026-04-01', '2026-10-05')[0].label).toBe('May');
  });

  it('has none inside a range shorter than a month with no first in it', () => {
    expect(monthMarks('2026-04-10', '2026-04-20')).toEqual([]);
  });
});
