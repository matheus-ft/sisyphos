import { describe, expect, it } from 'vitest';
import type { Exercise, Interval, Template } from '../src/model';
import {
  acrossWeeks,
  canProgress,
  carryForward,
  defaultScheme,
  followingWeeks,
  looksDeloaded,
  nameInWeek,
  planWeeks,
  programWeeks,
  SAME,
  schemeKey,
  schemeUnit,
  targetsFor,
  type Scheme,
} from '../src/ui/progression';
import { rowFigures, targetRows, type Target } from '../src/ui/template';

const at = (n: number): Interval => [n, n];
const target = (over: Partial<Target> = {}): Target => ({
  reps: at(5),
  rpe: at(7),
  load: { kind: 'weight', weight: { mode: 'rpe_driven' } },
  is_warmup: false,
  notes: null,
  ...over,
});
const kg = (n: number): Target['load'] => ({
  kind: 'weight',
  weight: { mode: 'absolute', kg: at(n) },
});
const pct = (n: number): Target['load'] => ({
  kind: 'weight',
  weight: { mode: 'pct_1rm', pct: at(n), lift: 'squat' },
});
const times = (n: number, t: Target) => Array.from({ length: n }, () => t);
/** "1×1 @8, 4×5 70%" of some targets. */
const read = (targets: readonly Target[]) =>
  targetRows(targets).map(({ sets, target }) => {
    const f = rowFigures(target);
    return `${sets}×${f.reps} ${f.load}${f.rpe ? ` @${f.rpe}` : ''}`;
  });
const scheme = (over: Partial<Scheme>): Scheme => ({ ...SAME, ...over });
const build = (steps: number) => ({ kind: 'build', steps }) as const;

describe('the weeks ahead', () => {
  it('step on each building week, from where the last one was', () => {
    expect(planWeeks(['build', 'build', 'deload', 'repeat', 'build']).map((w) => w.steps)).toEqual([
      1, 2, 2, 2, 3,
    ]);
  });
});

describe('an exercise in a week', () => {
  it('adds load in its own unit', () => {
    expect(
      read(targetsFor([target({ load: kg(100) })], scheme({ load: 2.5 }), build(2), 2.5)),
    ).toEqual(['1×5 105 @7']);
    expect(
      read(targetsFor([target({ load: pct(0.7) })], scheme({ load: 2.5 }), build(3), 2.5)),
    ).toEqual(['1×5 77.5% @7']);
  });
  it('never writes a figure the editor would refuse', () => {
    const plan = [target({ rpe: [1, 1], load: pct(0.1) })];
    const less = targetsFor(plan, scheme({ rpe: -0.5, load: -10 }), build(1), 2.5);
    expect(less[0].rpe).toEqual([1, 1]);
    expect(less[0].load).toEqual(pct(0.01));
  });
  it('adds effort up to 10', () => {
    expect(read(targetsFor([target()], scheme({ rpe: 1 }), build(5), 2.5))).toEqual([
      '1×5 By RPE @10',
    ]);
  });
  it('moves both ends of a range and leaves an open one open', () => {
    const [next] = targetsFor(
      [target({ reps: [3, 5], rpe: [7, null] })],
      scheme({ reps: 1, rpe: 0.5 }),
      build(1),
      2.5,
    );
    expect(next.reps).toEqual([4, 6]);
    expect(next.rpe).toEqual([7.5, null]);
  });
  it('adds sets to the back-offs and keeps the top single a single', () => {
    const plan = [target({ reps: at(1), rpe: at(8) }), ...times(4, target({ load: pct(0.7) }))];
    expect(read(targetsFor(plan, scheme({ sets: 1, reps: -1 }), build(2), 2.5))).toEqual([
      '1×1 By RPE @8',
      '6×3 70% @7',
    ]);
  });
  it('never drops to no reps or no sets', () => {
    const next = targetsFor(
      times(2, target({ reps: at(3) })),
      scheme({ sets: -1, reps: -1 }),
      build(6),
      2.5,
    );
    expect(read(next)).toEqual(['1×1 By RPE @7']);
  });
  it('keeps warm-ups as they are', () => {
    const warm = target({ is_warmup: true, rpe: null, load: kg(60) });
    const next = targetsFor([warm, target({ load: kg(100) })], scheme({ load: 5 }), build(1), 2.5);
    expect(next[0]).toEqual(warm);
    expect(read(next)).toEqual(['1×5 60', '1×5 105 @7']);
  });
  it('deloads from the first week whatever the building added', () => {
    const plan = times(5, target({ rpe: at(8), load: kg(142.5) }));
    expect(
      read(targetsFor(plan, scheme({ load: 10, sets: 2 }), { kind: 'deload', steps: 3 }, 2.5)),
    ).toEqual(['3×5 127.5 @6']);
  });
  it('does not make an easy set harder on a deload', () => {
    const [next] = targetsFor([target({ rpe: at(4) })], SAME, { kind: 'deload', steps: 0 }, 2.5);
    expect(next.rpe).toEqual([4, 4]);
  });
  it('leaves the source untouched', () => {
    const plan = [target({ load: kg(100) })];
    const before = structuredClone(plan);
    targetsFor(plan, scheme({ load: 5, reps: 1, rpe: 1, sets: 1 }), build(2), 2.5);
    expect(plan).toEqual(before);
  });
});

