import { addDays } from '../metrics/dates';
import { loadFactor } from '../metrics/rpe-chart';
import type { Interval, IsoDate, LoadUnit } from '../model/primitives';
import type {
  BodyweightEntry,
  ManualRecord,
  Meet,
  MeetAttempts,
  OneRmEntry,
  PerformedSet,
  ProgramLabel,
  Session,
  Template,
} from '../model/records';
import type { CompetitionLift } from '../model/taxonomy';
import { fromTemplate, localDate, newSession, setDate } from '../ui/session';

/**
 * A made-up lifter's log, for `npm run demo`: enough of everything that no
 * screen is empty. Fifteen weeks of a program up to today, today and the nine days
 * after it planned, three meets (one ahead), weigh-ins, maxes, records typed in by
 * hand, and a template or two outside any program.
 *
 * It is dated from the day it is asked for, and the same day always gives the same
 * log, so that two looks at a screen can be compared.
 */
export interface DemoLog {
  sessions: Session[];
  templates: Template[];
  meets: Meet[];
  bodyweights: BodyweightEntry[];
  oneRms: OneRmEntry[];
  manualRecords: ManualRecord[];
}

/** How long ago the program began. Today is day 1 of its sixteenth week. */
const WEEKS = 15;
const PROGRAM = 'Road to Nemea';
const DEVICE = 'demo';

/** The days of a program week that are trained, counted from its first. */
const DAYS = [0, 2, 4, 5];

type Planned = Template['exercises'][number];
type PlannedSet = Planned['prescribed'][number];

interface Week {
  block: number;
  /** Within its block. */
  week: number;
  /** The comp lifts' top set. */
  reps: number;
  rpe: number;
  backoffs: number;
  deload: boolean;
}

/** Three blocks: volume, strength, and the peak the lifter is in. */
function weekOf(n: number): Week {
  const [block, start, length, reps, backoffs] =
    n < 6 ? [1, 0, 6, 6, 4] : n < 12 ? [2, 6, 6, 4, 3] : [3, 12, 6, 2, 3];
  const week = n - start + 1;
  const deload = week === length;
  return {
    block,
    week,
    reps,
    rpe: deload ? 6 : Math.min(9, 7 + 0.5 * (week - 1)),
    backoffs: deload ? 1 : backoffs,
    deload,
  };
}

const exactly = (n: number): Interval => [n, n];
const range = (a: number, b: number): Interval => [a, b];

const byFeel = (reps: Interval, rpe: number): PlannedSet => ({
  reps,
  rpe: exactly(rpe),
  load: { kind: 'weight', weight: { mode: 'rpe_driven' } },
  is_warmup: false,
  notes: null,
});
const atPercent = (reps: number, pct: number, lift: CompetitionLift, rpe: number): PlannedSet => ({
  reps: exactly(reps),
  rpe: range(rpe - 1, rpe),
  load: { kind: 'weight', weight: { mode: 'pct_1rm', pct: exactly(pct), lift } },
  is_warmup: false,
  notes: null,
});
const atWeight = (reps: Interval, kg: number, rpe: number): PlannedSet => ({
  reps,
  rpe: exactly(rpe),
  load: { kind: 'weight', weight: { mode: 'absolute', kg: exactly(kg) } },
  is_warmup: false,
  notes: null,
});
const withAdded = (reps: Interval, kg: number, rpe: number): PlannedSet => ({
  reps,
  rpe: exactly(rpe),
  load: { kind: 'weight', weight: { mode: 'bw_plus', added_kg: exactly(kg) } },
  is_warmup: false,
  notes: null,
});
const held = (seconds: number): PlannedSet => ({
  reps: null,
  rpe: null,
  load: { kind: 'time', seconds: exactly(seconds) },
  is_warmup: false,
  notes: null,
});
const sets = (n: number, set: PlannedSet): PlannedSet[] => Array.from({ length: n }, () => set);

