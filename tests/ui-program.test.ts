import { describe, expect, it } from 'vitest';
import type { Interval, ProgramLabel, Session, Template } from '../src/model';
import {
  askText,
  blocksOf,
  datesFor,
  dayTag,
  growBlock,
  growDay,
  kindsOf,
  newWeeksDraft,
  noDateText,
  planOf,
  programLine,
  relabelled,
  schemeText,
  stressOf,
  weekKey,
  weekOfLifter,
  weekToPlan,
  withDrafts,
} from '../src/ui/program';
import { followingWeeks, programWeeks, SAME } from '../src/ui/progression';
import { fromTemplate } from '../src/ui/session';
import type { Target } from '../src/ui/template';
import { ids, library, sessionOn } from './ui-fixtures';

const at = (n: number): Interval => [n, n];
const target = (over: Partial<Target> = {}): Target => ({
  reps: at(5),
  rpe: at(8),
  load: { kind: 'weight', weight: { mode: 'rpe_driven' } },
  is_warmup: false,
  notes: null,
  ...over,
});
const times = (n: number, t: Target = target()) => Array.from({ length: n }, () => t);

const template = (id: string, label: Partial<ProgramLabel> = {}, sets = 3): Template => ({
  id,
  name: 'Squat day',
  intention: null,
  label: { name: 'Rebuild', block: 1, week: 1, day: 1, weekday: null, ...label },
  exercises: [{ exercise_id: 'low_bar_squat', rest_s: null, prescribed: times(sets) }],
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});
const noMax = () => null;
/** A session of October 2026 with a template's label: planned, or done. */
const session = (day: number, from: Template, planned: boolean): Session => {
  const s = fromTemplate(sessionOn(day), from, ids());
  return planned ? { ...s, started_at: null } : { ...s, ended_at: s.started_at };
};

describe('the week the lifter is in', () => {
  const all = [1, 2, 3].map((week) => template(`w${week}`, { week }));
  const weeks = programWeeks(all, 'Rebuild');
  const find = (sessions: Session[]) =>
    weekOfLifter(weeks, 'rebuild ', sessions, '2026-10-14')?.week;

  it('is that of the next plan, before the last session done', () => {
    const done = session(12, all[0], false);
    expect(find([done])).toBe(1);
    expect(find([done, session(16, all[1], true), session(19, all[2], true)])).toBe(2);
  });
  it('is not that of a plan missed, nor of another program', () => {
    expect(find([session(5, all[0], false), session(12, all[1], true)])).toBe(1);
    expect(find([session(12, template('x', { name: 'Other' }), false)])).toBe(3);
  });
  it('is the last when none of its sessions is still in it', () => {
    expect(find([])).toBe(3);
    expect(find([session(12, template('x', { week: 9 }), false)])).toBe(3);
  });
});

describe('what the weeks cost', () => {
  it('holds a week against those before it, across blocks', () => {
    const weeks = programWeeks(
      [template('a', {}, 2), template('b', { week: 2 }, 4), template('c', { block: 2 }, 3)],
      'Rebuild',
    );
    const stress = stressOf(weeks, library, noMax);
    expect(blocksOf(weeks)).toEqual([1, 2]);
    expect(stress.map((w) => w.ratio && Math.round(w.ratio * 100) / 100)).toEqual([null, 2, 1]);
    expect(stress.map((w) => w.label)).toEqual(['W1', 'W2', 'W1']);
  });
  it('is a line over the folder', () => {
    const line = (...sets: number[]) =>
      programLine(
        stressOf(
          programWeeks(
            sets.map((n, i) => template(`w${i}`, { week: i + 1 }, n)),
            'Rebuild',
          ),
          library,
          noMax,
        ),
      );
    expect(line(3)).toMatch(/^1 week, \d+\.\d stress$/);
    expect(line(3, 5)).toMatch(/^2 weeks, \d+\.\d to \d+\.\d stress a week$/);
    expect(line(3, 3)).toMatch(/^2 weeks, \d+\.\d stress a week$/);
  });
});

