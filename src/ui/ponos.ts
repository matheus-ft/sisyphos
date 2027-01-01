import { addDays, weekStart } from '../metrics/dates';
import { exercisesById } from '../metrics/flatten';
import { toKg } from '../metrics/load';
import {
  askedSet,
  askedSets,
  doneSets,
  JUMP,
  LIFT_KEYS,
  ratioToUsual,
  trainingWeeks,
  USUAL_WEEKS,
  workloadOf,
  type Cost,
  type LiftKey,
  type MaxOf,
  type Workload,
  type WorkSet,
} from '../metrics/workload';
import type {
  Exercise,
  ExerciseInstance,
  Id,
  IsoDate,
  OneRmEntry,
  PerformedSet,
  Session,
  Template,
} from '../model';
import { plural } from './history-view';
import { oneRmInForce } from './suggest';
import type { Target } from './template';

/**
 * Ponos (πόνος, toil): the words for what work costs, wherever it is shown. The
 * figures are the Stress Index's (src/metrics/workload.ts), called "stress" on
 * screen.
 */

export const LIFT_NAMES: Record<LiftKey, string> = {
  squat: 'Squat',
  bench: 'Bench',
  deadlift: 'Deadlift',
  none: 'Other',
};

/** The colour of a lift's work in a chart, inside `.glaze`. */
export const liftColour = (lift: LiftKey): string => `var(--lift-${lift})`;

/** "8.2": one decimal says as much as the model knows. */
export const stressText = (si: number): string => si.toFixed(1);

/** The lifts there is work for, in their fixed order. */
export function liftCosts(load: Workload): { lift: LiftKey; cost: Cost }[] {
  return LIFT_KEYS.flatMap((lift) => {
    const cost = load.byLift.get(lift);
    return cost ? [{ lift, cost }] : [];
  });
}

/**
 * Which way work leans, by its central stress over its index: heavy, which the
 * whole body pays for, or volume, which the muscles do. Null with no stress.
 */
export function leanOf(cost: Pick<Cost, 'central' | 'si'>): 'heavy' | 'even' | 'volume' | null {
  if (cost.si <= 0) return null;
  const balance = cost.central / cost.si;
  return balance >= 1 ? 'heavy' : balance < 0.75 ? 'volume' : 'even';
}

export const LEAN_TEXT = {
  heavy: 'Leans heavy',
  even: 'Heavy and volume in balance',
  volume: 'Leans on volume',
} as const;

export const isJump = (ratio: number | null): boolean => ratio !== null && ratio > JUMP;

/** "1.4× the weeks before", or "Like the weeks before" within a tenth. */
export function ratioText(ratio: number | null): string | null {
  if (ratio === null) return null;
  const times = ratio.toFixed(1);
  return times === '1.0' ? 'Like the weeks before' : `${times}× the weeks before`;
}

// --- what a session costs -------------------------------------------------------------

/** What pricing work asks of the log. */
export interface Ledger {
  library: readonly Exercise[];
  oneRms: OneRmEntry[];
}

/** The reference maxes in force on a date, which is the one a session of it resolves against. */
export const maxOn =
  (entries: OneRmEntry[], date: IsoDate): MaxOf =>
  (lift) =>
    oneRmInForce(entries, lift, date)?.weight_kg ?? null;

type Prescribed = Pick<ExerciseInstance, 'prescribed'>;
const targetOf = (set: PerformedSet, instance: Prescribed) =>
  instance.prescribed.find((p) => p.id === set.prescribed_id) ?? null;

/**
 * A set still to do: its target, with the reps and the weight filled in ahead
 * over the ones asked for. The RPE asked for stands whatever the weight, since
 * the lifter loads to reach it.
 */
function toDo(set: PerformedSet, instance: Prescribed, exercise: Exercise, maxOf: MaxOf): WorkSet {
  const target = targetOf(set, instance);
  const asked = {
    reps: set.reps !== null ? ([set.reps, set.reps] as [number, number]) : (target?.reps ?? null),
    rpe: target?.rpe ?? null,
    load: target?.load ?? { kind: 'weight' as const, weight: { mode: 'rpe_driven' as const } },
    is_warmup: set.is_warmup,
  };
  const kg = set.load?.kind === 'weight' ? toKg(set.load.value, set.load.unit) : null;
  if (kg !== null) {
    const weight = { mode: 'absolute' as const, kg: [kg, kg] as [number, number] };
    const filled = askedSet({ ...asked, load: { kind: 'weight', weight } }, exercise, maxOf);
    if (filled.rpe !== null) return filled;
  }
  return askedSet(asked, exercise, maxOf);
}

