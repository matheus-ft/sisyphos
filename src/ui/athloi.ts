import type {
  BodyweightEntry,
  Exercise,
  Id,
  IsoDate,
  Meet,
  PerformedSet,
  PersonalRecord,
  Session,
} from '../model';
import { addDays, MONTH_NAMES } from '../metrics/dates';
import {
  e1rmSeries,
  setE1rm,
  type E1rmPoint,
  type SetE1rmPoint,
  type StrengthRange,
} from '../metrics/e1rm';
import { isRecentRecord, recordAt } from '../metrics/records';
import { CONFIG, MUSCLE_PRESET_NAMES, RECORD_MAX_REPS } from '../metrics/definitions';
import type { MuscleSet, MuscleVolume, VolumeWindow } from '../metrics/weekly';
import { weekdayShort } from './format';
import { exerciseSets } from './history-view';
import { bestOfExercise, meetDays, type MeetLift } from './meets';
import { formatSet } from './session';

/**
 * What the Progress tab (Athloi) works out before it draws: the body's levels
 * and table, the four lifts that keep a record book, the strength headline, and
 * the rows of the record book. The screens only paint these.
 */

/** "16", "11.5": half sets are real (an auxiliary muscle counts half), nothing finer is. */
export function formatCount(n: number): string {
  const rounded = Math.round(n * 2) / 2;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Whole kilograms for a headline, "163"; an estimate has no use for decimals. */
export function formatE1rm(kg: number): string {
  return String(Math.round(kg));
}

/** A weight as a lifter writes it on a plate: "142.5", "180". */
export function formatKg(kg: number): string {
  return String(Math.round(kg * 100) / 100);
}

/**
 * "12 Mar", from the month names here and not `format.ts`'s `shortDate`, which
 * the browser spells "Sept" in en-GB while every plate of the design says "Sep".
 */
export function shortDay(date: IsoDate): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1].slice(0, 3)}`;
}

/** "12 Mar", or "12 Mar 2025" when it is not this year, so an old record does not pass for a recent one. */
export function dateInYear(date: IsoDate, today: IsoDate): string {
  return date.slice(0, 4) === today.slice(0, 4)
    ? shortDay(date)
    : `${shortDay(date)} ${date.slice(0, 4)}`;
}

// --- Body ---------------------------------------------------------------------------

export const VOLUME_WINDOWS: { value: VolumeWindow; label: string }[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'last_4_weeks', label: 'Last 4 weeks' },
];

/**
 * The window the body view opens on: this week, unless nothing has been
 * trained yet this week (a Monday morning), when a bare figure would say less
 * than the last four weeks do.
 */
export function openingWindow(thisWeek: readonly MuscleVolume[]): VolumeWindow {
  return thisWeek.some((v) => v.sets > 0) ? 'this_week' : 'last_4_weeks';
}

/** The athlete's shades: one muscle id to its level. */
export function levelsOf(volume: readonly MuscleVolume[]): Map<string, number> {
  return new Map(volume.map((v) => [v.muscle.id, v.level]));
}

/** What each shade stands for, in weekly sets: the thresholds in `metrics/weekly.ts`. */
export const LEGEND_LABELS = ['0', '1–4', '5–9', '10–14', '15+'] as const;

/** What each counting preset (`muscle_roles.presets` in `definitions.json`) is called on the toggle. */
const COUNTING_LABELS: Record<string, string> = {
  fractional: 'Fractional',
  direct: 'Direct',
  '1:1': '1:1',
};

/** What a set counts for in the muscles it only assists, under each preset. */
export function assistPhrase(counting: string): string {
  const aux = CONFIG.muscleWeightPresets[counting]?.aux ?? 0;
  return aux === 0 ? 'not at all' : aux === 1 ? 'a full set' : 'half a set';
}

/** The counting presets the Body view offers: every preset in `definitions.json`, in its order. */
export const COUNTING_OPTIONS: { value: string; label: string }[] = MUSCLE_PRESET_NAMES.map(
  (value) => ({ value, label: COUNTING_LABELS[value] ?? value }),
);

const WINDOW_WEEKS: Record<VolumeWindow, number> = { this_week: 1, last_4_weeks: 4 };

/**
 * A muscle's sets a week, which is what the shades and the list both mean: over
 * four weeks the window's total is averaged. One decimal, as an average needs.
 */
export function weeklySets(sets: number, window: VolumeWindow): string {
  return String(Math.round((sets / WINDOW_WEEKS[window]) * 10) / 10);
}

/** Under the figures: what the shades and the numbers count. */
export function legendCaption(
  window: VolumeWindow,
  counting: string = CONFIG.activeMuscleWeights,
): string {
  const aux = CONFIG.muscleWeightPresets[counting]?.aux ?? 0;
  const assist =
    aux === 0
      ? 'Muscles a lift only assists do not count.'
      : `For a muscle a lift only assists, a set counts as ${assistPhrase(counting)}.`;
  return `${window === 'this_week' ? 'Working sets this week.' : 'Working sets a week, on average.'} ${assist}`;
}

export interface MuscleSessionRow {
  key: string;
  sessionId: Id;
  /** "Mon 28 Sep". */
  when: string;
  exercise: string;
  /** Sets that session, whatever they counted for. */
  sets: number;
  /** Counted as a fraction of a set: auxiliary work. */
  half: boolean;
  /** The sets' share of the muscle's total, "1.5 of 3 sets" for aux work. */
  counted: number;
}

/** "Mon 28 Sep": the weekday in sentence case, then the day. */
export function dayLabel(date: IsoDate): string {
  const wd = weekdayShort(date);
  return `${wd.charAt(0)}${wd.slice(1).toLowerCase()} ${shortDay(date)}`;
}

/**
 * The sets behind a muscle's number, one row per exercise in a session, newest
 * session first. A row's `counted` adds up, across the list, to the number on
 * the body.
 */
export function groupMuscleSets(
  sets: readonly MuscleSet[],
  library: readonly Exercise[],
): MuscleSessionRow[] {
  const names = new Map(library.map((e) => [e.id, e.name]));
  const rows = new Map<string, MuscleSessionRow>();
  for (const s of sets) {
    const key = `${s.session_id}:${s.exercise_instance_id}`;
    const row = rows.get(key) ?? {
      key,
      sessionId: s.session_id,
      when: dayLabel(s.date),
      exercise: names.get(s.exercise_id) ?? s.exercise_id,
      sets: 0,
      half: s.counted < 1,
      counted: 0,
    };
    row.sets += 1;
    row.counted += s.counted;
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** "3 sets", "3 sets, counting half". */
export function muscleRowText(row: MuscleSessionRow): string {
  const n = `${row.sets} ${row.sets === 1 ? 'set' : 'sets'}`;
  return row.half ? `${n}, counting half` : n;
}

// --- Strength ------------------------------------------------------------------------

/** `label` fits a quarter of a phone's width; `name` is the period in full. */
export const STRENGTH_RANGES: { value: StrengthRange; label: string; name: string }[] = [
  { value: '3M', label: '3M', name: '3 months' },
  { value: '6M', label: '6M', name: '6 months' },
  { value: '1Y', label: '1Y', name: '1 year' },
  { value: 'all', label: 'All', name: 'all time' },
];

/** The weigh-in in force on a date: the latest on or before it, else the earliest on record. */
export function bodyweightAtFrom(
  entries: readonly BodyweightEntry[],
): (date: IsoDate) => number | null {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return (date) => {
    if (sorted.length === 0) return null;
    let held = sorted[0];
    for (const e of sorted) {
      if (e.date > date) break;
      held = e;
    }
    return held.weight_kg;
  };
}

/** What a record-keeping lift is called on its tab; one added to `records` falls back to its name. */
const LIFT_LABELS: Record<string, string> = {
  low_bar_squat: 'Squat',
  bench: 'Bench',
  sumo_deadlift: 'Sumo',
  conventional_deadlift: 'Conv.',
};

const TAB_LABELS: Record<string, string> = { conventional_deadlift: 'Conventional' };

export interface LiftTab {
  exercise: Exercise;
  /** "Squat", "Conv.": the head of a narrow column. */
  label: string;
  /** "Squat", "Conventional": the same where there is room. */
  tab: string;
  /** The newest day with data to show, or null when the tab would be empty. */
  last: IsoDate | null;
}

/**
 * The tabs of Strength and Labours: the lifts that keep a record book
 * (`records` in `definitions.json`), always all of them, data or none.
 */
export function liftTabs(
  library: readonly Exercise[],
  lastOf: (exercise: Exercise) => IsoDate | null,
): LiftTab[] {
  return CONFIG.recordExercises.flatMap((id) => {
    const exercise = library.find((e) => e.id === id);
    return exercise
      ? [
          {
            exercise,
            label: LIFT_LABELS[id] ?? exercise.name,
            tab: TAB_LABELS[id] ?? LIFT_LABELS[id] ?? exercise.name,
            last: lastOf(exercise),
          },
        ]
      : [];
  });
}

/** Strength's tabs: each lift's last day with an e1RM. */
export function strengthTabs(
  sessions: readonly Session[],
  library: readonly Exercise[],
  bodyweightAt: (date: IsoDate) => number | null,
): LiftTab[] {
  return liftTabs(
    library,
    (exercise) => e1rmSeries(sessions, exercise, { bodyweightAt }).at(-1)?.date ?? null,
  );
}

/** The tab picked when it is on offer; else the one trained most recently, else the first. */
export function resolveTab(tabs: readonly LiftTab[], picked: string | null): LiftTab | null {
  const found = tabs.find((t) => t.exercise.id === picked);
  if (found) return found;
  const newest = tabs.reduce<LiftTab | null>(
    (best, t) => (t.last && (!best?.last || t.last > best.last) ? t : best),
    null,
  );
  return newest ?? tabs[0] ?? null;
}

export interface Headline {
  /** "163". */
  value: string;
  /** "+15 since April", "no change since April", or null with one day of data. */
  change: string | null;
}

/** "April", and the year when it is not this one. */
function monthPhrase(date: IsoDate, today: IsoDate): string {
  const [y, m] = date.split('-').map(Number);
  const name = MONTH_NAMES[m - 1];
  return String(y) === today.slice(0, 4) ? name : `${name} ${y}`;
}

/**
 * The latest e1RM in view and how far it has moved since the first one in view.
 * Both are rounded before they are compared, so the headline never says +15
 * beside two figures that differ by 14.
 */
export function headlineOf(points: readonly E1rmPoint[], today: IsoDate): Headline | null {
  if (points.length === 0) return null;
  const last = points[points.length - 1];
  const first = points[0];
  const value = formatE1rm(last.e1rm);
  if (points.length < 2) return { value, change: null };
  const delta = Math.round(last.e1rm) - Math.round(first.e1rm);
  const since =
    first.date.slice(0, 7) === today.slice(0, 7)
      ? 'this month'
      : `since ${monthPhrase(first.date, today)}`;
  const amount = delta === 0 ? 'no change' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`;
  return { value, change: `${amount} ${since}` };
}

