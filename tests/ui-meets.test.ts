import { describe, expect, it } from 'vitest';
import type { Meet } from '../src/model';
import { parseMeet, serializeMeet } from '../src/storage/formats';
import {
  attemptsSpoken,
  bestOfExercise,
  bestOfLift,
  bestTotal,
  blankForm,
  formFrom,
  liftBest,
  meetBestLine,
  meetExercises,
  meetFrom,
  meetProblem,
  meetSaid,
  meetTitle,
  meetTotal,
  meetWhen,
  meetsAhead,
  meetsBehind,
  meetsLine,
  meetsNewestFirst,
  meetsSummary,
  meetStances,
  parseDraft,
  rowExercise,
  theoreticalTotal,
  totalText,
  untilText,
  usualExercises,
  withRowExercise,
} from '../src/ui/meets';
import { byId, good, library, meetOf, missed } from './ui-fixtures';
import { sessionOf as lifted, squat } from './analysis-fixtures';

const today = '2026-10-04';

/** Three lifts' attempts in a line: squat, bench, deadlift, each [kg, good?] or null. */
function meetWith(
  id: string,
  lifts: {
    squat?: Meet['lifts']['squat'];
    bench?: Meet['lifts']['bench'];
    deadlift?: Meet['lifts']['deadlift'];
  },
  over: Partial<Meet> = {},
): Meet {
  return meetOf(id, {
    lifts: {
      squat: lifts.squat ?? [null, null, null],
      bench: lifts.bench ?? [null, null, null],
      deadlift: lifts.deadlift ?? [null, null, null],
    },
    ...over,
  });
}

const nationals = meetWith(
  '2026-05-16-8mzt',
  {
    squat: [good(200, 'low_bar_squat'), missed(215, 'low_bar_squat'), good(210, 'low_bar_squat')],
    bench: [good(130, 'bench'), good(137.5, 'bench'), missed(142.5, 'bench')],
    deadlift: [good(240, 'sumo_deadlift'), good(252.5, 'sumo_deadlift'), null],
  },
  { name: 'Nationals 2026', location: 'Lisbon' },
);
const regionals = meetWith(
  '2025-11-02-c3d4',
  {
    squat: [good(205, 'low_bar_squat'), null, null],
    bench: [good(140, 'bench'), null, null],
    deadlift: [good(260, 'conventional_deadlift'), null, null],
  },
  { name: 'Regionals' },
);

describe('what a meet came to', () => {
  it('has as its best of a lift the heaviest good attempt', () => {
    expect(liftBest(nationals.lifts.squat)).toEqual(good(210, 'low_bar_squat'));
    expect(liftBest(nationals.lifts.bench)).toEqual(good(137.5, 'bench'));
  });

  it('counts a missed attempt for nothing, however heavy', () => {
    expect(liftBest([missed(300, 'bench'), good(100, 'bench'), null])).toEqual(good(100, 'bench'));
    expect(liftBest([missed(300, 'bench'), null, null])).toBeNull();
    expect(liftBest([null, null, null])).toBeNull();
  });

  it('keeps the earlier of two equal good attempts', () => {
    const first = good(100, 'low_bar_squat');
    const second = good(100, 'high_bar_squat');
    expect(liftBest([first, second, null])).toBe(first);
  });

  it('totals the three bests, to the centigram', () => {
    expect(meetTotal(nationals)).toBe(600);
    expect(meetTotal(regionals)).toBe(605);
    const odd = meetWith('2026-01-01-aaaa', {
      squat: [good(100.1, 'low_bar_squat'), null, null],
      bench: [good(50.2, 'bench'), null, null],
      deadlift: [good(150.3, 'sumo_deadlift'), null, null],
    });
    expect(meetTotal(odd)).toBe(300.6);
  });

  it('has no total while any lift has no good attempt', () => {
    expect(meetTotal(meetOf('2026-01-01-aaaa'))).toBeNull();
    const bombed = meetWith('2026-01-01-aaaa', {
      squat: [good(200, 'low_bar_squat'), null, null],
      bench: [missed(130, 'bench'), missed(130, 'bench'), missed(130, 'bench')],
      deadlift: [good(240, 'sumo_deadlift'), null, null],
    });
    expect(meetTotal(bombed)).toBeNull();
    expect(totalText(null)).toBe('No total');
    expect(totalText(600)).toBe('600 kg');
  });
});

