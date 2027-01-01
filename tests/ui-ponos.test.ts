import { describe, expect, it } from 'vitest';
import { setStressIndex } from '../src/metrics/stress';
import { workloadOf } from '../src/metrics/workload';
import type { Interval, PrescribedSet, Session, Template } from '../src/model';
import {
  amountText,
  askedOf,
  exerciseCosts,
  expectedOf,
  isJump,
  leanOf,
  madeFrom,
  muscleSources,
  ratioText,
  rowStress,
  stressLine,
  stressOf,
  stressWithout,
  unpricedText,
  usualSession,
  usualText,
  weekText,
  weekWith,
} from '../src/ui/ponos';
import { editSet, finish, fromTemplate, newSession, planSet, skipSet } from '../src/ui/session';
import { byId, ids, library, sessionOn, withSets } from './ui-fixtures';

type Asked = Omit<PrescribedSet, 'id'>;
const asks = (reps: Interval, rpe: Interval | null, load?: Asked['load']): Asked => ({
  reps,
  rpe,
  load: load ?? { kind: 'weight', weight: { mode: 'rpe_driven' } },
  is_warmup: false,
  notes: null,
});
const kg = (n: number): Asked['load'] => ({
  kind: 'weight',
  weight: { mode: 'absolute', kg: [n, n] },
});

const template: Template = {
  id: 't',
  name: 'Heavy day',
  intention: null,
  label: { name: 'Rebuild', block: 1, week: 2, day: 1, weekday: null },
  exercises: [
    {
      exercise_id: 'low_bar_squat',
      rest_s: null,
      prescribed: [asks([5, 5], [8, 8]), asks([5, 5], [8, 8]), asks([5, 5], [7, 7])],
    },
    { exercise_id: 'bench', rest_s: null, prescribed: [asks([3, 5], [9, 9])] },
  ],
  created_at: '',
  updated_at: '',
};

const ledger = {
  library,
  oneRms: [{ lift: 'squat' as const, date: '2026-01-01', weight_kg: 200, note: null }],
};
const si = (rpe: number, reps: number) => setStressIndex(rpe, reps)!;
const whole = si(8, 5) * 2 + si(7, 5) + si(9, 4);

/** A session of October 2026 planned from the template. */
const planned = (day: number, id = `p${day}`): Session =>
  fromTemplate(
    newSession({ id, at: new Date(2026, 9, day, 18), tz: 'UTC', deviceId: 'd', planned: true }),
    template,
    ids(id),
  );
/** A finished one of `sets` squats at RPE 8 for 5. */
const lifted = (day: number, sets: number): Session =>
  finish(
    withSets(
      sessionOn(day),
      byId('low_bar_squat'),
      Array.from({ length: sets }, () => ({ amount: 100, reps: 5, rpe: 8 })),
    ),
    new Date(2026, 9, day, 19),
  );

describe('what a session comes to', () => {
  const plan = planned(14);
  const [squat] = plan.exercises;
  const [first, second, third] = squat.performed;

  it('is its targets, before it starts', () => {
    expect(stressOf(expectedOf(plan, ledger))).toBeCloseTo(whole);
    expect(stressOf(askedOf(plan, ledger)!)).toBeCloseTo(whole);
  });
  it('is what was lifted for the sets done, and the targets for the rest', () => {
    const edit = { amount: 150, reps: 3, rpe: 9 };
    const under = editSet(plan, squat.id, first.id, edit, 'weight', 'kg');
    expect(stressOf(expectedOf(under, ledger))).toBeCloseTo(whole - si(8, 5) + si(9, 3));
    expect(stressOf(askedOf(under, ledger)!)).toBeCloseTo(whole);
  });
  it('drops a set skipped, which was still asked for', () => {
    const next = skipSet(plan, squat.id, third.id, true);
    expect(stressOf(expectedOf(next, ledger))).toBeCloseTo(whole - si(7, 5));
    expect(stressOf(askedOf(next, ledger)!)).toBeCloseTo(whole);
  });
  it('takes the reps filled in ahead over the ones asked for', () => {
    const next = planSet(plan, squat.id, second.id, { amount: 150, reps: 3 }, 'weight', 'kg');
    expect(stressOf(expectedOf(next, ledger))).toBeCloseTo(whole - si(8, 5) + si(8, 3));
  });
  it('prices a plan with no targets by its weights, and has nothing asked of it', () => {
    const bare = withSets(sessionOn(14), byId('low_bar_squat'), [{ amount: 162, reps: 5 }]);
    expect(stressOf(expectedOf(bare, ledger))).toBeCloseTo(si(8, 5));
    expect(askedOf(bare, ledger)).toBeNull();
  });
});

