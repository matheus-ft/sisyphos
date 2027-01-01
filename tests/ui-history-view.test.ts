import { describe, expect, it } from 'vitest';
import type { Exercise, Session } from '../src/model';
import { historyWeeks, monthGrid } from '../src/ui/history';
import {
  dayAria,
  dayTap,
  e1rmText,
  exerciseHistory,
  exerciseSets,
  exercisesInLog,
  filteredLead,
  liftBests,
  newestVisits,
  otherExercises,
  recordMarks,
  rowState,
  rowTime,
  startClock,
  weekLabel,
  weekSummary,
} from '../src/ui/history-view';
import {
  bench,
  byId,
  deadlift,
  library,
  sessionOf,
  squat,
  type SetSpec,
} from './analysis-fixtures';

type Work = Array<[Exercise, SetSpec[]]>;
const squatSet: Work = [[squat, [{ load: 140, reps: 5, rpe: 8 }]]];
const day = (
  date: string,
  work: Work = squatSet,
  extra: { planned?: boolean; hour?: number } = {},
): Session => sessionOf({ date, work, ...extra });

describe('the exercise filter', () => {
  const sessions = [day('2026-09-29'), day('2026-09-30', [[bench, [{ load: 90, reps: 5 }]]])];

  it('offers only exercises that appear in the log, by name', () => {
    expect(exercisesInLog(sessions, library).map((e) => e.id)).toEqual([bench.id, squat.id]);
  });
});