describe('across meets', () => {
  const meets = [regionals, nationals];

  it('lists the newest first', () => {
    expect(meetsNewestFirst(meets).map((m) => m.id)).toEqual([nationals.id, regionals.id]);
    const sameDay = [meetOf('2026-05-16-aaaa'), meetOf('2026-05-16-zzzz')];
    expect(meetsNewestFirst(sameDay).map((m) => m.id)).toEqual([
      '2026-05-16-zzzz',
      '2026-05-16-aaaa',
    ]);
  });

  it('finds the heaviest good attempt of a lift, whichever stance', () => {
    expect(bestOfLift(meets, 'deadlift')).toMatchObject({
      kg: 260,
      exercise_id: 'conventional_deadlift',
      date: '2025-11-02',
      meet: 'Regionals',
    });
    expect(bestOfLift(meets, 'squat')).toMatchObject({ kg: 210, date: '2026-05-16' });
    expect(bestOfLift([], 'squat')).toBeNull();
  });

  it('finds the heaviest of one exercise, sumo and conventional apart', () => {
    expect(bestOfExercise(meets, 'sumo_deadlift')).toMatchObject({ kg: 252.5 });
    expect(bestOfExercise(meets, 'conventional_deadlift')).toMatchObject({ kg: 260 });
    expect(bestOfExercise(meets, 'high_bar_squat')).toBeNull();
  });

  it('keeps the earlier meet when two lifted the same', () => {
    const later = meetWith('2026-09-01-aaaa', { bench: [good(140, 'bench'), null, null] });
    expect(bestOfExercise([later, regionals], 'bench')?.date).toBe('2025-11-02');
  });

  it('finds the best total, which is a meet’s own and never a mix of two', () => {
    expect(bestTotal(meets)).toEqual({
      kg: 605,
      date: '2025-11-02',
      meet_id: regionals.id,
      meet: 'Regionals',
    });
    expect(bestTotal([meetOf('2026-01-01-aaaa')])).toBeNull();
  });

  it('summarises each lift’s best, naming a stance once there are two', () => {
    const summary = meetsSummary(meets, library);
    expect(summary.lifts.map((l) => [l.lift, l.best?.kg])).toEqual([
      ['squat', 210],
      ['bench', 140],
      ['deadlift', 260],
    ]);
    // Two stances of the deadlift were made good; the squat and bench have one each.
    expect(summary.lifts[2].best?.exercise).toBe('Conventional Deadlift');
    expect(summary.lifts[0].best?.exercise).toBeNull();
    expect(summary.total?.kg).toBe(605);
  });

  it('summarises nothing for no meets', () => {
    const summary = meetsSummary([], library);
    expect(summary.lifts.every((l) => l.best === null)).toBe(true);
    expect(summary.total).toBeNull();
    expect(summary.theoretical).toBeNull();
    expect(summary.latest).toBeNull();
  });

  it('holds the latest meet lifted against the bests, once there is a second', () => {
    expect(meetsSummary([regionals], library).latest).toBeNull();
    // One entered without its attempts has nothing to compare.
    const bare = meetOf('2026-09-01-aaaa');
    const summary = meetsSummary([...meets, bare], library);
    expect(summary.latest).toEqual({ meet: nationals, total: 600 });
    expect(summary.lifts.map((l) => [l.latest?.kg, l.latest?.exercise])).toEqual([
      [210, null],
      [137.5, null],
      [252.5, 'Sumo Deadlift'],
    ]);
    const bombed = meetWith('2026-09-02-aaaa', {
      bench: [missed(140, 'bench'), null, null],
    });
    const after = meetsSummary([...meets, bombed], library);
    expect(after.latest?.total).toBeNull();
    expect(after.lifts.every((l) => l.latest === null)).toBe(true);
  });

  it('says how each lift was done only where there is more than one way', () => {
    expect(meetStances(nationals, meets, library)).toEqual({
      squat: null,
      bench: null,
      deadlift: 'Sumo',
    });
    expect(meetStances(regionals, meets, library).deadlift).toBe('Conventional');
    expect(meetStances(nationals, [nationals], library).deadlift).toBeNull();
    // A missed attempt was lifted that way too.
    const missedOnly = meetWith('2026-09-02-aaaa', {
      deadlift: [missed(250, 'conventional_deadlift'), null, null],
    });
    expect(meetStances(nationals, [nationals, missedOnly], library).deadlift).toBe('Sumo');
  });

  it('gives the theoretical total beside the best total, from the same summary', () => {
    const summary = meetsSummary(meets, library);
    expect(summary.theoretical).toBe(610);
    expect(summary.total?.kg).toBe(605);
  });

  it('has a theoretical total from each lift’s best, across meets, and null without all three', () => {
    // Squat 210 from Nationals, bench 140 from Regionals, deadlift 260 from Regionals.
    expect(theoreticalTotal(meets)).toBe(610);
    expect(theoreticalTotal([regionals])).toBe(605);
    // Nationals alone: 210 + 137.5 + 252.5.
    expect(theoreticalTotal([nationals])).toBe(600);
    expect(theoreticalTotal([])).toBeNull();
    const noDeadlift = meetWith('2027-01-01-aaaa', {
      squat: [good(220, 'low_bar_squat'), null, null],
      bench: [good(140, 'bench'), null, null],
    });
    // A squat of 220 now beats 210; the missing deadlift changes nothing.
    expect(theoreticalTotal([...meets, noDeadlift])).toBe(620);
    expect(theoreticalTotal([noDeadlift])).toBeNull();
    const bombedDeadlift = meetWith('2027-01-01-aaaa', {
      squat: [good(220, 'low_bar_squat'), null, null],
      bench: [good(140, 'bench'), null, null],
      deadlift: [missed(300, 'sumo_deadlift'), null, null],
    });
    expect(theoreticalTotal([bombedDeadlift])).toBeNull();
  });

  it('keeps a theoretical total to the centigram, as a meet’s total is', () => {
    const odd = meetWith('2026-01-01-aaaa', {
      squat: [good(200, 'low_bar_squat'), null, null],
      bench: [good(137.5, 'bench'), null, null],
      deadlift: [good(275, 'sumo_deadlift'), null, null],
    });
    expect(theoreticalTotal([odd])).toBe(612.5);
  });

  it('writes a reference max’s “at a meet” line', () => {
    expect(meetBestLine('bench', meets, library)).toEqual({
      kg: 140,
      date: '2025-11-02',
      exercise: null,
      meet: 'Regionals',
    });
    expect(meetBestLine('deadlift', meets, library)?.exercise).toBe('Conventional Deadlift');
    expect(meetBestLine('squat', [], library)).toBeNull();
  });

  it('says for the index how many there were and the best total', () => {
    expect(meetsLine([], today)).toEqual({ value: 'None yet', detail: '' });
    expect(meetsLine([meetOf('2026-01-01-aaaa')], today).detail).toBe('1 past meet');
    expect(meetsLine(meets, today)).toEqual({
      value: '',
      detail: '2 past meets, best total 605 kg',
    });
  });
});

