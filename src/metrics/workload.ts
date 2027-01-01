import type {
  CompetitionLift,
  Exercise,
  Interval,
  IsoDate,
  PerformedSet,
  PrescribedSet,
  Session,
} from '../model';
import { addDays, weekStart } from './dates';
import { countsWarmups, muscleWeights, type MuscleWeights } from './definitions';
import { exercisesById, flattenSets } from './flatten';
import { rpeFor } from './rpe-chart';
import { totalStress } from './stress';
import { volumeByMuscle, type CountedSet } from './volume';

/**
 * What work costs, asked for or done: its sets, its stress and the muscles it
 * lands on. A workout, a week of a program and a week of training are all a
 * list of `WorkSet`s, so a plan can be held against what was lifted.
 *
 * Stress is counted per event, as volume is, and compared with the lifter's own
 * recent weeks rather than with a target: how much is too much is theirs.
 */

/** A set as far as its cost goes: of an exercise, for reps at an RPE. */
export interface WorkSet {
  exercise: Exercise;
  reps: number | null;
  rpe: number | null;
  is_warmup: boolean;
}

export type LiftKey = CompetitionLift | 'none';
export const LIFT_KEYS: readonly LiftKey[] = ['squat', 'bench', 'deadlift', 'none'];

export interface Cost {
  sets: number;
  /** Sets with nothing to say how hard they are, such as a timed plank: in `sets`, not in the stress. */
  unpriced: number;
  /** The Stress Index: the mean of the next two. */
  si: number;
  /** What the muscles feel; grows with reps. */
  peripheral: number;
  /** What the whole body feels; grows with the weight. */
  central: number;
}

export interface Workload extends Cost {
  byLift: ReadonlyMap<LiftKey, Cost>;
  /** Sets per muscle, an auxiliary one's weighted as everywhere else. */
  byMuscle: ReadonlyMap<string, number>;
}

/** Stress is `totalStress`'s (stress.ts), of the sets that have something to price them by. */
function costOf(sets: readonly WorkSet[]): Cost {
  const priced = sets.flatMap(({ reps, rpe }) =>
    reps !== null && rpe !== null ? [{ reps, rpe }] : [],
  );
  const { si, peripheral, central, sets: counted } = totalStress(priced);
  return { sets: sets.length, unpriced: sets.length - counted, si, peripheral, central };
}

export function workloadOf(
  sets: readonly WorkSet[],
  weights: MuscleWeights = muscleWeights(),
): Workload {
  const warmups = countsWarmups('stress');
  const working = sets.filter((s) => warmups || !s.is_warmup);
  const byLift = new Map<LiftKey, Cost>();
  for (const lift of LIFT_KEYS) {
    const of = working.filter((s) => (s.exercise.base_lift ?? 'none') === lift);
    if (of.length > 0) byLift.set(lift, costOf(of));
  }
  const counted = sets.map(({ exercise, is_warmup }): CountedSet => ({
    exercise,
    set: { state: 'done', is_warmup },
  }));
  return {
    ...costOf(working),
    byLift,
    byMuscle: volumeByMuscle(counted, weights),
  };
}

// --- asked for ------------------------------------------------------------------------

/** What a range comes to for a sum: its middle, or the end it has when the other is open. */
export function expected(interval: Interval | null): number | null {
  if (!interval) return null;
  const [lo, hi] = interval;
  if (lo === null || hi === null) return lo ?? hi;
  return (lo + hi) / 2;
}

type Asked = Pick<PrescribedSet, 'reps' | 'rpe' | 'load' | 'is_warmup'>;

/** The reference max of a lift in kilograms, if it has one. */
export type MaxOf = (lift: CompetitionLift) => number | null;

/**
 * A target as a set to cost. One with no RPE takes the RPE its weight implies:
 * a percentage says it outright, and kilograms do against the reference max,
 * but only on the competition lift, since the max is of nothing else.
 */
