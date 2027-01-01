import { addDays } from '../metrics/dates';
import { bestRecentE1rm } from '../metrics/e1rm';
import { holdsRecords } from '../metrics/records';
import type {
  BodyweightEntry,
  CompetitionLift,
  Exercise,
  IsoDate,
  ManualRecord,
  OneRmEntry,
  PersonalRecord,
  Session,
} from '../model';
import { dayAndMonth, longDate } from './format';
import { parseNumber } from './session';
import { oneRmInForce } from './suggest';

/**
 * What is true of the lifter rather than of one session: weigh-ins, reference
 * maxes and records entered by hand (meets are `meets.ts`). Everything the Agora pages show about
 * them, and every rule for entering them, so the components stay thin.
 */

export const LIFTS: readonly CompetitionLift[] = ['squat', 'bench', 'deadlift'];

/** A weight that is plausibly a person's or a bar's; anything else is a slip of a finger. */
export const BODYWEIGHT_RANGE = { min: 20, max: 400 } as const;
/** A competition lift's weight, from an empty bar up: a max, a record, a meet's attempt. */
export const MAX_RANGE = { min: 20, max: 700 } as const;

/** Kilograms as written: no trailing zeros, no float tail. */
export function kgText(kg: number): string {
  return String(Math.round(kg * 100) / 100);
}

/**
 * A weight typed into a field, in kilograms, or null when it is empty, not a
 * number, or outside `range`. A comma is a decimal point.
 */