describe('a meet to come', () => {
  const soon = meetOf('2026-11-15-aaaa', { name: 'Open' });
  const later = meetOf('2027-05-01-aaaa', { name: 'Nationals' });

  it('stands apart from those lifted, the soonest first', () => {
    const all = [later, nationals, soon, regionals];
    expect(meetsAhead(all, today)).toEqual([soon, later]);
    expect(meetsBehind(all, today)).toEqual([nationals, regionals]);
  });

  it('is still to come on its day, until it has an attempt', () => {
    const now = meetWith('2026-10-04-aaaa', {});
    expect(meetsAhead([now], today)).toEqual([now]);
    const begun = meetWith('2026-10-04-aaaa', { squat: [good(200, 'low_bar_squat'), null, null] });
    expect(meetsAhead([begun], today)).toEqual([]);
    expect(meetsBehind([begun], today)).toEqual([begun]);
  });

  it('says how far off it is, on the index too', () => {
    expect(untilText('2026-10-04', today)).toBe('Today');
    expect(untilText('2026-10-05', today)).toBe('Tomorrow');
    expect(untilText('2026-11-15', today)).toBe('In 42 days');
    // What was lifted is still worth knowing with one ahead.
    expect(meetsLine([nationals, later, soon], today)).toEqual({
      value: 'In 42 days',
      detail: '1 past meet, best total 600 kg',
    });
    expect(meetsLine([soon], today)).toEqual({ value: 'In 42 days', detail: '' });
  });
});

describe('naming a meet', () => {
  it('uses its name, else its day', () => {
    expect(meetTitle(nationals)).toBe('Nationals 2026');
    expect(meetTitle(meetOf('2026-05-16-8mzt'))).toMatch(/16 May 2026/);
  });

  it('says when and where, with the year once it is not this one', () => {
    expect(meetWhen(nationals, today)).toBe('16 May, Lisbon');
    expect(meetWhen(regionals, today)).toBe('2 November 2025');
  });

  it('reads a lift’s attempts out, each good or missed', () => {
    expect(attemptsSpoken(nationals, 'squat')).toBe('Squat 200 good, 215 missed, 210 good');
    expect(attemptsSpoken(meetOf('2026-05-16-8mzt'), 'squat')).toBeNull();
  });

  it('says what it came to', () => {
    expect(meetSaid(nationals)).toBe('Nationals 2026, 600 kg');
    expect(meetSaid({ ...nationals, name: 'Open' })).toBe('Open, 600 kg');
    expect(meetSaid(meetWith('2026-05-16-8mzt', {}, { name: 'Open' }))).toBe('Open');
  });
});