export function askedSet(target: Asked, exercise: Exercise, maxOf: MaxOf): WorkSet {
  const reps = expected(target.reps);
  let rpe = expected(target.rpe);
  if (rpe === null && reps !== null) {
    const fraction = fractionOf(target, exercise, maxOf);
    if (fraction !== null) rpe = rpeFor(fraction, reps);
  }
  return { exercise, reps, rpe, is_warmup: target.is_warmup };
}

function fractionOf(target: Asked, exercise: Exercise, maxOf: MaxOf): number | null {
  if (target.load.kind !== 'weight') return null;
  const { weight } = target.load;
  if (weight.mode === 'pct_1rm') return expected(weight.pct);
  if (weight.mode !== 'absolute' || exercise.tier !== 'comp' || !exercise.base_lift) return null;
  const kg = expected(weight.kg);
  const max = maxOf(exercise.base_lift);
  return kg !== null && max ? kg / max : null;
}

/** Everything a plan asks: a template's exercises, or a session's before it is done. */
export function askedSets(
  exercises: readonly { exercise_id: string; prescribed: readonly Asked[] }[],
  library: readonly Exercise[],
  maxOf: MaxOf,
): WorkSet[] {
  const byId = exercisesById(library);
  return exercises.flatMap((entry) => {
    const exercise = byId.get(entry.exercise_id);
    return exercise ? entry.prescribed.map((t) => askedSet(t, exercise, maxOf)) : [];
  });
}

// --- done -----------------------------------------------------------------------------

const lifted = (set: PerformedSet, exercise: Exercise): WorkSet => ({
  exercise,
  reps: set.reps,
  rpe: set.rpe,
  is_warmup: set.is_warmup,
});

/** The sets done in some sessions; those pending or skipped cost nothing. */
export function doneSets(sessions: readonly Session[], library: readonly Exercise[]): WorkSet[] {
  return flattenSets(sessions, library)
    .filter(({ set }) => set.state === 'done')
    .map(({ set, exercise }) => lifted(set, exercise));
}

// --- weeks ----------------------------------------------------------------------------

/** The weeks before this one that say what is usual. */
export const USUAL_WEEKS = 4;
/** A week this many times the usual is a jump worth a word: the limit RTS warns at. */
export const JUMP = 1.3;

/**
 * A week's stress over the mean of up to four weeks before it (oldest first),
 * the acute-to-chronic ratio. Null when there is no work to compare with.
 */
export function ratioToUsual(si: number, before: readonly number[]): number | null {
  const recent = before.slice(-USUAL_WEEKS);
  const mean = recent.reduce((sum, n) => sum + n, 0) / recent.length;
  return recent.length > 0 && mean > 0 ? si / mean : null;
}

export interface TrainingWeek {
  /** Its Monday. */
  from: IsoDate;
  load: Workload;
  /** Over the usual, or null for the first week trained. */
  ratio: number | null;
}

/**
 * The last `count` weeks of training up to the one holding `today`, oldest
 * first, a week off among them as an empty one. Starts no earlier than the
 * first session, so a new log does not read as months of rest.
 */
export function trainingWeeks(
  sessions: readonly Session[],
  library: readonly Exercise[],
  today: IsoDate,
  count: number,
): TrainingWeek[] {
  const last = weekStart(today);
  const byWeek = new Map<IsoDate, Session[]>();
  let first = last;
  for (const session of sessions) {
    const from = weekStart(session.date);
    if (from > last || !session.exercises.some((e) => e.performed.some((s) => s.state === 'done')))
      continue;
    if (from < first) first = from;
    byWeek.set(from, [...(byWeek.get(from) ?? []), session]);
  }
  // The weeks before the first one shown are only read, to say what was usual then.
  const shown = addDays(last, -7 * (count - 1));
  const start = addDays(shown, -7 * USUAL_WEEKS);
  const out: TrainingWeek[] = [];
  const before: number[] = [];
  for (let from = start > first ? start : first; from <= last; from = addDays(from, 7)) {
    const load = workloadOf(doneSets(byWeek.get(from) ?? [], library));
    out.push({ from, load, ratio: ratioToUsual(load.si, before) });
    before.push(load.si);
  }
  return out.filter((w) => w.from >= shown);
}
