import { describe, expect, it } from 'vitest';
import type { BodyweightEntry, ManualRecord, OneRmEntry } from '../src/model';
import { recordBook } from '../src/metrics/records';
import {
  bestSingle,
  bodyweightAt,
  bodyweightSummary,
  bodyweightTrend,
  changeText,
  chartWeighIns,
  competitionExercises,
  dayText,
  kgText,
  maxesSummary,
  maxProblem,
  maxViews,
  parseKg,
  recordsSummary,
  validDate,
  weighedText,
  weighInProblem,
  weighIns,
  whenText,
} from '../src/ui/lifter';
import { byId, library, sessionOf, squat } from './analysis-fixtures';

const today = '2026-10-04';
const weigh = (date: string, weight_kg: number): BodyweightEntry => ({
  date,
  weight_kg,
  source: 'manual',
});
const max = (date: string, lift: OneRmEntry['lift'], weight_kg: number): OneRmEntry => ({
  date,
  lift,
  weight_kg,
  note: null,
});
const hand = (over: Partial<ManualRecord> = {}): ManualRecord => ({
  source: 'manual',
  exercise_id: 'low_bar_squat',
  reps: 1,
  weight_kg: 155,
  date: '2026-03-14',
  rpe: 9.5,
  context: 'Gym mock meet',
  ...over,
});

describe('typing a weight', () => {
  it('reads a comma as a decimal point', () => {
    expect(parseKg('83,4', { min: 20, max: 400 })).toBe(83.4);
  });

  it('refuses an empty field, words, and anything outside the range', () => {
    const range = { min: 20, max: 400 };
    for (const text of ['', ' ', 'abc', '19.9', '401', '-5'])
      expect(parseKg(text, range)).toBeNull();
  });

  it('keeps two decimals at most', () => {
    expect(parseKg('83.456', { min: 20, max: 400 })).toBe(83.46);
  });

  it('writes a weight without a float tail or a trailing zero', () => {
    expect(kgText(84)).toBe('84');
    expect(kgText(84.10000000000001)).toBe('84.1');
  });
});

describe('dates typed into a field', () => {
  it('accepts today and the past, and refuses the future and nonsense', () => {
    expect(validDate('2026-10-04', today)).toBe('2026-10-04');
    expect(validDate('2026-03-14', today)).toBe('2026-03-14');
    expect(validDate('2026-10-05', today)).toBeNull();
    expect(validDate('2026-02-30', today)).toBeNull();
    expect(validDate('', today)).toBeNull();
    expect(validDate('4 Oct', today)).toBeNull();
  });

  it('says the year only once it is not this one', () => {
    expect(whenText('2026-08-01', today)).toBe('1 August');
    expect(whenText('2025-08-01', today)).toBe('1 August 2025');
  });
});

describe('weigh-ins', () => {
  const entries = [weigh('2026-09-14', 84), weigh('2026-10-03', 83.4), weigh('2026-09-28', 83.6)];

  it('lists newest first, each with its change from the one before', () => {
    const rows = weighIns(entries);
    expect(rows.map((r) => r.entry.date)).toEqual(['2026-10-03', '2026-09-28', '2026-09-14']);
    expect(rows.map((r) => r.change)).toEqual([-0.2, -0.4, null]);
  });

  it('keeps float noise out of a change', () => {
    expect(weighIns([weigh('2026-01-01', 83.1), weigh('2026-01-08', 83.4)])[0].change).toBe(0.3);
  });

  it('writes a change with a real minus sign', () => {
    expect(changeText(-0.4)).toBe('−0.4');
    expect(changeText(1)).toBe('+1');
    expect(changeText(0)).toBe('no change');
  });

  it('summarises the latest one', () => {
    expect(bodyweightSummary(entries)).toBe('83.4 kg');
    expect(bodyweightSummary([])).toBe('None yet');
    expect(weighedText(entries, today)).toBe('Weighed 3 October');
    expect(weighedText(entries, '2026-10-03')).toBe('Weighed today');
    expect(weighedText([], today)).toBe('');
  });

  it('names the weekday, with the year once it is not this one', () => {
    expect(dayText('2026-10-03', today)).toBe('Saturday 3 October');
    expect(dayText('2025-10-03', today)).toBe('Friday 3 October 2025');
  });

  it('says where it is going, from the weigh-in four weeks before the latest', () => {
    const steady = [weigh('2026-08-01', 85), weigh('2026-09-01', 84), ...entries];
    expect(bodyweightTrend(steady, today)).toBe('Down 0.6 kg since 1 September');
    // Nothing that old: from the first ever.
    expect(bodyweightTrend(entries, today)).toBe('Down 0.6 kg since 14 September');
    expect(bodyweightTrend([weigh('2026-09-01', 83), weigh('2026-10-03', 83)], today)).toBe(
      'No change since 1 September',
    );
    expect(bodyweightTrend([weigh('2025-12-01', 82), weigh('2026-01-03', 83.1)], today)).toBe(
      'Up 1.1 kg since 1 December 2025',
    );
    expect(bodyweightTrend([entries[0]], today)).toBeNull();
  });

  it('charts the last six months, oldest first, or everything when that is too little', () => {
    expect(chartWeighIns(entries).map((e) => e.date)).toEqual([
      '2026-09-14',
      '2026-09-28',
      '2026-10-03',
    ]);
    expect(chartWeighIns([weigh('2025-01-01', 90), ...entries])).toHaveLength(3);
    expect(chartWeighIns([weigh('2025-01-01', 90), ...entries.slice(0, 2)])).toHaveLength(3);
    expect(chartWeighIns(entries.slice(0, 2))).toEqual([]);
  });

  it('gives the weight on a date from the latest weigh-in on or before it', () => {
    const at = bodyweightAt(entries);
    expect(at('2026-10-10')).toBe(83.4);
    expect(at('2026-09-28')).toBe(83.6);
    expect(at('2026-09-20')).toBe(84);
    expect(at('2026-09-01')).toBeNull();
  });

  it('says what is wrong with an entry', () => {
    expect(weighInProblem('2026-10-04', '83.4', today)).toBeNull();
    expect(weighInProblem('2026-10-09', '83.4', today)).toMatchObject({ field: 'date' });
    expect(weighInProblem('2026-10-04', '8', today)).toMatchObject({
      field: 'kg',
      text: expect.stringContaining('between 20 and 400') as string,
    });
  });
});