/** The set a point stands for; undefined when it is no longer in the log. */
function setAt(
  point: { session_id: Id; exercise_instance_id: Id; set_id: Id },
  sessions: ReadonlyMap<Id, Session>,
): PerformedSet | undefined {
  return sessions
    .get(point.session_id)
    ?.exercises.find((e) => e.id === point.exercise_instance_id)
    ?.performed.find((p) => p.id === point.set_id);
}

export interface PointText {
  /** "160", the estimated max in whole kilograms; null when the set is no longer in the log. */
  value: string | null;
  /** "140 × 5 @ 8.5"; null when the set is no longer in the log. */
  set: string | null;
  /** One rep: on the hill it stands at the weight lifted, not at its estimate. */
  single: boolean;
}

/** What the table says of a set. */
export function pointText(
  point: SetE1rmPoint,
  sessions: ReadonlyMap<Id, Session>,
  exercise: Exercise,
  bodyweightAt?: (date: IsoDate) => number | null,
): PointText {
  const set = setAt(point, sessions);
  const bodyweight =
    sessions.get(point.session_id)?.bodyweight_kg ?? bodyweightAt?.(point.date) ?? null;
  const e1rm = set ? setE1rm(set, exercise, bodyweight) : null;
  return {
    value: e1rm === null ? null : formatE1rm(e1rm),
    set: set ? formatSet(set, exercise) : null,
    single: point.kind === 'single',
  };
}

