import { describe, expect, it } from 'vitest';
import type { ManualRecord, Session } from '../src/model';
import { e1rmSeries, e1rmSets } from '../src/metrics/e1rm';
import { muscleWeights } from '../src/metrics/definitions';
import { recordBook } from '../src/metrics/records';
import { setsBehindMuscle, weeklyVolume } from '../src/metrics/weekly';
import {
  bodyweightAtFrom,
  COUNTING_OPTIONS,
  dateInYear,
  dayLabel,
  dayText,
  formatCount,
  formatE1rm,
  formatKg,
  groupMuscleSets,
  headlineOf,
  legendCaption,
  levelsOf,
  liftFacts,
  labourTabs,
  liftTabs,
  muscleRowText,
  openingWindow,
  pointText,
  meetBest,
  recordRows,
  resolveTab,
  sparseNote,
  strengthDays,
  strengthTabs,
  weeklySets,
} from '../src/ui/athloi';
import { newSession } from '../src/ui/session';
import { parseMuscles } from '../src/library/parse';
import musclesCsv from '../src/library/muscles.csv?raw';
import { byId, good, ids, library, meetOf, missed, withSets, type Lifted } from './ui-fixtures';

const muscles = parseMuscles(musclesCsv);
const squat = byId('low_bar_squat');
const bench = byId('bench');
const row = byId('barbell_row');

function on(date: string, id: string): Session {
  const [y, m, d] = date.split('-').map(Number);
  return newSession({ id, at: new Date(y, m - 1, d, 18), tz: 'Europe/Lisbon', deviceId: 'phone' });
}

/** A session on `date` with each exercise's sets, all done. */
function day(date: string, lifts: [typeof squat, Lifted[]][]): Session {
  const newId = ids(`${date}-`);
  return lifts.reduce((s, [exercise, sets]) => withSets(s, exercise, sets, newId), on(date, date));
}

const sessions = [
  day('2026-04-06', [[squat, [{ amount: 120, reps: 5, rpe: 8 }]]]),
  day('2026-08-12', [[squat, [{ amount: 140, reps: 5, rpe: 8.5 }]]]),
  day('2026-10-01', [[bench, [{ amount: 90, reps: 5, rpe: 8 }]]]),
  day('2026-10-02', [
    [
      squat,
      [
        { amount: 150, reps: 3, rpe: 8 },
        { amount: 130, reps: 5, rpe: 7 },
      ],
    ],
  ]),
];
const today = '2026-10-05';
const mapOf = (list: Session[]) => new Map(list.map((s) => [s.id, s]));

describe('formatting', () => {
  it('writes counts with halves, e1RMs whole, weights as on a plate', () => {
    expect(formatCount(16)).toBe('16');
    expect(formatCount(11.5)).toBe('11.5');
    expect(formatCount(4.25)).toBe('4.5');
    expect(formatE1rm(162.6)).toBe('163');
    expect(formatKg(142.5)).toBe('142.5');
    expect(formatKg(180)).toBe('180');
  });

  it('gives the year only when it is not this one', () => {
    expect(dateInYear('2026-03-12', today)).toBe('12 Mar');
    expect(dateInYear('2025-03-12', today)).toBe('12 Mar 2025');
  });

  it('labels a day by weekday', () => {
    expect(dayLabel('2026-09-28')).toBe('Mon 28 Sep');
  });
});