describe('a row of targets being typed', () => {
  const maxOf = () => 200;
  it('costs its sets, or nothing can be said', () => {
    const squat = byId('low_bar_squat');
    expect(rowStress(asks([5, 5], [8, 8]), 3, squat, maxOf)).toBeCloseTo(3 * si(8, 5));
    expect(rowStress(asks([5, 5], null, kg(162)), 1, squat, maxOf)).toBeCloseTo(si(8, 5));
    expect(rowStress(asks([5, 5], null), 3, squat, maxOf)).toBeNull();
  });
  it('stands beside the rest of the session', () => {
    const rest = stressWithout(template, { index: 0, at: 0, sets: 2 }, library, maxOf);
    expect(rest).toBeCloseTo(whole - 2 * si(8, 5));
    expect(stressWithout(template, { index: 0, at: 3, sets: 0 }, library, maxOf)).toBeCloseTo(
      whole,
    );
  });
});

describe('the usual session', () => {
  it('is the mean of those finished in four weeks, without this one or an empty one', () => {
    const log = [
      lifted(1, 9),
      lifted(8, 2),
      lifted(20, 4),
      finish(sessionOn(21), new Date()),
      planned(22),
    ];
    expect(usualSession(log, library, '2026-10-30')).toBeCloseTo(3 * si(8, 5));
    expect(usualSession(log, library, '2026-10-30', 's20')).toBeCloseTo(2 * si(8, 5));
    expect(usualSession([], library, '2026-10-30')).toBeNull();
  });
  it('is said in times', () => {
    expect(usualText(12, 10)).toBe('1.2× your usual session');
    expect(usualText(10.4, 10)).toBe('Like your usual session');
    expect(usualText(12, null)).toBeNull();
    expect(usualText(0, 10)).toBeNull();
  });
});