/** A day of the program: what its template asks for. */
function plan(n: number, day: number): { name: string; exercises: Planned[] } {
  const w = weekOf(n);
  const light = w.deload ? 1 : 0;
  const comp = (exercise_id: string, lift: CompetitionLift): Planned => ({
    exercise_id,
    rest_s: 240,
    prescribed: [
      byFeel(exactly(w.reps), w.rpe),
      ...sets(w.backoffs, atPercent(w.reps, percentOf(w, lift), lift, w.rpe)),
    ],
  });
  const days = [
    {
      name: 'Squat and bench',
      exercises: [
        comp('low_bar_squat', 'squat'),
        comp('bench', 'bench'),
        {
          exercise_id: 'romanian_deadlift',
          rest_s: 150,
          prescribed: sets(3 - light, byFeel(range(6, 8), 7.5)),
        },
        { exercise_id: 'plank', rest_s: 60, prescribed: sets(3 - light, held(60)) },
      ],
    },
    {
      name: 'Deadlift',
      exercises: [
        comp('sumo_deadlift', 'deadlift'),
        {
          exercise_id: 'overhead_press',
          rest_s: 150,
          prescribed: sets(3 - light, byFeel(range(6, 8), 8)),
        },
        {
          exercise_id: 'chest_supported_row',
          rest_s: 120,
          prescribed: sets(4 - 2 * light, byFeel(range(8, 10), 8)),
        },
        {
          exercise_id: 'hanging_leg_raise',
          rest_s: 90,
          prescribed: sets(3 - light, withAdded(range(10, 12), 0, 8)),
        },
      ],
    },
    {
      name: 'Bench and back',
      exercises: [
        {
          exercise_id: w.block === 1 ? 'spoto_press' : 'larsen_press',
          rest_s: 180,
          prescribed: sets(w.deload ? 2 : 4, byFeel(exactly(w.reps + 1), w.rpe - 0.5)),
        },
        {
          exercise_id: 'dips',
          rest_s: 120,
          prescribed: sets(3 - light, withAdded([8, null], 15, 9)),
        },
        {
          exercise_id: 'lat_pulldown',
          rest_s: 90,
          prescribed: sets(4 - light, byFeel(range(10, 12), 8)),
        },
        {
          exercise_id: 'hammer_curl',
          rest_s: 60,
          prescribed: sets(3 - light, byFeel(range(10, 15), 9)),
        },
      ],
    },
    {
      name: 'Pauses',
      exercises: [
        {
          exercise_id: 'paused_squat',
          rest_s: 210,
          prescribed: sets(w.deload ? 2 : 3, byFeel(exactly(Math.max(3, w.reps - 1)), w.rpe - 0.5)),
        },
        {
          exercise_id: 'deficit_deadlift',
          rest_s: 210,
          prescribed: sets(w.deload ? 1 : 3, byFeel(exactly(Math.max(3, w.reps - 1)), w.rpe - 0.5)),
        },
        {
          exercise_id: 'leg_extension',
          rest_s: 90,
          prescribed: sets(3 - light, byFeel(range(12, 15), 9)),
        },
      ],
    },
  ];
  return days[day];
}

/** The back-offs' share of the reference max: a step under the top set. */
function percentOf(w: Week, lift: CompetitionLift): number {
  const top = loadFactor(w.rpe, w.reps) ?? 0.8;
  return Math.round((top - (lift === 'bench' ? 0.05 : 0.07)) * 200) / 200;
}

/** What the lifter could do on the program's first day and can do today, for one rep, in kilograms. */
const MAXES: Record<string, [number, number]> = {
  low_bar_squat: [176, 196],
  bench: [118, 128],
  sumo_deadlift: [212, 231],
  romanian_deadlift: [165, 180],
  overhead_press: [72, 78],
  chest_supported_row: [96, 108],
  hanging_leg_raise: [12, 22],
  spoto_press: [110, 116],
  larsen_press: [112, 121],
  dips: [45, 58],
  lat_pulldown: [19, 22],
  hammer_curl: [26, 30],
  paused_squat: [160, 180],
  deficit_deadlift: [192, 210],
  leg_extension: [95, 110],
};
/** The reference maxes the percentages are of, entered before each block. */
const REFERENCE: [number, Record<CompetitionLift, number>][] = [
  [-1, { squat: 175, bench: 117.5, deadlift: 210 }],
  [6 * 7 - 1, { squat: 182.5, bench: 120, deadlift: 217.5 }],
  [12 * 7 - 1, { squat: 190, bench: 125, deadlift: 225 }],
];
const MACHINE: Record<string, LoadUnit> = { lat_pulldown: 'pins', hammer_curl: 'lb' };
const STEP: Record<LoadUnit, number> = { kg: 2.5, lb: 5, pins: 1 };
const LB = 2.2046226218;