/**
 * One trained day of a lift, for the chart to select as a whole: its best
 * e1RM (the point on the line) and, as indexes into the chart's `sets`, every
 * working set of the day, the one the best came from and the singles.
 */
export interface StrengthDay {
  date: IsoDate;
  best: E1rmPoint;
  /** Every set of the day, in the order lifted. */
  sets: number[];
  /** The set the best e1RM came from; -1 when it is not among `sets`. */
  bestSet: number;
  /** The singles, heaviest first. */
  singles: number[];
}

/**
 * The days of `points` (oldest first, one best each) with the sets of `sets`
 * (oldest first) that fall on them. A set on a day with no point is left out.
 */
export function strengthDays(
  points: readonly E1rmPoint[],
  sets: readonly SetE1rmPoint[],
): StrengthDay[] {
  const byDate = new Map<IsoDate, number[]>();
  sets.forEach((s, i) => byDate.set(s.date, [...(byDate.get(s.date) ?? []), i]));
  return points.map((best) => {
    const own = byDate.get(best.date) ?? [];
    return {
      date: best.date,
      best,
      sets: own,
      bestSet: own.find((i) => sets[i].set_id === best.set_id) ?? -1,
      singles: own
        .filter((i) => sets[i].kind === 'single')
        .sort((a, b) => sets[b].e1rm - sets[a].e1rm),
    };
  });
}