describe('row and week lines', () => {
  const byLibraryId = new Map(library.map((e) => [e.id, e]));

  it('gives the best set of each main lift, from the exercise nearest to it', () => {
    const paused = byId('paused_squat');
    const s = day('2026-09-29', [
      [paused, [{ load: 150, reps: 3, rpe: 9 }]],
      [
        squat,
        [
          { load: 140, reps: 5, rpe: 8 },
          { load: 130, reps: 5, rpe: 7 },
        ],
      ],
      [bench, [{ load: 90, reps: 5, rpe: 8 }]],
      [byId('plank'), [{ load: 45 }]],
    ]);
    expect(liftBests(s, byLibraryId).map((b) => [b.name, b.text])).toEqual([
      [squat.name, '140 × 5 @ 8'],
      ['Bench', '90 × 5 @ 8'],
    ]);
  });

  it('speaks of the first exercises when a session has no main lift, and of nothing undone', () => {
    const plank = byId('plank');
    expect(liftBests(day('2026-09-29', [[plank, [{ load: 45 }]]]), byLibraryId)).toEqual([
      { exerciseId: 'plank', name: plank.name, text: '0:45' },
    ]);
    expect(liftBests(day('2026-09-29', [[squat, [{}]]]), byLibraryId)).toEqual([]);
  });

  it('names the exercises its best sets leave out, and all of them on a plan', () => {
    const others = (s: Session) => otherExercises(s, byLibraryId, liftBests(s, byLibraryId));
    const [plank, row, curl] = ['plank', 'barbell_row', 'barbell_curl'].map(byId);
    const did = { load: 60, reps: 8, rpe: 7 };
    expect(
      others(
        day('2026-09-29', [
          [squat, [did]],
          [row, [did]],
          [plank, [{ load: 45 }]],
        ]),
      ),
    ).toBe(`Also ${row.name}, ${plank.name}`);
    // A second variation of a lift has no best set on the row, so it is named here.
    const paused = byId('paused_squat');
    expect(
      others(
        day('2026-09-29', [
          [squat, [did]],
          [paused, [did]],
        ]),
      ),
    ).toBe(`Also ${paused.name}`);
    expect(others(day('2026-09-29'))).toBeNull();
    const plan = day(
      '2026-09-29',
      [
        [squat, [{}]],
        [row, [{}]],
      ],
      { planned: true },
    );
    expect(others(plan)).toBe(`${squat.name}, ${row.name}`);
    // With no main lift the session is called after its first two exercises.
    const light: Work = [
      [plank, [{}]],
      [row, [{}]],
      [curl, [{}]],
    ];
    expect(others(day('2026-09-29', light, { planned: true }))).toBe(`Also ${curl.name}`);
  });

  it('says how long a session took, and when it began where a day holds several', () => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const at = (hour: number): Session => ({
      ...sessionOf({ date: '2026-09-29', work: squatSet, hour, lastedMin: 54 }),
      tz: here,
    });
    const times = (list: Session[]) =>
      historyWeeks(list, library).flatMap((w) => w.rows.map(rowTime));
    expect(times([at(18)])).toEqual(['54 min']);
    expect(times([at(7), at(18)])).toEqual(['18:00, 54 min', '07:00, 54 min']);
    expect(times([day('2026-09-29', squatSet, { planned: true })])).toEqual([null]);
    expect(times([{ ...at(18), time_precision: 'date_only' }])).toEqual([null]);
  });

  it('keeps the clock of the place a session was lifted in', () => {
    const at = (tz: string, started_at: string): string | null =>
      startClock({ ...day('2026-12-30', squatSet), started_at, tz });
    expect(at('America/Sao_Paulo', '2026-12-30T21:30:00Z')).toBe('18:30');
    expect(at('Asia/Tokyo', '2026-12-30T21:30:00Z')).toBe('06:30');
    expect(at('Europe/Lisbon', '2026-12-30T00:05:00Z')).toBe('00:05');
    expect(at('Nowhere/Known', '2026-12-30T21:30:00Z')).toMatch(/^\d\d:\d\d$/);
  });

  it('names a week by where it stands, else by its days', () => {
    const today = '2026-10-07';
    expect(weekLabel('2026-10-05', today)).toBe('This week');
    expect(weekLabel('2026-09-28', today)).toBe('Last week');
    expect(weekLabel('2026-10-12', today)).toBe('Next week');
    expect(weekLabel('2026-09-21', today)).toBe('21 to 27 September');
    expect(weekLabel('2026-08-31', today)).toBe('31 Aug to 6 Sep');
    expect(weekLabel('2025-12-15', today)).toBe('15 to 21 December 2025');
    expect(weekLabel('2025-12-29', today)).toBe('29 Dec to 4 Jan');
  });

  it('says what a session still needs said of it', () => {
    const state = (s: Session) => rowState(historyWeeks([s], library)[0].rows[0]);
    const ended = sessionOf({ date: '2026-09-29', work: squatSet, lastedMin: 54 });
    expect(state(ended)).toBeNull();
    expect(state({ ...ended, ended_at: null })).toBe('Under way');
    const live = sessionOf({ date: '2026-09-29', work: [[squat, [{}, {}, {}]]] });
    expect(state(live)).toBe('Under way, 3 sets open');
    expect(state(day('2026-09-29', squatSet, { planned: true }))).toBe('Planned');
    const open = sessionOf({ date: '2026-09-29', work: [[squat, [{}, {}]]], lastedMin: 54 });
    expect(state(open)).toBe('2 sets left open');
  });

  it('counts the working sets of one exercise, not warm-ups or pending ones', () => {
    const s = day('2026-09-29', [
      [squat, [{ load: 60, reps: 5, warmup: true }, { load: 140, reps: 5, rpe: 8 }, {}]],
    ]);
    expect(exerciseSets(s, squat.id)).toBe(1);
    expect(exerciseSets(s, bench.id)).toBe(0);
  });

  it('summarises a week by sessions and sets, planned apart', () => {
    const [week] = historyWeeks(
      [day('2026-09-29'), day('2026-09-30'), day('2026-10-01', [[squat, [{}]]], { planned: true })],
      library,
    );
    expect(weekSummary(week, false)).toBe('2 sessions, 1 planned, 2 sets');
    const [only] = historyWeeks([day('2026-10-01', [[squat, [{}]]], { planned: true })], library);
    expect(weekSummary(only, false)).toBe('1 planned');
  });

  it('summarises a filtered week by its best e1RM', () => {
    const [week] = historyWeeks([day('2026-09-29'), day('2026-09-30')], library, {
      exerciseId: squat.id,
    });
    expect(weekSummary(week, true)).toMatch(/^best \d+ kg$/);
    expect(filteredLead(week.rows[0], squat.id)).toMatch(/^1 set, estimated max \d+ kg$/);
  });

  it('falls back to a count when nothing in a filtered week can be priced', () => {
    const [week] = historyWeeks([day('2026-09-29', [[squat, [{}]]])], library, {
      exerciseId: squat.id,
    });
    expect(weekSummary(week, true)).toBe('1 session');
  });

  it('names a filtered week with nothing to price by its sessions', () => {
    const [week] = historyWeeks([day('2026-10-01', [[squat, [{}]]], { planned: true })], library, {
      exerciseId: squat.id,
    });
    expect(weekSummary(week, true)).toBe('1 planned');
    // The row says what the plan holds; the word "planned" is said once, not twice.
    expect(filteredLead(week.rows[0], squat.id)).toBe('1 set planned');
  });

  it('rounds an e1RM to whole kilos', () => {
    expect(e1rmText(111.6)).toBe('112');
  });
});