describe('the body', () => {
  // A Sunday, so the week holds the 1st and the 2nd.
  const volume = weeklyVolume(sessions, library, muscles, 'this_week', '2026-10-04');

  it('hands the athlete a level for every muscle', () => {
    const levels = levelsOf(volume);
    expect(levels.size).toBe(muscles.length);
    expect(levels.get('quads')).toBeGreaterThan(0);
    expect(levels.get('tibialis')).toBe(0);
  });

  it('opens on this week, or on four weeks while this week is still bare', () => {
    expect(openingWindow(volume)).toBe('this_week');
    expect(openingWindow(weeklyVolume([], library, muscles, 'this_week', today))).toBe(
      'last_4_weeks',
    );
  });

  it('says what the shades mean for each window', () => {
    expect(legendCaption('this_week')).toContain('this week');
    expect(legendCaption('last_4_weeks')).toContain('on average');
  });

  it('gives a muscle its sets a week, averaged over four', () => {
    expect(weeklySets(11.5, 'this_week')).toBe('11.5');
    expect(weeklySets(41, 'last_4_weeks')).toBe('10.3');
    expect(weeklySets(0, 'last_4_weeks')).toBe('0');
  });

  it('says how the chosen counting treats the auxiliary muscles', () => {
    expect(legendCaption('this_week')).toContain('half a set');
    expect(legendCaption('this_week', 'fractional')).toContain('half a set');
    expect(legendCaption('this_week', 'direct')).toContain('do not count');
    expect(legendCaption('last_4_weeks', '1:1')).toContain('a full set');
  });

  it('offers every counting preset of the definitions, named', () => {
    expect(COUNTING_OPTIONS).toEqual([
      { value: 'fractional', label: 'Fractional' },
      { value: 'direct', label: 'Direct' },
      { value: '1:1', label: '1:1' },
    ]);
  });

  it('counts the same sets under each preset: fewer muscles when direct, more when 1:1', () => {
    const total = (counting: string) =>
      weeklyVolume(sessions, library, muscles, 'last_4_weeks', today, muscleWeights(counting))
        .map((v) => v.sets)
        .reduce((a, b) => a + b, 0);
    expect(total('direct')).toBeLessThan(total('fractional'));
    expect(total('fractional')).toBeLessThan(total('1:1'));
  });

  it('groups the sets behind a muscle by session and exercise, and the groups add up to its number', () => {
    const behind = setsBehindMuscle(sessions, library, 'quads', 'last_4_weeks', today);
    const groups = groupMuscleSets(behind, library);
    expect(groups.map((g) => g.exercise)).toContain(squat.name);
    expect(groups[0].when).toBe('Fri 2 Oct');
    expect(groups[0].sets).toBe(2);
    const total = weeklyVolume(sessions, library, muscles, 'last_4_weeks', today).find(
      (v) => v.muscle.id === 'quads',
    )!.sets;
    expect(groups.reduce((n, g) => n + g.counted, 0)).toBeCloseTo(total);
  });

  it('marks auxiliary work as counting half', () => {
    const behind = setsBehindMuscle(sessions, library, 'triceps', 'last_4_weeks', today);
    const [group] = groupMuscleSets(behind, library);
    expect(group.exercise).toBe(bench.name);
    expect(group.half).toBe(true);
    expect(muscleRowText(group)).toBe('1 set, counting half');
    const [full] = groupMuscleSets(
      setsBehindMuscle(sessions, library, 'quads', 'last_4_weeks', today),
      library,
    );
    expect(muscleRowText(full)).toBe('2 sets');
  });
});

describe('the four lifts', () => {
  const none = () => null;
  const tabs = strengthTabs(sessions, library, none);

  it('is the lifts that keep a record book, each with its short name, data or none', () => {
    expect(tabs.map((t) => [t.exercise.id, t.label])).toEqual([
      ['low_bar_squat', 'Squat'],
      ['bench', 'Bench'],
      ['sumo_deadlift', 'Sumo'],
      ['conventional_deadlift', 'Conv.'],
    ]);
    expect(strengthTabs([], library, none).map((t) => t.last)).toEqual([null, null, null, null]);
  });

  it('knows the last day each lift has an e1RM', () => {
    expect(tabs.map((t) => t.last)).toEqual(['2026-10-02', '2026-10-01', null, null]);
  });

  it('leaves out every other exercise, however much it was trained', () => {
    const only = [day('2026-10-01', [[row, [{ amount: 80, reps: 8, rpe: 8 }]]])];
    expect(strengthTabs(only, library, none).every((t) => t.last === null)).toBe(true);
    expect(strengthTabs(only, library, none)).toHaveLength(4);
  });

  it('leaves a lift whose sets cannot be priced without a last day', () => {
    const open = day('2026-10-01', [[squat, [{ amount: 60, reps: 40 }]]]);
    expect(strengthTabs([open], library, none)[0].last).toBeNull();
  });

  it('opens on the lift trained most recently, the first when none was', () => {
    expect(resolveTab(tabs, null)?.exercise.id).toBe('low_bar_squat');
    const later = [...sessions, day('2026-10-04', [[bench, [{ amount: 92.5, reps: 5, rpe: 8 }]]])];
    expect(resolveTab(strengthTabs(later, library, none), null)?.exercise.id).toBe('bench');
    expect(resolveTab(strengthTabs([], library, none), null)?.exercise.id).toBe('low_bar_squat');
    expect(resolveTab([], null)).toBeNull();
  });

  it('keeps a pick that is a tab and drops one that is not', () => {
    expect(resolveTab(tabs, 'bench')?.exercise.id).toBe('bench');
    expect(resolveTab(tabs, 'sumo_deadlift')?.exercise.id).toBe('sumo_deadlift');
    expect(resolveTab(tabs, 'barbell_row')?.exercise.id).toBe('low_bar_squat');
  });

  it('skips a record lift the library does not have', () => {
    expect(
      liftTabs(
        library.filter((e) => e.id !== 'bench'),
        none,
      ).map((t) => t.label),
    ).toEqual(['Squat', 'Sumo', 'Conv.']);
  });
});