export interface DayText {
  /** "172": the day's best estimated max. */
  best: string;
  /** The set it came from, "150 × 3 @ 8"; null when that set is no longer in the log. */
  from: string | null;
  /** "Single 165 @ 9", or "Singles 165 @ 9, 160" for several; null when none was lifted. */
  single: string | null;
  /** "2 Oct", with the year when it is not this one. */
  date: string;
  /** All of it in one sentence for a screen reader. */
  spoken: string;
}

/** What the readout says of a day: the best and its source set, then the single, then the date. */
export function dayText(
  day: StrengthDay,
  sets: readonly SetE1rmPoint[],
  sessions: ReadonlyMap<Id, Session>,
  exercise: Exercise,
  today: IsoDate,
): DayText {
  const source = setAt(day.best, sessions);
  const from = source ? formatSet(source, exercise) : null;
  const singles = day.singles.map((i) => {
    const rpe = setAt(sets[i], sessions)?.rpe ?? null;
    return `${formatKg(sets[i].e1rm)}${rpe === null ? '' : ` @ ${rpe}`}`;
  });
  const single =
    singles.length === 0
      ? null
      : `${singles.length > 1 ? 'Singles' : 'Single'} ${singles.join(', ')}`;
  const best = formatE1rm(day.best.e1rm);
  const date = dateInYear(day.date, today);
  const count = `${day.sets.length} ${day.sets.length === 1 ? 'set' : 'sets'}`;
  return {
    best,
    from,
    single,
    date,
    spoken: [
      date,
      `estimated max ${best} kilograms${from ? ` from ${from}` : ''}`,
      single?.toLowerCase(),
      count,
    ]
      .filter(Boolean)
      .join(', '),
  };
}

export interface LiftFacts {
  /** The set with the best estimated max ever, "142.5 × 5 @ 8". */
  best: { text: string; date: string; sessionId: Id } | null;
  /** The heaviest single: lifted in a session, or entered by hand. */
  single: { text: string; date: string; sessionId: Id | null; manual: boolean } | null;
  /** Working sets a week, over the last four weeks. */
  weekly: string;
}

/** The figures under the hill. They are of the whole log, whatever period the hill shows. */
export function liftFacts(
  history: readonly E1rmPoint[],
  book: readonly PersonalRecord[],
  sessions: ReadonlyMap<Id, Session>,
  exercise: Exercise,
  today: IsoDate,
): LiftFacts {
  const top = history.reduce<E1rmPoint | null>((b, p) => (b && b.e1rm >= p.e1rm ? b : p), null);
  const set = top && setAt(top, sessions);
  const one = recordAt(book, exercise.id, 1);
  const from = addDays(today, -27);
  let sets = 0;
  for (const s of sessions.values()) {
    if (s.date >= from && s.date <= today) sets += exerciseSets(s, exercise.id);
  }
  return {
    best:
      top && set
        ? {
            text: formatSet(set, exercise),
            date: dateInYear(top.date, today),
            sessionId: top.session_id,
          }
        : null,
    single: one && {
      text: formatKg(one.weight_kg),
      date: dateInYear(one.date, today),
      sessionId: one.source === 'session' ? one.session_id : null,
      manual: one.source === 'manual',
    },
    weekly: weeklySets(sets, 'last_4_weeks'),
  };
}

