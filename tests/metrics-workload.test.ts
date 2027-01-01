import { describe, expect, it } from 'vitest';
import {
  askedSet,
  expected,
  ratioToUsual,
  trainingWeeks,
  workloadOf,
} from '../src/metrics/workload';
import { rpeFor } from '../src/metrics/rpe-chart';
import { setStressIndex } from '../src/metrics/stress';
import type { Exercise, PerformedSet, Session } from '../src/model';
import type { Target } from '../src/ui/template';

const squat: Exercise = {
  id: 'low_bar_squat',
  name: 'Low-Bar Squat',
  base_lift: 'squat',
  tier: 'comp',
  unilateral: false,
  load_type: 'external',
  default_unit: 'kg',
  muscles: { primary: ['quads'], aux: ['glutes'] },
};
const paused: Exercise = { ...squat, id: 'paused_squat', tier: 'high_spec' };
const plank: Exercise = {
  ...squat,
  id: 'plank',
  base_lift: null,
  tier: 'acc',
  load_type: 'none',
  muscles: { primary: ['abs'], aux: [] },
};

const target = (over: Partial<Target> = {}): Target => ({
  reps: [5, 5],
  rpe: [8, 8],
  load: { kind: 'weight', weight: { mode: 'rpe_driven' } },
  is_warmup: false,
  notes: null,
  ...over,
});
const max = (kg: number | null) => () => kg;

describe('what a range comes to', () => {
  it('is its middle, or the end it has', () => {
    expect(expected([3, 5])).toBe(4);
    expect(expected([5, null])).toBe(5);
    expect(expected([null, 8])).toBe(8);
    expect(expected([null, null])).toBeNull();
    expect(expected(null)).toBeNull();
  });
});

describe('the RPE a percentage implies', () => {
  it('reads the chart backwards', () => {
    expect(rpeFor(0.811, 5)).toBe(8);
    expect(rpeFor(1, 1)).toBe(10);
  });
  it('takes the nearest entry beyond the chart', () => {
    expect(rpeFor(1.05, 1)).toBe(10);
    expect(rpeFor(0.4, 3)).toBe(0);
    expect(rpeFor(0.6, 20)).toBe(rpeFor(0.6, 12));
  });
});

describe('a target as a set', () => {
  const pct = (at: number): Target['load'] => ({
    kind: 'weight',
    weight: { mode: 'pct_1rm', pct: [at, at], lift: 'squat' },
  });
  const kg = (at: number): Target['load'] => ({
    kind: 'weight',
    weight: { mode: 'absolute', kg: [at, at] },
  });

  it('keeps the RPE asked for over the one its weight implies', () => {
    expect(askedSet(target({ load: pct(0.9) }), squat, max(200)).rpe).toBe(8);
  });
  it('finds the RPE from a percentage, on any exercise', () => {
    const asked = target({ rpe: null, load: pct(0.811) });
    expect(askedSet(asked, squat, max(null)).rpe).toBe(8);
    expect(askedSet(asked, paused, max(null)).rpe).toBe(8);
  });
  it('finds it from kilograms only on the lift the max is of', () => {
    const asked = target({ rpe: null, load: kg(162) });
    expect(askedSet(asked, squat, max(200)).rpe).toBe(8);
    expect(askedSet(asked, squat, max(null)).rpe).toBeNull();
    expect(askedSet(asked, paused, max(200)).rpe).toBeNull();
  });
});

describe('the cost of some work', () => {
  const set = (exercise: Exercise, reps: number | null, rpe: number | null, is_warmup = false) => ({
    exercise,
    reps,
    rpe,
    is_warmup,
  });

  it('adds the stress of each set, by lift', () => {
    const load = workloadOf([set(squat, 5, 8), set(paused, 3, 7), set(plank, 10, 6)]);
    const one = (rpe: number, reps: number) => setStressIndex(rpe, reps)!;
    expect(load.si).toBeCloseTo(one(8, 5) + one(7, 3) + one(6, 10));
    expect(load.si).toBeCloseTo((load.peripheral + load.central) / 2);
    expect(load.byLift.get('squat')).toMatchObject({ sets: 2 });
    expect(load.byLift.get('squat')!.si).toBeCloseTo(one(8, 5) + one(7, 3));
    expect(load.byLift.get('none')!.sets).toBe(1);
    expect(load.byMuscle.get('quads')).toBe(2);
    expect(load.byMuscle.get('glutes')).toBe(1);
  });
  it('counts a set it cannot price, and says so', () => {
    const load = workloadOf([set(plank, null, null), set(squat, 5, 8)]);
    expect(load).toMatchObject({ sets: 2, unpriced: 1 });
    expect(load.byMuscle.get('abs')).toBe(1);
  });
  it('leaves warm-ups out', () => {
    const load = workloadOf([set(squat, 5, 3, true)]);
    expect(load).toMatchObject({ sets: 0, unpriced: 0, si: 0 });
    expect(load.byMuscle.size).toBe(0);
  });
});

describe('a week against the usual', () => {
  it('is over the mean of up to four weeks before', () => {
    expect(ratioToUsual(13, [10])).toBeCloseTo(1.3);
    expect(ratioToUsual(10, [100, 10, 10, 10, 10])).toBe(1);
    expect(ratioToUsual(10, [])).toBeNull();
    expect(ratioToUsual(10, [0, 0])).toBeNull();
  });

  const session = (date: string, sets: number, state: PerformedSet['state'] = 'done') =>
    ({
      date,
      id: date,
      started_at: null,
      exercises: [
        {
          exercise_id: squat.id,
          performed: Array.from({ length: sets }, () => ({
            state,
            is_warmup: false,
            reps: 5,
            rpe: 8,
          })),
        },
      ],
    }) as unknown as Session;

  it('starts at the first week trained and keeps a week off', () => {
    const weeks = trainingWeeks(
      [session('2026-03-03', 4), session('2026-03-17', 4), session('2026-03-19', 2)],
      [squat],
      '2026-03-20',
      8,
    );
    expect(weeks.map((w) => [w.from, w.load.sets])).toEqual([
      ['2026-03-02', 4],
      ['2026-03-09', 0],
      ['2026-03-16', 6],
    ]);
    expect(weeks.map((w) => w.ratio)).toEqual([null, 0, 3]);
  });
  it('reads the weeks before the first shown for what was usual then', () => {
    const weeks = trainingWeeks(
      [session('2026-03-03', 4), session('2026-03-10', 4)],
      [squat],
      '2026-03-10',
      1,
    );
    expect(weeks).toHaveLength(1);
    expect(weeks[0].ratio).toBe(1);
  });
  it('is one empty week when nothing was done', () => {
    const weeks = trainingWeeks([session('2026-03-03', 4, 'skipped')], [squat], '2026-03-20', 8);
    expect(weeks.map((w) => [w.from, w.load.sets, w.ratio])).toEqual([['2026-03-16', 0, null]]);
  });
});