describe('the exercises an attempt can be of', () => {
  it('are the competition-tier exercises of the lift, each stance its own', () => {
    expect(meetExercises(library, 'squat').map((e) => e.id)).toEqual([
      'low_bar_squat',
      'high_bar_squat',
    ]);
    expect(meetExercises(library, 'bench').map((e) => e.id)).toEqual(['bench']);
    expect(
      meetExercises(library, 'deadlift')
        .map((e) => e.id)
        .sort(),
    ).toEqual(['conventional_deadlift', 'sumo_deadlift']);
  });

  describe('starting each row on the usual one', () => {
    const none = { squat: '', bench: '', deadlift: '' };

    it('is the library’s first record-keeping stance with nothing to go on', () => {
      expect(usualExercises([], [], library)).toEqual({
        squat: 'low_bar_squat',
        bench: 'bench',
        deadlift: 'conventional_deadlift',
      });
      expect(usualExercises([], [], [])).toEqual(none);
    });

    it('is the one trained most, when the lifter trains another', () => {
      const highBar = byId('high_bar_squat');
      const sessions = [
        lifted({
          date: '2026-09-01',
          work: [
            [
              highBar,
              [
                { load: 100, reps: 5, rpe: 8 },
                { load: 100, reps: 5, rpe: 8 },
              ],
            ],
          ],
        }),
        lifted({ date: '2026-09-03', work: [[squat, [{ load: 140, reps: 5, rpe: 8 }]]] }),
      ];
      expect(usualExercises([], sessions, library).squat).toBe('high_bar_squat');
    });

    it('does not count warm-ups as training', () => {
      const sessions = [
        lifted({
          date: '2026-09-01',
          work: [[byId('sumo_deadlift'), [{ load: 100, reps: 5, warmup: true }]]],
        }),
      ];
      expect(usualExercises([], sessions, library).deadlift).toBe('conventional_deadlift');
    });

    it('is the one used at the latest meet, before anything trained', () => {
      const sessions = [
        lifted({ date: '2026-09-01', work: [[squat, [{ load: 140, reps: 5, rpe: 8 }]]] }),
      ];
      expect(usualExercises([regionals, nationals], sessions, library).deadlift).toBe(
        'sumo_deadlift',
      );
    });
  });
});