describe('reference maxes', () => {
  const oneRms = [
    max('2026-08-01', 'squat', 150),
    max('2026-05-01', 'squat', 140),
    max('2026-08-01', 'bench', 100),
  ];

  it('summarises the max in force for each lift, with a dash for one that has none', () => {
    expect(maxesSummary(oneRms, today)).toBe('Squat 150, bench 100, deadlift –');
    expect(maxesSummary([], today)).toBe('');
  });

  it('does not count a max from after today', () => {
    expect(maxesSummary([...oneRms, max('2026-12-01', 'squat', 160)], today)).toBe(
      'Squat 150, bench 100, deadlift –',
    );
  });

  it('says what is wrong with an entry', () => {
    expect(maxProblem('2026-10-04', '150', today)).toBeNull();
    expect(maxProblem('2026-10-04', '', today)?.field).toBe('kg');
    expect(maxProblem('2027-01-01', '150', today)?.field).toBe('date');
  });

  describe('beside the best recent e1RM', () => {
    const sets = (kg: number) => [{ load: kg, reps: 3, rpe: 8 }];
    const sessions = [sessionOf({ date: '2026-10-02', work: [[squat, sets(150)]] })];

    it('offers it, whole, for a lift trained recently, with its history newest first', () => {
      const [squatView, bench, deadlift] = maxViews(oneRms, sessions, library, [], today);
      expect(squatView.inForce?.weight_kg).toBe(150);
      expect(squatView.history.map((e) => e.date)).toEqual(['2026-08-01', '2026-05-01']);
      expect(squatView.suggestion?.date).toBe('2026-10-02');
      expect(Number.isInteger(squatView.suggestion?.kg)).toBe(true);
      expect(squatView.suggestion!.kg).toBeGreaterThan(150);
      expect(bench.suggestion).toBeNull();
      expect(deadlift.inForce).toBeNull();
    });

    it('withholds it when it is the max already in force', () => {
      const view = maxViews(oneRms, sessions, library, [], today)[0];
      const same = maxViews(
        [max('2026-08-01', 'squat', view.suggestion!.kg)],
        sessions,
        library,
        [],
        today,
      )[0];
      expect(same.suggestion).toBeNull();
      expect(same.estimate).toEqual(view.suggestion);
    });

    it('writes nothing: it only reads', () => {
      const before = JSON.stringify(oneRms);
      maxViews(oneRms, sessions, library, [], today);
      expect(JSON.stringify(oneRms)).toBe(before);
    });
  });
});

describe('records by hand', () => {
  it('counts them for the index', () => {
    expect(recordsSummary([hand()])).toBe('1 by hand');
    expect(recordsSummary([])).toBe('None by hand');
  });

  it('can be of the lifts taken to the platform only, each stance its own', () => {
    expect(competitionExercises(library).map((e) => e.id)).toEqual([
      'low_bar_squat',
      'bench',
      'conventional_deadlift',
      'sumo_deadlift',
    ]);
  });
});

describe('beside a reference max', () => {
  const conventional = sessionOf({
    date: '2026-09-01',
    work: [[byId('conventional_deadlift'), [{ load: 190, reps: 1, rpe: 9 }]]],
  });
  const sumo = sessionOf({
    date: '2026-09-08',
    work: [[byId('sumo_deadlift'), [{ load: 200, reps: 1, rpe: 9.5 }]]],
  });
  const book = recordBook([conventional, sumo], library, []);

  it('finds the heaviest training single across the stances, naming the one it was in', () => {
    expect(bestSingle('deadlift', book, library)).toEqual({
      kg: 200,
      date: '2026-09-08',
      exercise: 'Sumo Deadlift',
      meet: null,
    });
  });

  it('counts a hand-entered single, and names no stance for a lift with one', () => {
    const entered = recordBook([], library, [hand({ exercise_id: 'low_bar_squat' })]);
    expect(bestSingle('squat', entered, library)).toEqual({
      kg: 155,
      date: '2026-03-14',
      exercise: null,
      meet: null,
    });
    expect(bestSingle('bench', book, library)).toBeNull();
  });

  it('keeps the earlier of two equal singles', () => {
    const later = sessionOf({
      date: '2026-09-20',
      work: [[byId('sumo_deadlift'), [{ load: 200, reps: 1, rpe: 9.5 }]]],
    });
    expect(bestSingle('deadlift', recordBook([sumo, later], library, []), library)?.date).toBe(
      '2026-09-08',
    );
  });
});