describe('bodyweightAtFrom', () => {
  const at = bodyweightAtFrom([
    { date: '2026-09-01', weight_kg: 84, source: 'manual' },
    { date: '2026-08-01', weight_kg: 85, source: 'manual' },
  ]);

  it('takes the latest weigh-in on or before the date, else the earliest', () => {
    expect(at('2026-09-15')).toBe(84);
    expect(at('2026-08-01')).toBe(85);
    expect(at('2026-07-01')).toBe(85);
    expect(bodyweightAtFrom([])('2026-09-15')).toBeNull();
  });
});

describe('the headline', () => {
  const points = e1rmSeries(sessions, squat);

  it('gives the latest figure and the change since the first point in view', () => {
    const h = headlineOf(points, today)!;
    expect(h.value).toBe(formatE1rm(points[2].e1rm));
    const delta = Math.round(points[2].e1rm) - Math.round(points[0].e1rm);
    expect(h.change).toBe(`+${delta} since April`);
  });

  it('says this month for a change inside the month, and no change for none', () => {
    const [last] = points.slice(-1);
    expect(headlineOf([{ ...last, date: '2026-10-01' }, last], today)!.change).toBe(
      'no change this month',
    );
  });

  it('names a fall with a minus sign and the year when it is not this one', () => {
    const [first, , last] = points;
    const h = headlineOf(
      [
        { ...last, date: '2025-04-01', e1rm: 200 },
        { ...first, e1rm: 150 },
      ],
      today,
    )!;
    expect(h.change).toBe('−50 since April 2025');
  });

  it('has no change with one day, and nothing with none', () => {
    expect(headlineOf(points.slice(-1), today)!.change).toBeNull();
    expect(headlineOf([], today)).toBeNull();
  });
});

describe('sparseNote', () => {
  it('needs no note once there is a line to draw', () => {
    expect(sparseNote(2, 9, '3M')).toBeNull();
    expect(sparseNote(0, 0, 'all')).toBeNull();
  });

  it('offers the whole history when the range cut off the rest', () => {
    expect(sparseNote(0, 5, '3M')).toEqual({ text: 'No sessions in this range.', widen: true });
    expect(sparseNote(1, 5, '1Y')).toEqual({ text: 'One session in this range.', widen: true });
  });

  it('says the hill needs more when one session is all there is', () => {
    expect(sparseNote(1, 1, '6M')).toEqual({
      text: 'One session so far. The hill needs a few to climb.',
      widen: false,
    });
    expect(sparseNote(1, 1, 'all')?.widen).toBe(false);
  });
});

describe('pointText', () => {
  it('writes the figure and the set behind it', () => {
    const points = e1rmSets(sessions, squat);
    expect(pointText(points[1], mapOf(sessions), squat)).toEqual({
      value: formatE1rm(points[1].e1rm),
      set: '140 × 5 @ 8.5',
      single: false,
    });
  });

  it('gives a single its estimate too, and says it is one', () => {
    const heavy = [day('2026-10-03', [[squat, [{ amount: 182.5, reps: 1, rpe: 9 }]]])];
    expect(pointText(e1rmSets(heavy, squat)[0], mapOf(heavy), squat)).toEqual({
      value: formatE1rm(e1rmSeries(heavy, squat)[0].e1rm),
      set: '182.5 × 1 @ 9',
      single: true,
    });
  });

  it('has no set when it is gone', () => {
    const [p] = e1rmSets(sessions, squat);
    expect(pointText(p, new Map(), squat)).toMatchObject({ set: null, value: null });
  });
});