export interface SparseNote {
  text: string;
  /** Offer to show the whole history: there is more of it outside the range. */
  widen: boolean;
}

/**
 * What to say under a hill with little to draw. Two days or more draw a line
 * and need no apology; one is a lone stone, and none in view (with some before
 * it) is a range set too short.
 */
export function sparseNote(
  inView: number,
  inHistory: number,
  range: StrengthRange,
): SparseNote | null {
  const more = range !== 'all' && inHistory > inView;
  if (inView === 0) {
    return inHistory === 0 ? null : { text: 'No sessions in this range.', widen: more };
  }
  if (inView > 1) return null;
  return more
    ? { text: 'One session in this range.', widen: true }
    : { text: 'One session so far. The hill needs a few to climb.', widen: false };
}

// --- Labours -------------------------------------------------------------------------

/** Labours' tabs: each lift's last day with a record or a good attempt at a meet. */
export function labourTabs(
  book: readonly PersonalRecord[],
  library: readonly Exercise[],
  meets: readonly Meet[] = [],
): LiftTab[] {
  const last = meetDays(meets);
  for (const r of book) {
    const held = last.get(r.exercise_id);
    if (!held || r.date > held) last.set(r.exercise_id, r.date);
  }
  return liftTabs(library, (exercise) => last.get(exercise.id) ?? null);
}

/** The heaviest good attempt an exercise ever had at a meet, the earlier on a tie; null if never. */
export function meetBest(meets: readonly Meet[], exerciseId: string): MeetLift | null {
  return bestOfExercise(meets, exerciseId);
}

export interface RecordRow {
  reps: number;
  /** Null for a rep count with no record yet. */
  weight: string | null;
  date: string | null;
  /** "@ 8.5", "by hand", or "" for a set logged without an RPE. */
  source: string;
  /** Set in the last 30 days: the laurel and the gilded wash. */
  recent: boolean;
  /** Opens the session that set it; null for a record entered by hand or none at all. */
  sessionId: Id | null;
  manual: boolean;
  /** For a screen reader, the row in a sentence. */
  spoken: string;
}

/**
 * One row for each of 1 to 10 reps, record or not. For a bodyweight-plus lift
 * (`added`) a record is the load added, so it reads "+30" as its sets do.
 */
export function recordRows(
  book: readonly PersonalRecord[],
  exerciseId: string,
  today: IsoDate,
  options: { added?: boolean } = {},
): RecordRow[] {
  return Array.from({ length: RECORD_MAX_REPS }, (_, i) => {
    const reps = i + 1;
    const unit = reps === 1 ? 'rep' : 'reps';
    const record = recordAt(book, exerciseId, reps);
    if (!record) {
      return {
        reps,
        weight: null,
        date: null,
        source: '',
        recent: false,
        sessionId: null,
        manual: false,
        spoken: `${reps} ${unit}, no record yet`,
      };
    }
    const weight = `${options.added ? '+' : ''}${formatKg(record.weight_kg)}`;
    const date = dateInYear(record.date, today);
    const manual = record.source === 'manual';
    const source = manual ? 'by hand' : record.rpe !== null ? `@ ${record.rpe}` : '';
    const recent = isRecentRecord(record, today);
    return {
      reps,
      weight,
      date,
      source,
      recent,
      sessionId: record.source === 'session' ? record.session_id : null,
      manual,
      spoken: `${reps} ${unit}, ${options.added ? `${formatKg(record.weight_kg)} kilograms added` : `${weight} kilograms`}, ${date}${source ? `, ${manual ? source : `at RPE ${record.rpe}`}` : ''}${recent ? ', a recent record' : ''}`,
    };
  });
}