export function parseKg(text: string, range: { min: number; max: number }): number | null {
  const n = parseNumber(text);
  if (n === null || n === undefined) return null;
  const kg = Math.round(n * 100) / 100;
  return kg >= range.min && kg <= range.max ? kg : null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A date from a date field: valid, and not in the future (a weigh-in or a lift already happened). */
export function validDate(text: string, today: IsoDate): IsoDate | null {
  if (!ISO.test(text)) return null;
  const parsed = new Date(`${text}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) return null;
  return text <= today ? text : null;
}

/** Why a form cannot be saved, and the field to say it beside. */
export interface Problem {
  field: string;
  text: string;
}

const FUTURE = 'Pick a date that is not in the future.';

/** "12 March", with the year once it is not this one: a max set long ago says when. */
export function whenText(date: IsoDate, today: IsoDate): string {
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? dayAndMonth(date) : `${dayAndMonth(date)} ${year}`;
}

/** "Saturday 12 March", with the year as `whenText` has it: weigh-ins are habits of a weekday. */
export function dayText(date: IsoDate, today: IsoDate): string {
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? longDate(date) : `${longDate(date)} ${year}`;
}

// --- bodyweight ---------------------------------------------------------------------

export interface WeighIn {
  entry: BodyweightEntry;
  /** Kilograms since the weigh-in before it; null for the first ever. */
  change: number | null;
}

/** Weigh-ins newest first, each with its change from the one before. */
export function weighIns(entries: readonly BodyweightEntry[]): WeighIn[] {
  const oldestFirst = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return oldestFirst
    .map((entry, i) => ({
      entry,
      change:
        i === 0 ? null : Math.round((entry.weight_kg - oldestFirst[i - 1].weight_kg) * 100) / 100,
    }))
    .reverse();
}

/** "+0.4", "−0.2" (a real minus sign) or "no change". */
export function changeText(change: number): string {
  if (change === 0) return 'no change';
  return `${change > 0 ? '+' : '−'}${kgText(Math.abs(change))}`;
}

/** The bodyweight on `date`: the latest weigh-in on or before it, for bodyweight-plus lifts. */
export function bodyweightAt(
  entries: readonly BodyweightEntry[],
): (date: IsoDate) => number | null {
  return (date) => {
    let found: BodyweightEntry | null = null;
    for (const e of entries) if (e.date <= date && (!found || e.date >= found.date)) found = e;
    return found?.weight_kg ?? null;
  };
}

/** "83.4 kg", for the index. */
export function bodyweightSummary(entries: readonly BodyweightEntry[]): string {
  const latest = weighIns(entries)[0];
  return latest ? `${kgText(latest.entry.weight_kg)} kg` : 'None yet';
}

/** "Weighed 29 December", under it: an old figure should not pass for this week's. Empty with none. */
export function weighedText(entries: readonly BodyweightEntry[], today: IsoDate): string {
  const latest = weighIns(entries)[0];
  if (!latest) return '';
  return `Weighed ${latest.entry.date === today ? 'today' : whenText(latest.entry.date, today)}`;
}

/** How far back the trend looks: long enough that one salty dinner is not a trend. */
const TREND_DAYS = 28;

/**
 * Where bodyweight is going, in words: "Down 0.6 kg since 3 December", from the
 * weigh-in four weeks before the latest, or the first ever when there is none
 * that old. Null with a single weigh-in.
 */
export function bodyweightTrend(
  entries: readonly BodyweightEntry[],
  today: IsoDate,
): string | null {
  const rows = weighIns(entries).map((r) => r.entry);
  if (rows.length < 2) return null;
  const from = addDays(rows[0].date, -TREND_DAYS);
  const then = rows.find((e) => e.date <= from) ?? rows[rows.length - 1];
  const change = Math.round((rows[0].weight_kg - then.weight_kg) * 100) / 100;
  const since = `since ${whenText(then.date, today)}`;
  if (change === 0) return `No change ${since}`;
  return `${change > 0 ? 'Up' : 'Down'} ${kgText(Math.abs(change))} kg ${since}`;
}

/** Fewer weigh-ins than this make no line worth drawing. */
const CHART_MIN = 3;
/** The chart shows this many days up to the latest weigh-in, about six months. */
const CHART_DAYS = 183;

/** What the chart draws, oldest first: the last six months, or everything if that is too little. */
export function chartWeighIns(entries: readonly BodyweightEntry[]): BodyweightEntry[] {
  const all = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  if (all.length < CHART_MIN) return [];
  const from = addDays(all[all.length - 1].date, -CHART_DAYS);
  const recent = all.filter((e) => e.date >= from);
  return recent.length < CHART_MIN ? all : recent;
}

/** Why a weigh-in cannot be added, or null. */
export function weighInProblem(date: string, kg: string, today: IsoDate): Problem | null {
  if (parseKg(kg, BODYWEIGHT_RANGE) === null)
    return {
      field: 'kg',
      text: `Enter the weight in kilograms, between ${BODYWEIGHT_RANGE.min} and ${BODYWEIGHT_RANGE.max}.`,
    };
  return validDate(date, today) ? null : { field: 'date', text: FUTURE };
}

// --- reference maxes ----------------------------------------------------------------

export interface MaxView {
  lift: CompetitionLift;
  /** The entry in force today, or null before the first. */
  inForce: OneRmEntry | null;
  /** Every entry for the lift, newest first, the one in force included. */
  history: OneRmEntry[];
  /** The best recent e1RM in whole kilograms, as a max is quoted; null when not trained lately. */
  estimate: { kg: number; date: IsoDate } | null;
  /** The estimate, offered to pre-fill a new entry unless it is the max in force; never saved by itself. */
  suggestion: { kg: number; date: IsoDate } | null;
}

/**
 * Each competition lift's reference max in force `today`, its history, and the
 * best recent e1RM beside it.
 */
export function maxViews(
  oneRms: readonly OneRmEntry[],
  sessions: readonly Session[],
  library: readonly Exercise[],
  bodyweights: readonly BodyweightEntry[],
  today: IsoDate,
): MaxView[] {
  const entries = [...oneRms];
  const weightAt = bodyweightAt(bodyweights);
  return LIFTS.map((lift) => {
    const inForce = oneRmInForce(entries, lift, today);
    const best = bestRecentE1rm(sessions, library, lift, today, { bodyweightAt: weightAt });
    const estimate = best && { kg: Math.round(best.e1rm), date: best.date };
    return {
      lift,
      inForce,
      history: entries.filter((e) => e.lift === lift).sort((a, b) => b.date.localeCompare(a.date)),
      estimate,
      suggestion: estimate?.kg === inForce?.weight_kg ? null : estimate,
    };
  });
}

/** "Squat 150, bench 100, deadlift 180"; a dash for one not set. Empty before the first. */
export function maxesSummary(oneRms: readonly OneRmEntry[], today: IsoDate): string {
  const maxes = LIFTS.map((lift) => oneRmInForce([...oneRms], lift, today));
  if (maxes.every((e) => e === null)) return '';
  const [squat, bench, deadlift] = maxes.map((e) => (e ? kgText(e.weight_kg) : '–'));
  return `Squat ${squat}, bench ${bench}, deadlift ${deadlift}`;
}

/** Why a reference max cannot be added, or null. */
export function maxProblem(date: string, kg: string, today: IsoDate): Problem | null {
  if (parseKg(kg, MAX_RANGE) === null)
    return {
      field: 'kg',
      text: `Enter the max in kilograms, between ${MAX_RANGE.min} and ${MAX_RANGE.max}.`,
    };
  return validDate(date, today) ? null : { field: 'date', text: FUTURE };
}

/** What is shown beside a lift's reference max: a best, how much, when, on what. */
export interface BestLine {
  kg: number;
  date: IsoDate;
  /** Which stance, by name; null for a lift with one, where naming it adds nothing. */
  exercise: string | null;
  /** For a meet's best, the meet, if named. */
  meet: string | null;
}

/** "Sumo" of "Sumo Deadlift", for where the lift is already named. */
export function stanceText(exercise: string): string {
  return exercise.replace(/ (squat|bench press|deadlift)$/i, '');
}

/**
 * The number a reference max is not: the heaviest single lifted in training
 * (from the record book, by hand or logged). Across every competition exercise
 * of the lift, so sumo and conventional both stand for the deadlift. A tie
 * keeps the earlier. The meet's best is `meetBest` in `meets.ts`.
 */
export function bestSingle(
  lift: CompetitionLift,
  book: readonly PersonalRecord[],
  library: readonly Exercise[],
): BestLine | null {
  const names = new Map(
    library.filter((e) => holdsRecords(e) && e.base_lift === lift).map((e) => [e.id, e.name]),
  );
  const single = book
    .filter((r) => r.reps === 1 && names.has(r.exercise_id))
    .reduce<PersonalRecord | null>(
      (best, r) =>
        !best ||
        r.weight_kg > best.weight_kg ||
        (r.weight_kg === best.weight_kg && r.date < best.date)
          ? r
          : best,
      null,
    );
  return (
    single && {
      kg: single.weight_kg,
      date: single.date,
      exercise: names.size > 1 ? names.get(single.exercise_id)! : null,
      meet: null,
    }
  );
}

// --- records by hand ----------------------------------------------------------------

export function recordsSummary(records: readonly ManualRecord[]): string {
  return records.length === 0 ? 'None by hand' : `${records.length} by hand`;
}

// --- the exercises a record can be of ----------------------------------------------

/** The exercises that keep a record book: the competition lifts, each stance its own. */
export function competitionExercises(library: readonly Exercise[]): Exercise[] {
  return library.filter(holdsRecords);
}