describe('the figures under the hill', () => {
  const byHand: ManualRecord = {
    source: 'manual',
    exercise_id: 'low_bar_squat',
    reps: 1,
    weight_kg: 155,
    date: '2026-03-12',
    rpe: null,
    context: null,
  };
  const factsOf = (list: Session[], manual: ManualRecord[]) =>
    liftFacts(
      e1rmSeries(list, squat),
      recordBook(list, library, manual),
      mapOf(list),
      squat,
      today,
    );

  it('names the best set, the heaviest single and the sets a week', () => {
    expect(factsOf(sessions, [byHand])).toEqual({
      best: { text: '150 × 3 @ 8', date: '2 Oct', sessionId: '2026-10-02' },
      single: { text: '155', date: '12 Mar', sessionId: null, manual: true },
      weekly: '0.5',
    });
  });

  it('opens the session of a single lifted in one, and has none before any', () => {
    const single = day('2026-10-03', [[squat, [{ amount: 160, reps: 1, rpe: 9 }]]]);
    expect(factsOf([...sessions, single], [byHand]).single).toMatchObject({
      text: '160',
      sessionId: '2026-10-03',
      manual: false,
    });
    expect(factsOf(sessions, []).single).toBeNull();
    expect(factsOf([], []).best).toBeNull();
  });
});

describe('a day of the hill', () => {
  // 150 × 3 @ 8 is the best estimate of the day; the single is 165 at RPE 9 and a lighter one at 160.
  const week = [
    day('2026-10-03', [
      [
        squat,
        [
          { amount: 150, reps: 3, rpe: 8 },
          { amount: 165, reps: 1, rpe: 9 },
          { amount: 130, reps: 5, rpe: 7 },
          { amount: 160, reps: 1, rpe: 8 },
        ],
      ],
    ]),
    day('2026-10-04', [[squat, [{ amount: 140, reps: 5, rpe: 8 }]]]),
  ];
  const points = e1rmSeries(week, squat);
  const sets = e1rmSets(week, squat);
  const days = strengthDays(points, sets);

  it('gathers each day with its sets, the source of its best and its singles', () => {
    expect(days.map((d) => d.date)).toEqual(['2026-10-03', '2026-10-04']);
    expect(days[0].sets).toEqual([0, 1, 2, 3]);
    expect(days[1].sets).toEqual([4]);
    expect(sets[days[0].bestSet].set_id).toBe(points[0].set_id);
    // The heaviest single first.
    expect(days[0].singles).toEqual([1, 3]);
    expect(days[1].singles).toEqual([]);
  });

  it('leaves out a set on a day the line does not reach, and finds no source for a missing best', () => {
    expect(strengthDays([points[1]], sets)[0].sets).toEqual([4]);
    expect(strengthDays([points[0]], sets.slice(2))[0].bestSet).toBe(-1);
    expect(strengthDays([], sets)).toEqual([]);
  });

  it('reads the best and its set, then the single, then the date', () => {
    const text = dayText(days[0], sets, mapOf(week), squat, today);
    expect(text.best).toBe(formatE1rm(points[0].e1rm));
    expect(['150 × 3 @ 8', '165 × 1 @ 9']).toContain(text.from);
    expect(text.single).toBe('Singles 165 @ 9, 160 @ 8');
    expect(text.date).toBe('3 Oct');
  });

  it('says the single once when there is one, and none when there is none', () => {
    const one = [
      day('2026-10-03', [
        [
          squat,
          [
            { amount: 150, reps: 3, rpe: 8 },
            { amount: 165, reps: 1, rpe: 9 },
          ],
        ],
      ]),
    ];
    const [d] = strengthDays(e1rmSeries(one, squat), e1rmSets(one, squat));
    expect(dayText(d, e1rmSets(one, squat), mapOf(one), squat, today)).toMatchObject({
      single: 'Single 165 @ 9',
      spoken: expect.stringContaining('single 165 @ 9, 2 sets'),
    });
    expect(dayText(days[1], sets, mapOf(week), squat, today)).toMatchObject({
      single: null,
      from: '140 × 5 @ 8',
      date: '4 Oct',
    });
  });

  it('names the year of an old day, and drops the source when the set is gone', () => {
    const text = dayText(days[0], sets, new Map(), squat, '2027-01-02');
    expect(text.date).toBe('3 Oct 2026');
    expect(text.from).toBeNull();
    expect(text.spoken).toBe(
      `3 Oct 2026, estimated max ${formatE1rm(points[0].e1rm)} kilograms, singles 165, 160, 4 sets`,
    );
  });
});