/** A session as it stands to end: what is done as it was lifted, what is not as it is planned. */
export function expectedOf(session: Session, { library, oneRms }: Ledger): WorkSet[] {
  const byId = exercisesById(library);
  const maxOf = maxOn(oneRms, session.date);
  const done = doneSets([session], library);
  const left = session.exercises.flatMap((instance) => {
    const exercise = byId.get(instance.exercise_id);
    if (!exercise) return [];
    return instance.performed
      .filter((s) => s.state === 'pending')
      .map((s) => toDo(s, instance, exercise, maxOf));
  });
  return [...done, ...left];
}

/**
 * What a session's targets asked, or null for one with none. A set skipped was
 * still asked for; one taken out of the session no longer is.
 */
export function askedOf(session: Session, { library, oneRms }: Ledger): WorkSet[] | null {
  const asked = session.exercises.map((instance) => ({
    exercise_id: instance.exercise_id,
    prescribed: instance.performed.flatMap((s) => targetOf(s, instance) ?? []),
  }));
  if (!asked.some((e) => e.prescribed.length > 0)) return null;
  return askedSets(asked, library, maxOn(oneRms, session.date));
}

/** What a set done or asked for adds up to with others like it. */
export const stressOf = (sets: readonly WorkSet[]): number => workloadOf(sets).si;

/** The stress of a row of targets as it is typed; null when nothing says how hard its sets are. */
export function rowStress(
  target: Target,
  sets: number,
  exercise: Exercise,
  maxOf: MaxOf,
): number | null {
  const one = workloadOf([askedSet(target, exercise, maxOf)]);
  return one.sets > one.unpriced ? one.si * sets : null;
}

/** The stress of a template without one row of its targets, which is being edited. */
export function stressWithout(
  template: Template,
  row: { index: number; at: number; sets: number },
  library: readonly Exercise[],
  maxOf: MaxOf,
): number {
  const rest = template.exercises.map((e, i) =>
    i === row.index ? { ...e, prescribed: e.prescribed.toSpliced(row.at, row.sets) } : e,
  );
  return stressOf(askedSets(rest, library, maxOf));
}

/** "5.2", or "5.2 of 8.4" where something was asked. */
export const amountText = (done: number, asked: number | null): string =>
  asked === null || Number(stressText(asked)) === 0
    ? stressText(done)
    : `${stressText(done)} of ${stressText(asked)}`;

/** In words: "5.2 of 8.4 stress", or "9.1 stress, 8.4 asked for" past it, where an "of" would read as a slip. */
export function stressLine(done: number, asked: number | null): string {
  const over = asked !== null && Number(stressText(done)) > Number(stressText(asked));
  return over && asked > 0
    ? `${stressText(done)} stress, ${stressText(asked)} asked for`
    : `${amountText(done, asked)} stress`;
}

/** Sets that say nothing of how hard they are; null when every set does. */
export const unpricedText = (n: number): string | null =>
  n === 0
    ? null
    : `${plural(n, 'set has', 'sets have')} no RPE to go by, so ${n === 1 ? 'its' : 'their'} stress is not counted.`;

// --- against the usual ----------------------------------------------------------------

/** The mean stress of the sessions finished in the last four weeks, or null with none to go by. */
export function usualSession(
  sessions: readonly Session[],
  library: readonly Exercise[],
  today: IsoDate,
  except: Id | null = null,
): number | null {
  const from = addDays(today, 1 - 7 * USUAL_WEEKS);
  const costs = sessions
    .filter((s) => s.ended_at !== null && s.id !== except && s.date >= from && s.date <= today)
    .map((s) => stressOf(doneSets([s], library)))
    .filter((si) => si > 0);
  return costs.length > 0 ? costs.reduce((a, b) => a + b, 0) / costs.length : null;
}

/** "1.2× your usual session", or "Like your usual session" within a tenth; null with nothing to compare. */
export function usualText(si: number, usual: number | null): string | null {
  if (usual === null || si <= 0) return null;
  const times = (si / usual).toFixed(1);
  return times === '1.0' ? 'Like your usual session' : `${times}× your usual session`;
}

// --- the week with it -----------------------------------------------------------------

export interface WeekWith {
  /** Its Monday. */
  from: IsoDate;
  sets: WorkSet[];
  /** Over the weeks before, or null with none to go by. */
  ratio: number | null;
  /** What else the week holds. */
  done: number;
  underWay: number;
  planned: number;
  /** For a template: a session made from it is already planned or under way in the week. */
  already: boolean;
}

/**
 * Whether a session not finished was made from a template. Nothing stored says
 * so. A label that names a day of a program does, whatever was changed in the
 * session since; any other is told by its exercises too.
 */