describe('the editor’s form', () => {
  const usual = { squat: 'low_bar_squat', bench: 'bench', deadlift: 'conventional_deadlift' };

  it('starts today, with nothing taken and each row on its usual exercise', () => {
    const form = blankForm(today, usual);
    expect(form.date).toBe(today);
    expect(rowExercise(form, 'squat')).toBe('low_bar_squat');
    expect(rowExercise(form, 'deadlift')).toBe('conventional_deadlift');
    expect(form.lifts.bench.map((a) => a.kg)).toEqual(['', '', '']);
    expect(meetProblem(form, library, today)).toMatchObject({
      field: 'name',
      text: expect.stringContaining('at least one attempt') as string,
    });
  });

  it('holds a saved meet, and gives it back unchanged', () => {
    const form = formFrom(nationals, usual);
    expect(form.lifts.squat.map((a) => [a.kg, a.good])).toEqual([
      ['200', true],
      ['215', false],
      ['210', true],
    ]);
    expect(rowExercise(form, 'deadlift')).toBe('sumo_deadlift');
    expect(meetProblem(form, library, today)).toBeNull();
    expect(meetFrom(form, nationals)).toEqual(nationals);
  });

  it('writes a meet the file format reads back', () => {
    const form = formFrom(nationals, usual);
    const meet = meetFrom(
      { ...form, name: '  Open  ', placing: ' 3 ', bodyweight: '82,6' },
      nationals,
    );
    expect(meet).toMatchObject({ name: 'Open', placing: 3, bodyweight_kg: 82.6 });
    expect(parseMeet(serializeMeet(meet))).toEqual(meet);
  });

  it('makes an attempt with no weight no attempt, whatever its toggle says', () => {
    const form = blankForm(today, usual);
    form.name = 'Open';
    form.lifts.bench[0].kg = '120';
    form.lifts.bench[1].good = false;
    const meet = meetFrom(form, nationals);
    expect(meet.lifts.bench).toEqual([good(120, 'bench'), null, null]);
    expect(meet.lifts.squat).toEqual([null, null, null]);
  });

  it('turns empty metadata into null', () => {
    const form = { ...blankForm(today, usual), name: 'Open' };
    expect(meetFrom(form, nationals)).toMatchObject({
      location: null,
      federation: null,
      weight_class: null,
      equipment: null,
      bodyweight_kg: null,
      placing: null,
      notes: null,
    });
  });

  it('keeps the meet’s identity, so its id never changes with its date', () => {
    const form = { ...formFrom(nationals, usual), date: '2026-05-17' };
    expect(meetFrom(form, nationals)).toMatchObject({ id: nationals.id, date: '2026-05-17' });
  });

  it('moves a whole row to another exercise', () => {
    const form = withRowExercise(formFrom(nationals, usual), 'squat', 'high_bar_squat');
    expect(form.lifts.squat.map((a) => a.exerciseId)).toEqual(Array(3).fill('high_bar_squat'));
    expect(meetFrom(form, nationals).lifts.squat.map((a) => a?.exercise_id)).toEqual(
      Array(3).fill('high_bar_squat'),
    );
    expect(rowExercise(form, 'bench')).toBe('bench');
  });

  describe('says what is wrong', () => {
    const named = { ...blankForm(today, usual), name: 'Open' };
    const withAttempt = (lift: 'squat' | 'bench' | 'deadlift', kg: string, exerciseId?: string) => {
      const form = structuredClone(named);
      form.lifts[lift][1].kg = kg;
      if (exerciseId) form.lifts[lift][1].exerciseId = exerciseId;
      return form;
    };

    it('about the date', () => {
      expect(meetProblem({ ...named, date: '' }, library, today)?.field).toBe('date');
    });

    it('about a meet to come only when it has attempts, or no name', () => {
      const ahead = { ...named, date: '2026-12-01' };
      expect(meetProblem(ahead, library, today)).toBeNull();
      expect(meetProblem({ ...ahead, name: '' }, library, today)?.field).toBe('name');
      const early = { ...withAttempt('squat', '200'), date: '2026-12-01' };
      expect(meetProblem(early, library, today)?.field).toBe('date');
    });

    it('about a weight, naming the attempt', () => {
      expect(meetProblem(withAttempt('squat', 'heavy'), library, today)).toMatchObject({
        field: 'squat-2',
        text: expect.stringContaining('Squat 2') as string,
      });
      expect(meetProblem(withAttempt('bench', '12'), library, today)?.text).toMatch(
        /between 20 and 700/,
      );
      expect(meetProblem(withAttempt('bench', '120'), library, today)).toBeNull();
    });

    it('about an exercise that is not that lift’s', () => {
      expect(meetProblem(withAttempt('squat', '200', 'bench'), library, today)).toMatchObject({
        field: 'squat-2',
        text: expect.stringContaining('Squat 2') as string,
      });
      expect(
        meetProblem(withAttempt('deadlift', '200', 'sumo_deadlift'), library, today),
      ).toBeNull();
      // An exercise of a lift taken is the only one checked: an empty slot is not an attempt.
      const empty = structuredClone(named);
      empty.lifts.squat[0].exerciseId = 'bench';
      expect(meetProblem(empty, library, today)).toBeNull();
    });

    it('about bodyweight and placing', () => {
      expect(meetProblem({ ...named, bodyweight: '8' }, library, today)?.field).toBe('bodyweight');
      expect(meetProblem({ ...named, bodyweight: '82.6' }, library, today)).toBeNull();
      for (const placing of ['0', '1.5', 'first', '-2']) {
        expect(meetProblem({ ...named, placing }, library, today)?.field, placing).toBe('placing');
      }
      expect(meetProblem({ ...named, placing: '12' }, library, today)).toBeNull();
    });
  });
});

describe('a form kept unsaved', () => {
  const form = formFrom(nationals, {
    squat: 'low_bar_squat',
    bench: 'bench',
    deadlift: 'sumo_deadlift',
  });

  it('comes back as it was, for a new meet or one being changed', () => {
    for (const draft of [
      { id: null, form },
      { id: nationals.id, form },
    ]) {
      expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    }
  });

  it('is nothing when there is none, or it is not one', () => {
    for (const text of [null, '', 'nonsense', '{}', 'null', '{"id":null,"form":{}}']) {
      expect(parseDraft(text), String(text)).toBeNull();
    }
    const short = { id: null, form: { ...form, lifts: { ...form.lifts, bench: [] } } };
    expect(parseDraft(JSON.stringify(short))).toBeNull();
  });
});