describe('the words', () => {
  it('ask in as few as a cell holds', () => {
    const kg = (n: number): Target['load'] => ({
      kind: 'weight',
      weight: { mode: 'absolute', kg: at(n) },
    });
    expect(askText(times(5, target({ rpe: at(7.5) })))).toBe('5×5 @7.5');
    expect(
      askText([
        target({ is_warmup: true }),
        target({ reps: at(1) }),
        ...times(4, target({ rpe: null, load: kg(100) })),
      ]),
    ).toBe('1×1 @8, 4×5 100 kg');
    expect(
      askText(times(3, target({ reps: null, rpe: null, load: { kind: 'time', seconds: at(45) } }))),
    ).toBe('3×0:45');
    expect(askText([target({ reps: null })])).toBe('1 set @8');
    expect(askText([])).toBe('No sets');
  });
  it('say a scheme', () => {
    expect(schemeText(SAME, 'kg')).toBe('Same every week');
    expect(schemeText({ ...SAME, load: 2.5 }, 'kg')).toBe('+2.5 kg a week');
    expect(schemeText({ ...SAME, load: 2.5, reps: -1 }, '%')).toBe('+2.5% a week, −1 rep');
    expect(schemeText({ ...SAME, rpe: 0.5, sets: 1 }, null)).toBe('+0.5 RPE a week, +1 set');
  });
  it('tag a day by its weekday, else its number', () => {
    expect(dayTag({ day: 1, weekday: 'wednesday' })).toBe('Wed');
    expect(dayTag({ day: 2, weekday: null })).toBe('Day 2');
    expect(dayTag({ day: null, weekday: null })).toBe('');
  });
});

describe('weeks to add', () => {
  it('follow the last of the block, from any of its weeks', () => {
    const all = [template('a'), template('b', { week: 2 }), template('c', { block: 2, week: 7 })];
    const growth = growBlock(all, 'rebuild', 1)!;
    expect([growth.name, growth.first, growth.relabel]).toEqual(['Rebuild', 3, []]);
    expect(growth.sources.map((s) => s.week)).toEqual([1, 2]);
    expect(newWeeksDraft(growth).source).toBe(weekKey({ block: 1, week: 2 }));
    expect(growBlock(all, 'Rebuild', 5)).toBeNull();
  });
  it('make a program with no weeks its week 1', () => {
    const growth = growBlock([template('a', { week: null })], 'Rebuild', 1)!;
    expect(growth.first).toBe(2);
    expect(growth.relabel[0].label.week).toBe(1);
    expect(growth.sources[0].days[0].label.week).toBe(1);
  });
  it('from one day are those of its whole week', () => {
    const all = [template('a'), template('b', { day: 2 })];
    expect(growDay(all, all[0])!.sources[0].days.map((d) => d.id)).toEqual(['a', 'b']);
  });
  it('from one day of a program with no weeks make all of its days week 1', () => {
    const all = [template('a', { week: null }), template('b', { week: null, day: 2 })];
    expect(growDay(all, all[0])!.relabel.map((r) => [r.id, r.label.week])).toEqual([
      ['a', 1],
      ['b', 1],
    ]);
  });
  it('from one day the later weeks lack are of that day, beside what is there', () => {
    const late = template('b', { day: 2 });
    const all = [template('a'), late, template('a2', { week: 2 }), template('a3', { week: 3 })];
    const growth = growDay(all, late)!;
    expect(growth.sources[0].days.map((d) => d.id)).toEqual(['b']);
    expect([growth.first, growth.count]).toEqual([2, 2]);
  });
  it('from a day that is in a later week already follow the block, so no day is there twice', () => {
    const all = [template('a'), template('b', { day: 2 }), template('a2', { week: 2 })];
    const growth = growDay(all, all[0])!;
    expect(growth.first).toBe(3);
    expect(growth.sources.map((w) => w.week)).toEqual([1, 2]);
  });
  it('give a template on its own a program, or a place in one', () => {
    const alone = template('a', { name: null, block: null, week: null, day: null });
    const made = growDay([alone], alone, 'Offseason')!;
    expect(made.relabel).toEqual([
      { id: 'a', label: { ...alone.label, name: 'Offseason', week: 1 } },
    ]);
    const joined = growDay([alone, template('b', { block: 2 })], alone, 'REBUILD')!;
    expect(joined.relabel[0].label).toMatchObject({ name: 'Rebuild', block: 2, week: 1 });
    expect(growDay([alone], alone)).toBeNull();
  });
  it('build, with a deload at the end of four, unless the lifter says otherwise', () => {
    expect(kindsOf({ count: 3, kinds: [] })).toEqual(['build', 'build', 'build']);
    expect(kindsOf({ count: 4, kinds: [null, 'repeat'] })).toEqual([
      'build',
      'repeat',
      'build',
      'deload',
    ]);
    expect(kindsOf({ count: 4, kinds: [null, null, null, 'build'] }).at(-1)).toBe('build');
  });
  it('stand in the program as drafts before they are written', () => {
    const all = [template('a', { week: null })];
    const growth = growBlock(all, 'Rebuild', 1)!;
    const made = followingWeeks(growth.sources[0], 2, ['build', 'build'], new Map(), {
      plate: 2.5,
      at: new Date(),
    });
    const { weeks, drafts } = withDrafts(all, growth, made);
    expect(weeks.map((w) => w.week)).toEqual([1, 2, 3]);
    expect(stressOf(weeks, library, noMax, drafts).map((w) => w.draft)).toEqual([
      false,
      true,
      true,
    ]);
    expect(all[0].label.week).toBeNull();
    expect(relabelled(all, growth.relabel)[0].label.week).toBe(1);
  });
});