export function madeFrom(session: Session, template: Template): boolean {
  if (session.ended_at !== null || template.exercises.length === 0) return false;
  const { label } = template;
  if (JSON.stringify(Object.values(session.label)) !== JSON.stringify(Object.values(label)))
    return false;
  if (label.name !== null && label.week !== null && (label.day ?? label.weekday) !== null)
    return true;
  const has = new Set(session.exercises.map((e) => e.exercise_id));
  return template.exercises.every((e) => has.has(e.exercise_id));
}

/**
 * The week a session falls in, with the session in it: what was done, what is
 * under way and what is still planned. A plan whose day went by without it is
 * left out, and so are the sets a finished session left open.
 */
export function weekWith(
  of: { session: Session } | { template: Template; sets: WorkSet[] },
  sessions: readonly Session[],
  ledger: Ledger,
  today: IsoDate,
): WeekWith {
  const from = weekStart('session' in of ? of.session.date : today);
  const to = addDays(from, 6);
  const own = 'session' in of ? of.session : null;
  const others = sessions.filter(
    (s) =>
      s.id !== own?.id &&
      s.date >= from &&
      s.date <= to &&
      (s.started_at !== null || s.date >= today),
  );
  const twin = 'template' in of ? others.find((s) => madeFrom(s, of.template)) : undefined;
  const costOf = (s: Session) =>
    s.ended_at === null ? expectedOf(s, ledger) : doneSets([s], ledger.library);
  const itself = own ? costOf(own) : twin ? [] : 'sets' in of ? of.sets : [];
  const sets = [...others.flatMap(costOf), ...itself];

  // A week still ahead is held against the weeks that are over, not against an unfinished one.
  const now = weekStart(today);
  const last = addDays(from < now ? from : now, -1);
  const before = trainingWeeks(sessions, ledger.library, last, USUAL_WEEKS).map((w) => w.load.si);

  const rest = others.filter((s) => s !== twin);
  const count = (is: (s: Session) => boolean) => rest.filter(is).length;
  return {
    from,
    sets,
    ratio: ratioToUsual(stressOf(sets), before),
    done: count((s) => s.ended_at !== null),
    underWay: count((s) => s.started_at !== null && s.ended_at === null),
    planned: count((s) => s.started_at === null),
    already: twin !== undefined,
  };
}

/** What the week is made of: "2 sessions done, 1 planned and this one". */
export function weekText(
  week: Pick<WeekWith, 'done' | 'underWay' | 'planned' | 'already'>,
): string {
  const others = [
    week.done > 0 ? `${plural(week.done, 'session', 'sessions')} done` : null,
    week.underWay > 0 ? `${week.underWay} under way` : null,
    week.planned > 0 ? `${week.planned} planned` : null,
  ].filter((t) => t !== null);
  const own = week.already ? 'this one, already in the week' : 'this one';
  if (others.length > 0) return `${others.join(', ')} and ${own}`;
  return `Only this session${week.already ? ', already in the week' : ' so far'}`;
}

// --- taken apart ----------------------------------------------------------------------

export interface ExerciseCost {
  exercise: Exercise;
  cost: Cost;
  /** What was asked of it, when the work is measured against that. */
  asked: Cost | null;
}

const group = (sets: readonly WorkSet[]) => {
  const byExercise = new Map<string, { exercise: Exercise; sets: WorkSet[] }>();
  for (const set of sets) {
    const held = byExercise.get(set.exercise.id);
    if (held) held.sets.push(set);
    else byExercise.set(set.exercise.id, { exercise: set.exercise, sets: [set] });
  }
  return byExercise;
};

/** What each exercise costs, the costliest first; one with only warm-ups costs nothing and is left out. */
export function exerciseCosts(
  sets: readonly WorkSet[],
  asked: readonly WorkSet[] | null = null,
): ExerciseCost[] {
  const [done, plan] = [group(sets), group(asked ?? [])];
  return [...new Map([...plan, ...done]).values()]
    .map(({ exercise }) => ({
      exercise,
      cost: workloadOf(done.get(exercise.id)?.sets ?? []),
      asked: asked && workloadOf(plan.get(exercise.id)?.sets ?? []),
    }))
    .filter((e) => e.cost.sets > 0 || (e.asked?.sets ?? 0) > 0)
    .sort((a, b) => (b.asked ?? b.cost).si - (a.asked ?? a.cost).si || b.cost.si - a.cost.si);
}

/** Where a muscle's sets come from, by exercise, the most first: "Low-Bar Squat 3, Bench Press 2". */
export function muscleSources(
  sets: readonly WorkSet[],
  muscle: string,
  weights: Parameters<typeof workloadOf>[1],
): { name: string; sets: number }[] {
  return [...group(sets).values()]
    .map((g) => ({
      name: g.exercise.name,
      sets: workloadOf(g.sets, weights).byMuscle.get(muscle) ?? 0,
    }))
    .filter((g) => g.sets > 0)
    .sort((a, b) => b.sets - a.sets);
}