export function demoLog(now: Date): DemoLog {
  const today = localDate(now);
  const { timeZone: tz } = Intl.DateTimeFormat().resolvedOptions();
  const first = addDays(today, -7 * WEEKS);
  const dayAt = (n: number) => addDays(first, n);

  // Any fixed sequence will do: it makes the log look lived in, and the same every time.
  let seed = 20;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let made = 0;
  const newId = () => `d${(made++).toString(36)}`;
  const at = (date: IsoDate, h: number, m = 0) => {
    const [y, mo, d] = date.split('-').map(Number);
    return new Date(y, mo - 1, d, h, m).toISOString();
  };

  const label = (n: number, day: number, date: IsoDate): ProgramLabel => {
    const w = weekOf(n);
    const weekday = new Date(`${date}T12:00`).toLocaleDateString('en', { weekday: 'long' });
    return {
      name: PROGRAM,
      block: w.block,
      week: w.week,
      day: day + 1,
      weekday: weekday.toLowerCase(),
    };
  };
  const template = (n: number, day: number): Template => {
    const { name, exercises } = plan(n, day);
    const w = weekOf(n);
    const date = dayAt(7 * n + DAYS[day]);
    return {
      id: `day-${w.block}-${w.week}-${day + 1}-dem0`,
      name,
      intention: w.deload ? 'Leave fresher than you came.' : INTENTIONS[day],
      label: label(n, day, date),
      exercises,
      created_at: at(first, 9),
      updated_at: at(first, 9),
    };
  };
  const planned = (n: number, day: number): Session => {
    const date = dayAt(7 * n + DAYS[day]);
    const blank = newSession({
      id: `${date}-dem0`,
      at: new Date(at(first, 9)),
      tz,
      deviceId: DEVICE,
      planned: true,
    });
    return fromTemplate(setDate(blank, date), template(n, day), newId);
  };

  const reference = (day: number, lift: CompetitionLift) =>
    [...REFERENCE].reverse().find(([from]) => from <= day)![1][lift];
  const roundTo = (x: number, unit: LoadUnit) =>
    Math.round(Math.round(x / STEP[unit]) * STEP[unit] * 100) / 100;

  /** One planned set, done as a lifter does it: near what was asked, and not always on it. */
  function perform(set: PerformedSet, asked: PlannedSet, id: string, day: number, tired: number) {
    const rpe = asked.rpe?.[1] ?? 8;
    if (asked.load.kind === 'time') {
      const seconds = (asked.load.seconds[0] ?? 60) - (tired > 1 ? 10 : 0);
      return { ...set, state: 'done' as const, load: { kind: 'time' as const, seconds } };
    }
    const unit = MACHINE[id] ?? 'kg';
    const [from, to] = MAXES[id];
    const t = day / (7 * WEEKS);
    // Progress that is not a straight line: a wave over the blocks, and a bad day now and then.
    const max =
      (from + (to - from) * t) * (1 + 0.012 * Math.sin(day / 6)) * (chance() < 0.07 ? 0.95 : 1);
    const reps = asked.reps
      ? (asked.reps[1] ?? asked.reps[0]! + 2) -
        (tired > 1 && asked.reps[0] !== asked.reps[1] ? 1 : 0)
      : 8;
    const weight = asked.load.kind === 'weight' ? asked.load.weight : null;
    const kg =
      weight?.mode === 'pct_1rm'
        ? weight.pct[0]! * reference(day, weight.lift)
        : (loadFactor(rpe, Math.min(12, reps)) ?? 0.65) * max;
    const value = Math.max(0, roundTo(unit === 'lb' ? kg * LB : kg, unit));
    const felt = Math.min(10, Math.max(5, rpe + 0.5 * Math.round(tired / 2 + chance() - 0.6)));
    return {
      ...set,
      state: 'done' as const,
      reps,
      rpe: felt,
      load: { kind: 'weight' as const, value, unit },
    };
  }

  function done(n: number, day: number): Session {
    const s = planned(n, day);
    const dayNumber = 7 * n + DAYS[day];
    const start = at(s.date, 18, 5 + Math.floor(chance() * 40));
    let minutes = 12;
    const exercises = s.exercises.map((e, i) => {
      const working = e.performed.map((set, k) => {
        minutes += (e.rest_s ?? 120) / 60 + 1;
        return perform(set, e.prescribed[k], e.exercise_id, dayNumber, k) as PerformedSet;
      });
      // Warm-ups for what opens the day.
      const top = working[0]?.load;
      const ramp =
        i === 0 && top?.kind === 'weight'
          ? [
              [20, 8],
              [roundTo(top.value * 0.45, 'kg'), 5],
              [roundTo(top.value * 0.65, 'kg'), 3],
              [roundTo(top.value * 0.82, 'kg'), 1],
            ].map(([value, reps]): PerformedSet => {
              minutes += 2;
              return {
                id: newId(),
                prescribed_id: null,
                state: 'done',
                reps,
                rpe: null,
                load: { kind: 'weight', value, unit: 'kg' },
                is_warmup: true,
                notes: null,
              };
            })
          : [];
      return { ...e, performed: [...ramp, ...working], notes: null as string | null };
    });
    const session: Session = {
      ...s,
      started_at: start,
      ended_at: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
      time_precision: 'instant',
      bodyweight_kg: day === 2 ? weighed(dayNumber) : null,
      exercises,
      updated_at: start,
    };
    return touched(session, n, day);
  }

  /** What makes a log a lifter's: remarks, a set left out, a session cut short. */
  function touched(session: Session, n: number, day: number): Session {
    const note = NOTES[`${n}:${day}`];
    if (note) session = { ...session, notes: note };
    if (n === 9 && day === 1) {
      const last = session.exercises[3];
      last.performed = last.performed.map((x) => ({
        ...x,
        state: 'skipped',
        reps: null,
        rpe: null,
        load: null,
      }));
    }
    if (n === 13 && day === 0)
      session.exercises[0].notes = 'Belt one hole tighter. Walkout in two steps.';
    if (n === WEEKS - 1 && day === 3) {
      // Left early: two sets never said what became of them.
      const e = session.exercises[2];
      e.performed = e.performed.map((x, i) =>
        i ? { ...x, state: 'pending', reps: null, rpe: null, load: null } : x,
      );
    }
    return session;
  }

  const weighed = (day: number) =>
    Math.round((84.6 - (1.8 * day) / (7 * WEEKS) + Math.sin(day) * 0.25) * 10) / 10;

  const sessions: Session[] = [];
  for (let n = 0; n <= WEEKS + 1; n++) {
    // Two days missed, as happens.
    for (const day of DAYS.keys()) {
      if ((n === 4 && day === 3) || (n === 10 && day === 2)) continue;
      sessions.push(n < WEEKS ? done(n, day) : planned(n, day));
    }
  }

  const loose = (
    id: string,
    name: string,
    intention: string | null,
    exercises: Planned[],
  ): Template => ({
    id,
    name,
    intention,
    label: { name: null, block: null, week: null, day: null, weekday: null },
    exercises,
    created_at: at(first, 9),
    updated_at: at(first, 9),
  });
  const templates: Template[] = [
    ...[12, 13, 14, 15, 16, 17].flatMap((n) => [...DAYS.keys()].map((day) => template(n, day))),
    loose('openers-dem0', 'Openers', 'Three singles, as on the platform. Nothing else.', [
      { exercise_id: 'low_bar_squat', rest_s: 300, prescribed: [atWeight(exactly(1), 177.5, 7)] },
      { exercise_id: 'bench', rest_s: 300, prescribed: [atWeight(exactly(1), 115, 7)] },
      { exercise_id: 'sumo_deadlift', rest_s: 300, prescribed: [atWeight(exactly(1), 207.5, 7)] },
    ]),
    loose('hotel-gym-dem0', 'Hotel gym', null, [
      {
        exercise_id: 'bulgarian_split_squat',
        rest_s: 120,
        prescribed: sets(3, byFeel(range(8, 12), 8)),
      },
      { exercise_id: 'db_bench', rest_s: 120, prescribed: sets(4, byFeel(range(8, 12), 8)) },
      {
        exercise_id: 'single_arm_db_row',
        rest_s: 90,
        prescribed: sets(4, byFeel(range(8, 12), 8)),
      },
      { exercise_id: 'plank', rest_s: 60, prescribed: sets(3, held(60)) },
    ]),
  ];

  const attempts = (exercise_id: string, ...kgs: [number, boolean][]) =>
    [0, 1, 2].map((i) =>
      kgs[i] ? { exercise_id, weight_kg: kgs[i][0], good: kgs[i][1] } : null,
    ) as MeetAttempts;
  const meet = (date: IsoDate, over: Partial<Meet>): Meet => ({
    id: `${date}-dem0`,
    date,
    name: null,
    location: null,
    federation: 'Panhellenic',
    weight_class: '83 kg',
    equipment: 'Raw',
    bodyweight_kg: null,
    placing: null,
    notes: null,
    lifts: { squat: attempts(''), bench: attempts(''), deadlift: attempts('') },
    created_at: at(date, 20),
    updated_at: at(date, 20),
    device_id: DEVICE,
    ...over,
  });
  const meets: Meet[] = [
    meet(addDays(today, -520), {
      name: 'Isthmian Novice',
      location: 'Corinth',
      bodyweight_kg: 82.4,
      placing: 4,
      lifts: {
        squat: attempts('high_bar_squat', [140, true], [150, true], [157.5, false]),
        bench: attempts('bench', [95, true], [100, true], [105, true]),
        deadlift: attempts('conventional_deadlift', [180, true], [192.5, true], [200, false]),
      },
    }),
    meet(addDays(today, -190), {
      name: 'Delphi Open',
      location: 'Delphi',
      bodyweight_kg: 82.7,
      placing: 2,
      notes: 'Second squat was high. Third pull moved.',
      lifts: {
        squat: attempts('low_bar_squat', [165, true], [175, false], [175, true]),
        bench: attempts('bench', [107.5, true], [112.5, true], [117.5, false]),
        deadlift: attempts('sumo_deadlift', [195, true], [207.5, true], [215, true]),
      },
    }),
    meet(addDays(today, 24), { name: 'Nemea Classic', location: 'Nemea' }),
  ];

  const bodyweights: BodyweightEntry[] = [];
  for (let day = -60; day <= 7 * WEEKS - 2; day += 3) {
    bodyweights.push({
      date: dayAt(day),
      weight_kg: weighed(day),
      source: day % 2 ? 'manual' : 'import',
    });
  }
  const oneRms: OneRmEntry[] = REFERENCE.flatMap(([day, kgs]) =>
    (['squat', 'bench', 'deadlift'] as const).map((lift) => ({
      date: dayAt(day),
      lift,
      weight_kg: kgs[lift],
      note: null,
    })),
  );
  const manualRecords: ManualRecord[] = [
    {
      source: 'manual',
      exercise_id: 'low_bar_squat',
      reps: 1,
      weight_kg: 182.5,
      date: addDays(today, -160),
      rpe: 9.5,
      context: 'Mock meet',
    },
    {
      source: 'manual',
      exercise_id: 'bench',
      reps: 1,
      weight_kg: 120,
      date: addDays(today, -160),
      rpe: 9.5,
      context: 'Mock meet',
    },
  ];
  return { sessions, templates, meets, bodyweights, oneRms, manualRecords };
}

const INTENTIONS = [
  'One heavy set, then back off and own the positions.',
  'Patient off the floor. Stop if the back rounds.',
  'Feet up, pause every rep.',
  'Three full seconds in the hole.',
];

/** By week and day, counted from nought. */
const NOTES: Record<string, string> = {
  '2:0': 'Slept five hours. Everything felt a step heavier.',
  '6:1': 'New shoes. Grip held without chalk.',
  '9:1': 'Left shoulder tight, no hanging.',
  '11:3': 'Deload done. Knees happy again.',
  '13:0': 'Best squat day in months.',
  '14:3': 'Gym closed early.',
};