describe('the record book rows', () => {
  const manual: ManualRecord = {
    source: 'manual',
    exercise_id: 'low_bar_squat',
    reps: 1,
    weight_kg: 155,
    date: '2026-03-12',
    rpe: null,
    context: null,
  };
  const book = recordBook(sessions, library, [manual]);
  const rows = recordRows(book, 'low_bar_squat', today);

  it('has a row for each of 1 to 10 reps', () => {
    expect(rows.map((r) => r.reps)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('reads a bodyweight-plus record as the load added, as its sets do', () => {
    const added = recordRows(book, 'low_bar_squat', today, { added: true })[0];
    expect(added.weight).toBe('+155');
    expect(added.spoken).toContain('155 kilograms added');
  });

  it('shows a hand-entered record as by hand, with nothing to open', () => {
    expect(rows[0]).toMatchObject({
      weight: '155',
      date: '12 Mar',
      source: 'by hand',
      manual: true,
      sessionId: null,
      recent: false,
    });
  });

  it('shows a session record with its RPE, its session and the laurel when recent', () => {
    expect(rows[2]).toMatchObject({
      weight: '150',
      date: '2 Oct',
      source: '@ 8',
      recent: true,
      sessionId: '2026-10-02',
      manual: false,
    });
    expect(rows[4]).toMatchObject({
      weight: '140',
      date: '12 Aug',
      source: '@ 8.5',
      recent: false,
    });
  });

  it('mutes a rep count with no record', () => {
    expect(rows[6]).toMatchObject({
      weight: null,
      date: null,
      source: '',
      recent: false,
      sessionId: null,
    });
    expect(rows[6].spoken).toBe('7 reps, no record yet');
  });

  it('speaks a row in a sentence', () => {
    expect(rows[0].spoken).toBe('1 rep, 155 kilograms, 12 Mar, by hand');
    expect(rows[2].spoken).toContain('at RPE 8');
    expect(rows[2].spoken).toContain('a recent record');
  });

  it('dates each lift tab by its newest record, and leaves one with none empty', () => {
    expect(labourTabs(book, library).map((t) => [t.exercise.id, t.last])).toEqual([
      ['low_bar_squat', '2026-10-02'],
      ['bench', '2026-10-01'],
      ['sumo_deadlift', null],
      ['conventional_deadlift', null],
    ]);
    expect(labourTabs([], library).every((t) => t.last === null)).toBe(true);
  });

  it('dates a lift with only a meet attempt by that meet', () => {
    const meet = meetOf('2026-05-16-8mzt', {
      lifts: {
        squat: [null, null, null],
        bench: [null, null, null],
        deadlift: [good(200, 'sumo_deadlift'), null, null],
      },
    });
    const sumo = labourTabs([], library, [meet]).find((t) => t.exercise.id === 'sumo_deadlift');
    expect(sumo?.last).toBe('2026-05-16');
  });

  it('does not count a missed attempt as a day with data', () => {
    const meet = meetOf('2026-05-16-8mzt', {
      lifts: {
        squat: [null, null, null],
        bench: [missed(120, 'bench'), null, null],
        deadlift: [null, null, null],
      },
    });
    expect(labourTabs([], library, [meet]).every((t) => t.last === null)).toBe(true);
  });

  it("finds an exercise's heaviest good meet attempt, the earlier on a tie", () => {
    const at = (id: string, weight: number) =>
      meetOf(id, {
        name: id,
        lifts: {
          squat: [null, null, null],
          bench: [good(weight, 'bench'), null, null],
          deadlift: [null, null, null],
        },
      });
    const meets = [
      at('2026-05-16-aaaa', 120),
      at('2025-11-02-bbbb', 120),
      at('2026-03-01-cccc', 115),
      // Heavier, but missed: not a best.
      meetOf('2026-06-01-dddd', {
        lifts: {
          squat: [null, null, null],
          bench: [missed(130, 'bench'), null, null],
          deadlift: [null, null, null],
        },
      }),
    ];
    expect(meetBest(meets, 'bench')).toEqual({
      kg: 120,
      exercise_id: 'bench',
      date: '2025-11-02',
      meet_id: '2025-11-02-bbbb',
      meet: '2025-11-02-bbbb',
    });
    expect(meetBest(meets, 'sumo_deadlift')).toBeNull();
  });
});