describe('what an exercise can add', () => {
  const comp = { tier: 'comp' } as Exercise;
  it('is only what its targets ask', () => {
    expect(canProgress([target()])).toEqual({ load: false, rpe: true, reps: true, sets: true });
    expect(canProgress([target({ reps: at(1), rpe: null, load: pct(0.9) })])).toEqual({
      load: true,
      rpe: false,
      reps: false,
      sets: true,
    });
    expect(schemeUnit([target(), target({ load: pct(0.9) })])).toBe('%');
    expect(schemeUnit([target()])).toBeNull();
  });
  it('starts with load, or effort by feel, on the lifts that lead', () => {
    expect(defaultScheme([target({ load: kg(100) })], comp)).toEqual(scheme({ load: 2.5 }));
    expect(defaultScheme([target()], comp)).toEqual(scheme({ rpe: 0.5 }));
    expect(defaultScheme([target()], { tier: 'acc' } as Exercise)).toEqual(SAME);
  });
});

describe('a program written a week at a time', () => {
  const template = (
    id: string,
    over: Partial<Template['label']>,
    name = 'Squat day',
  ): Template => ({
    id,
    name,
    intention: null,
    label: { name: 'Rebuild', block: 1, week: 1, day: 1, weekday: null, ...over },
    exercises: [{ exercise_id: 'low_bar_squat', rest_s: 180, prescribed: times(3, target()) }],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  });

  it('gathers the weeks as the folders match names', () => {
    const weeks = programWeeks(
      [
        template('c', { week: 2, name: 'rebuild ' }),
        template('b', { day: 2 }),
        template('a', {}),
        template('x', { name: 'Other' }),
      ],
      'Rebuild',
    );
    expect(weeks.map((w) => [w.week, w.days.map((d) => d.id)])).toEqual([
      [1, ['a', 'b']],
      [2, ['c']],
    ]);
  });
  it('renames only the week written in a name', () => {
    expect(nameInWeek('W1D1 Squat', 1, 2)).toBe('W2D1 Squat');
    expect(nameInWeek('Squat, week 1', 1, 3)).toBe('Squat, week 3');
    expect(nameInWeek('W10 squat', 1, 2)).toBe('W10 squat');
    expect(nameInWeek('Bench 1', 1, 2)).toBe('Bench 1');
  });
  it('writes every day of every week, with its own numbers', () => {
    const days = [template('a', {}, 'W1 squat'), template('b', { day: 2 })];
    const made = followingWeeks(
      { block: 1, week: 1, days },
      2,
      ['build', 'deload'],
      new Map([[schemeKey('a', 0), scheme({ rpe: 1 })]]),
      { plate: 2.5, at: new Date('2026-02-01T10:00:00Z') },
    );
    expect(
      made.map((t) => [t.name, t.label.week, t.label.day, ...read(t.exercises[0].prescribed)]),
    ).toEqual([
      ['W2 squat', 2, 1, '3×5 By RPE @8'],
      ['Squat day', 2, 2, '3×5 By RPE @7'],
      ['W3 squat', 3, 1, '2×5 By RPE @5'],
      ['Squat day', 3, 2, '2×5 By RPE @5'],
    ]);
    expect(made[0].created_at).toBe('2026-02-01T10:00:00.000Z');
    expect(made[0].exercises[0].rest_s).toBe(180);
  });

  it('finds an exercise in the other weeks by its day', () => {
    const all = [
      template('w3', { week: 3 }),
      template('w1', {}),
      template('w2', { week: 2 }),
      template('w2d2', { week: 2, day: 2 }),
      template('b2', { week: 2, block: 2 }),
    ];
    expect(acrossWeeks(all, all[1], 0).map((e) => e.template.id)).toEqual(['w1', 'w2', 'w3']);
    expect(acrossWeeks(all, template('none', { week: null }), 0)).toEqual([]);
  });
  it('finds it by weekday or name where days have no number', () => {
    const monday = template('a', { day: null, weekday: 'monday' });
    const next = template('b', { day: null, weekday: 'monday', week: 2 });
    expect(acrossWeeks([monday, next], monday, 0)).toHaveLength(2);
    const [w1, w2, other] = [
      template('a', { day: null }, 'W1 heavy'),
      template('b', { day: null, week: 2 }, 'W2 heavy'),
      template('c', { day: null, week: 2 }, 'W2 light'),
    ];
    expect(acrossWeeks([w1, w2, other], w1, 0).map((e) => e.template.id)).toEqual(['a', 'b']);
  });
  it('carries one exercise to later weeks and changes nothing else there', () => {
    const later = template('w2', { week: 2 }, 'Kept');
    const plank = { exercise_id: 'plank', rest_s: null, prescribed: [target()] };
    later.exercises = [plank, ...later.exercises];
    const [next] = carryForward(
      times(4, target({ rpe: at(8) })),
      [{ week: 2, template: later, index: 1, kind: 'build' }],
      scheme({ rpe: 0.5 }),
      2.5,
    );
    expect(next.name).toBe('Kept');
    expect(next.exercises[0]).toEqual(plank);
    expect(read(next.exercises[1].prescribed)).toEqual(['4×5 By RPE @8.5']);
  });
  it('knows a deload already written', () => {
    const source = times(5, target({ rpe: at(8) }));
    expect(looksDeloaded(source, times(3, target({ rpe: at(6) })))).toBe(true);
    expect(looksDeloaded(source, times(4, target({ rpe: at(9) })))).toBe(false);
  });
});