describe('the week with it', () => {
  // October 2026: the 12th is a Monday.
  const today = '2026-10-14';
  const cost = (sets: ReturnType<typeof expectedOf>) => stressOf(sets) / si(8, 5);
  const itself = { template, sets: [] };

  it('adds what is done and still planned, and leaves out a plan whose day went by', () => {
    const log = [lifted(7, 4), lifted(12, 2), planned(13), planned(16), planned(19)];
    const other: Template = { ...template, label: { ...template.label, day: 2 } };
    const week = weekWith({ template: other, sets: [] }, log, ledger, today);
    expect(week).toMatchObject({ from: '2026-10-12', done: 1, planned: 1, already: false });
    expect(stressOf(week.sets)).toBeCloseTo(2 * si(8, 5) + whole);
    expect(week.ratio).toBeCloseTo((2 * si(8, 5) + whole) / (4 * si(8, 5)));
  });
  it('does not count a template twice when it is already planned', () => {
    const sets = expectedOf(planned(1), ledger);
    const week = weekWith({ template, sets }, [planned(16)], ledger, today);
    expect(week).toMatchObject({ planned: 0, already: true, ratio: null });
    expect(stressOf(week.sets)).toBeCloseTo(whole);
    // Once done, starting it again is one more.
    const done = { ...planned(13), started_at: 'x', ended_at: 'x' };
    const again = weekWith({ template, sets }, [done], ledger, today);
    expect(again).toMatchObject({ done: 1, already: false });
  });
  it('is the week of the session planned, held against weeks that are over', () => {
    const next = planned(20);
    const week = weekWith({ session: next }, [lifted(7, 4), lifted(12, 1), next], ledger, today);
    expect(week).toMatchObject({ from: '2026-10-19', done: 0, planned: 0 });
    expect(week.ratio! * 4).toBeCloseTo(cost(week.sets));
  });
  it('says what it is made of', () => {
    const none = { done: 0, underWay: 0, planned: 0, already: false };
    expect(weekText({ ...none, done: 2, planned: 1 })).toBe(
      '2 sessions done, 1 planned and this one',
    );
    expect(weekText({ ...none, planned: 1, already: true })).toBe(
      '1 planned and this one, already in the week',
    );
    expect(weekText(none)).toBe('Only this session so far');
    expect(weekWith(itself, [], ledger, today).sets).toEqual([]);
  });
  it('knows a session by the day of the program it names, whatever was changed in it', () => {
    expect(madeFrom(planned(14), template)).toBe(true);
    expect(madeFrom({ ...planned(14), exercises: [] }, template)).toBe(true);
    expect(madeFrom({ ...planned(14), ended_at: 'x' }, template)).toBe(false);
  });
  it('knows one that names no day by its exercises too', () => {
    const label = { ...template.label, week: null, day: null };
    const [loose, session] = [
      { ...template, label },
      { ...planned(14), label },
    ];
    expect(madeFrom(session, loose)).toBe(true);
    expect(madeFrom({ ...session, exercises: session.exercises.slice(1) }, loose)).toBe(false);
  });
});

describe('taken apart', () => {
  const sets = expectedOf(planned(14), ledger);
  it('lists the exercises by what they cost, one asked for and not begun among them', () => {
    expect(exerciseCosts(sets).map((e) => e.exercise.id)).toEqual(['low_bar_squat', 'bench']);
    const squats = sets.filter((s) => s.exercise.id === 'low_bar_squat');
    const [, bench] = exerciseCosts(squats, sets);
    expect(bench.cost.sets).toBe(0);
    expect(bench.asked!.si).toBeCloseTo(si(9, 4));
  });
  it('names what a muscle’s sets come from', () => {
    const muscle = byId('bench').muscles.primary[0];
    const from = muscleSources(sets, muscle, undefined);
    expect(from[0]).toEqual({ name: byId('bench').name, sets: 1 });
    const total = from.reduce((n, s) => n + s.sets, 0);
    expect(total).toBe(workloadOf(sets).byMuscle.get(muscle));
  });
});

describe('the words', () => {
  it('sets what is done against what was asked', () => {
    expect(amountText(5.21, 8.4)).toBe('5.2 of 8.4');
    expect(amountText(5.21, null)).toBe('5.2');
    expect(amountText(5.21, 0)).toBe('5.2');
    expect(stressLine(8.41, 8.4)).toBe('8.4 of 8.4 stress');
    expect(stressLine(9.1, 8.4)).toBe('9.1 stress, 8.4 asked for');
    expect(stressLine(0, null)).toBe('0.0 stress');
  });
  it('says which sets are not counted', () => {
    expect(unpricedText(0)).toBeNull();
    expect(unpricedText(1)).toBe('1 set has no RPE to go by, so its stress is not counted.');
    expect(unpricedText(2)).toBe('2 sets have no RPE to go by, so their stress is not counted.');
  });
  it('says which way work leans and what is a jump', () => {
    expect(leanOf({ central: 1, si: 1 })).toBe('heavy');
    expect(leanOf({ central: 0.8, si: 1 })).toBe('even');
    expect(leanOf({ central: 0.5, si: 1 })).toBe('volume');
    expect(leanOf({ central: 0, si: 0 })).toBeNull();
    expect([isJump(1.3), isJump(1.31), isJump(null)]).toEqual([false, true, false]);
    expect(ratioText(1.42)).toBe('1.4× the weeks before');
    expect(ratioText(0.98)).toBe('Like the weeks before');
  });
});