describe('a week planned', () => {
  // The 12th of October 2026 is a Monday.
  const [monday, thursday] = ['2026-10-12', '2026-10-15'];
  const on = (...weekdays: (string | null)[]) =>
    weekdays.map((weekday, i) => template(`d${i}`, { day: i + 1, weekday }));

  it('puts each day on its weekday', () => {
    expect(datesFor(on('mon', 'Wednesday', 'fri'), monday, monday)).toEqual([
      '2026-10-12',
      '2026-10-14',
      '2026-10-16',
    ]);
  });
  it('spreads days with none over the week', () => {
    expect(datesFor(on(null, null, null), monday, monday)).toEqual([
      '2026-10-12',
      '2026-10-14',
      '2026-10-16',
    ]);
    expect(datesFor(on('tue', null), monday, monday)).toEqual(['2026-10-13', '2026-10-12']);
    expect(new Set(datesFor(on(...Array(7).fill(null)), monday, monday)).size).toBe(7);
    expect(datesFor(on(...Array(9).fill(null)), monday, monday)).not.toContain(null);
  });
  it('never offers a day in the past', () => {
    expect(datesFor(on('mon', 'fri'), monday, thursday)).toEqual([null, '2026-10-16']);
    expect(datesFor(on(null, null, null), monday, thursday)).toEqual([
      '2026-10-15',
      '2026-10-17',
      null,
    ]);
    expect(noDateText({ weekday: 'mon' }, monday, thursday)).toBe('Monday has passed');
    expect(noDateText({ weekday: null }, monday, thursday)).toBe('No day left this week');
  });
  it('starts on this week while all of it is ahead, else on the next', () => {
    expect(weekToPlan(on('mon', 'fri'), monday)).toBe(monday);
    expect(weekToPlan(on('mon', 'fri'), thursday)).toBe('2026-10-19');
    expect(weekToPlan(on('fri', 'sat'), thursday)).toBe(monday);
  });
  it('knows a day planned already, and not one done', () => {
    const t = template('a');
    expect(planOf(t, [session(16, t, true)], thursday)?.id).toBe('s16');
    expect(planOf(t, [session(16, t, false)], thursday)).toBeNull();
    expect(planOf(t, [session(13, t, true)], thursday)).toBeNull();
    expect(planOf(t, [session(16, template('b', { day: 2 }), true)], thursday)).toBeNull();
  });
});