describe('a tapped calendar day', () => {
  const grid = monthGrid(
    2026,
    10,
    [
      day('2026-10-01'),
      day('2026-10-02'),
      day('2026-10-02', squatSet, { hour: 7 }),
      day('2026-10-05', squatSet, { planned: true }),
    ],
    { today: '2026-10-05', recordDays: new Set(['2026-10-01']) },
  );
  const at = (date: string) => grid.weeks.flat().find((d) => d.date === date)!;

  it('does nothing on an empty day, opens one session, shows several', () => {
    expect(dayTap(at('2026-10-03'))).toEqual({ kind: 'none' });
    expect(dayTap(at('2026-10-01'))).toMatchObject({ kind: 'open' });
    expect(dayTap(at('2026-10-02'))).toMatchObject({ kind: 'show' });
    expect(dayTap(at('2026-10-05'))).toMatchObject({ kind: 'open' });
  });

  it('describes a day in words, since the disc is only a picture', () => {
    expect(dayAria(at('2026-10-05'), 'Monday 5 October')).toBe(
      'Monday 5 October, 1 planned, today',
    );
    expect(dayAria(at('2026-10-02'), 'Friday 2 October')).toBe('Friday 2 October, 2 sessions');
    expect(dayAria(at('2026-10-01'), 'Thursday 1 October')).toBe(
      'Thursday 1 October, 1 session, record set',
    );
  });
});

describe("one exercise's history", () => {
  const sessions = [
    day('2026-09-29', [
      [
        squat,
        [
          { load: 60, reps: 5, warmup: true },
          { load: 140, reps: 5, rpe: 8 },
          { load: 140, reps: 5, rpe: 8 },
          { load: 142.5, reps: 5, rpe: 8.5 },
        ],
      ],
    ]),
    day('2026-10-02', [[squat, [{ load: 145, reps: 5, rpe: 8 }]]]),
    day('2026-10-03', [[bench, [{ load: 90, reps: 5 }]]]),
    day('2026-10-04', [[squat, [{}]]]),
  ];
  const view = exerciseHistory(squat, sessions);

  it('lists the visits newest first by month, leaving out sessions with no done sets', () => {
    expect(view.sessions).toBe(2);
    expect(view.months.map((m) => [m.label, m.visits.length])).toEqual([
      ['October 2026', 1],
      ['September 2026', 1],
    ]);
  });

  it('writes the sets compactly, folding repeats and leaving warm-ups out', () => {
    const visit = view.months[1].visits[0];
    expect(visit.sets).toEqual([
      { text: '140 × 5 @ 8 ×2', best: false },
      { text: '142.5 × 5 @ 8.5', best: true },
    ]);
    expect(visit.warmups).toBe(1);
    expect(visit.best?.text).toBe('142.5 × 5 @ 8.5');
  });

  it('finds the best e1RM and when it was set', () => {
    expect(view.bestE1rm?.date).toBe('2026-10-02');
    expect(view.bestE1rm!.kg).toBeGreaterThan(160);
  });

  it('draws the newest visits first, and says how many a cut month has', () => {
    const shown = newestVisits(view.months, 1);
    expect(shown.map((m) => [m.key, m.visits.length, m.total])).toEqual([['2026-10', 1, 1]]);
    expect(newestVisits(view.months, 9)).toHaveLength(2);
    const [month] = view.months;
    const two = [{ ...month, visits: [month.visits[0], month.visits[0]] }];
    expect(newestVisits(two, 1)[0]).toMatchObject({ visits: [month.visits[0]], total: 2 });
  });

  it('writes holds as clocks and finds the longest, since timed work has no e1RM', () => {
    const plank = byId('plank');
    const held = [
      sessionOf({
        date: '2026-09-28',
        work: [[plank, [{ load: 45 }, { load: 45 }, { load: 60 }]]],
      }),
      sessionOf({ date: '2026-09-30', work: [[plank, [{ load: 50 }]]] }),
    ];
    const timed = exerciseHistory(plank, held);
    expect(timed.months[0].visits[1].sets).toEqual([
      { text: '0:45 ×2', best: false },
      { text: '1:00', best: true },
    ]);
    expect(timed.months[0].visits[1].best?.text).toBe('1:00');
    expect(timed.bestE1rm).toBeNull();
    expect(timed.longest).toEqual({ text: '1:00', date: '2026-09-28' });
  });

  it('is empty for an exercise never done', () => {
    const none = exerciseHistory(deadlift, sessions);
    expect(none).toMatchObject({ months: [], sessions: 0, bestE1rm: null });
  });
});

describe('record marks', () => {
  const events = [
    { session_id: 'a', date: '2026-10-01', exercise_id: squat.id },
    { session_id: 'b', date: '2026-10-02', exercise_id: bench.id },
  ] as never;

  it('marks every record day, or only those of the filtered exercise', () => {
    expect(recordMarks(events).days).toEqual(new Set(['2026-10-01', '2026-10-02']));
    const squats = recordMarks(events, squat.id);
    expect(squats.sessions).toEqual(new Set(['a']));
    expect(squats.days).toEqual(new Set(['2026-10-01']));
  });
});
