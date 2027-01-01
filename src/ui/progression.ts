import type { Exercise, Id, Interval, Template } from '../model';
import { roundToPlate } from './suggest';
import { groupTemplates, targetRows, type Target } from './template';

/**
 * Weeks of a program written from one of them. The lifter says what an exercise
 * adds each week and what kind of week each is; every week then becomes
 * templates that hold their own numbers.
 *
 * So a progression is never stored as "last time plus 2.5", which has no answer
 * after a missed session (DECISIONS.md, Rejected: relative_previous
 * prescriptions): week 3 asks what week 3 asks, whatever happened in week 2.
 */

/** What an exercise adds from one building week to the next; zero leaves a figure alone. */
export interface Scheme {
  /** In the load's own unit: kilograms, or points of the max for a percentage. */
  load: number;
  rpe: number;
  reps: number;
  sets: number;
}

export const SAME: Scheme = { load: 0, rpe: 0, reps: 0, sets: 0 };
export const SCHEME_STEP: Scheme = { load: 2.5, rpe: 0.5, reps: 1, sets: 1 };

export const isSame = (s: Scheme): boolean => !s.load && !s.rpe && !s.reps && !s.sets;

/**
 * - `build`: a step on from the last building week.
 * - `repeat`: that week again.
 * - `deload`: less of the first week, to recover; the building goes on after it.
 */
export type WeekKind = 'build' | 'repeat' | 'deload';
export const WEEK_KINDS: readonly WeekKind[] = ['build', 'repeat', 'deload'];

export interface WeekPlan {
  kind: WeekKind;
  /** Steps taken from the source week. */
  steps: number;
}

/** The weeks after the source, each with how far it has progressed. */
export function planWeeks(kinds: readonly WeekKind[]): WeekPlan[] {
  let steps = 0;
  return kinds.map((kind) => {
    if (kind === 'build') steps += 1;
    return { kind, steps };
  });
}

// --- one exercise in one week -----------------------------------------------------------

/** What a scheme can change in these targets: there is no weight to add to a set by RPE. */
export function canProgress(prescribed: readonly Target[]): Record<keyof Scheme, boolean> {
  const work = prescribed.filter((t) => !t.is_warmup);
  return {
    load: work.some((t) => loadUnit(t) !== null),
    rpe: work.some((t) => isSet(t.rpe)),
    reps: work.some((t) => isSet(t.reps) && !isSingle(t)),
    sets: work.length > 0,
  };
}

/** The unit a scheme's load is in for these targets, by the first that has one. */
export function schemeUnit(prescribed: readonly Target[]): 'kg' | '%' | null {
  for (const t of prescribed) {
    const unit = t.is_warmup ? null : loadUnit(t);
    if (unit) return unit;
  }
  return null;
}

/**
 * Where a scheme starts before the lifter says: the competition lifts and their
 * close variations add load, or effort where the load is by feel; the rest stays
 * the same, since its sets go up on their own as the lifter gets stronger.
 */
export function defaultScheme(
  prescribed: readonly Target[],
  exercise: Exercise | undefined,
): Scheme {
  if (exercise?.tier !== 'comp' && exercise?.tier !== 'high_spec') return SAME;
  const can = canProgress(prescribed);
  if (can.load) return { ...SAME, load: SCHEME_STEP.load };
  return can.rpe ? { ...SAME, rpe: SCHEME_STEP.rpe } : SAME;
}

/** Share of the sets and of the load a deload keeps, and the RPE it takes off. */
const DELOAD = { sets: 0.6, load: 0.9, rpe: 2, rpeFloor: 5 } as const;

/** An exercise's targets as a week asks them. Warm-ups stay as they are. */
export function targetsFor(
  prescribed: readonly Target[],
  scheme: Scheme,
  week: WeekPlan,
  plate: number,
): Target[] {
  const rows = targetRows(prescribed);
  const work = rows.filter((r) => !r.target.is_warmup);
  // Sets are added where most of them are: to the back-offs, not the top single.
  const volume = work.reduce<(typeof work)[number] | null>(
    (most, r) => (!most || r.sets >= most.sets ? r : most),
    null,
  );
  return rows.flatMap((row) => {
    const { target } = row;
    if (target.is_warmup) return prescribed.slice(row.at, row.at + row.sets);
    const sets =
      week.kind === 'deload'
        ? Math.ceil(row.sets * DELOAD.sets)
        : Math.max(1, row.sets + (row === volume ? scheme.sets * week.steps : 0));
    const next =
      week.kind === 'deload' ? deloaded(target, plate) : progressed(target, scheme, week.steps);
    return Array.from({ length: sets }, () => structuredClone(next));
  });
}

function progressed(target: Target, scheme: Scheme, steps: number): Target {
  return {
    ...target,
    reps: isSingle(target) ? target.reps : shift(target.reps, scheme.reps * steps, 1),
    rpe: shift(target.rpe, scheme.rpe * steps, 1, 10),
    load: mapLoad(target, (n, unit) => n + (scheme.load * steps) / (unit === '%' ? 100 : 1)),
  };
}

function deloaded(target: Target, plate: number): Target {
  return {
    ...target,
    rpe: map(target.rpe, (n) => Math.min(n, Math.max(DELOAD.rpeFloor, n - DELOAD.rpe))),
    // Help with a pull-up and weight added to one are not a load to take a tenth off.
    load:
      target.load.kind === 'weight' && target.load.weight.mode === 'bw_plus'
        ? target.load
        : mapLoad(target, (n, unit) =>
            unit === '%' ? n * DELOAD.load : roundToPlate(n * DELOAD.load, plate),
          ),
  };
}

const isSet = (i: Interval | null): i is Interval => i !== null && (i[0] ?? i[1]) !== null;

/** One rep stays one: a top single is a single all the block. */
const isSingle = (t: Target): boolean => t.reps !== null && t.reps[0] === 1 && t.reps[1] === 1;

function loadUnit(target: Target): 'kg' | '%' | null {
  if (target.load.kind !== 'weight') return null;
  const w = target.load.weight;
  if (w.mode === 'pct_1rm') return isSet(w.pct) ? '%' : null;
  if (w.mode === 'absolute') return isSet(w.kg) ? 'kg' : null;
  return w.mode === 'bw_plus' && isSet(w.added_kg) ? 'kg' : null;
}

/** Float noise off a figure: 0.7 + 0.025 is 0.725. */
const clean = (n: number): number => Math.round(n * 1e4) / 1e4;

function map<T extends Interval | null>(interval: T, by: (n: number) => number): T {
  if (interval === null) return interval;
  return interval.map((n) => (n === null ? null : clean(by(n)))) as T;
}

const shift = (i: Interval | null, by: number, min: number, max = Infinity): Interval | null =>
  by === 0 ? i : map(i, (n) => Math.min(max, Math.max(min, n + by)));

function mapLoad(target: Target, by: (n: number, unit: 'kg' | '%') => number): Target['load'] {
  const { load } = target;
  if (load.kind !== 'weight') return load;
  const w = load.weight;
  switch (w.mode) {
    case 'pct_1rm':
      return {
        kind: 'weight',
        weight: { ...w, pct: map(w.pct, (n) => Math.max(0.01, by(n, '%'))) },
      };
    case 'absolute':
      return { kind: 'weight', weight: { ...w, kg: map(w.kg, (n) => Math.max(0, by(n, 'kg'))) } };
    case 'bw_plus':
      return { kind: 'weight', weight: { ...w, added_kg: map(w.added_kg, (n) => by(n, 'kg')) } };
    case 'rpe_driven':
      return load;
  }
}

// --- the weeks of a program ---------------------------------------------------------------

/** The templates of one week of a program's block, in the order they are done. */
export interface ProgramWeek {
  block: number | null;
  week: number | null;
  days: Template[];
}

const programOf = (t: Template): string | null => t.label.name?.trim().toLowerCase() || null;

/** A program's weeks in order, by its name as the folders match it. */
export function programWeeks(templates: readonly Template[], name: string): ProgramWeek[] {
  const key = name.trim().toLowerCase();
  const [folder] = groupTemplates(templates.filter((t) => programOf(t) === key));
  const out: ProgramWeek[] = [];
  for (const block of folder?.blocks ?? []) {
    for (const template of block.templates) {
      const last = out.at(-1);
      const { week } = template.label;
      if (last && last.block === block.block && last.week === week) last.days.push(template);
      else out.push({ block: block.block, week, days: [template] });
    }
  }
  return out;
}

/** "W1D2 Squat" and "Squat, week 1" as another week names them; other names stay. */
export function nameInWeek(name: string, from: number, to: number): string {
  const written = new RegExp(`\\b(w|wk|week)(\\s*)0*${from}(?!\\d)`, 'i');
  return name.replace(written, (_, word: string, space: string) => `${word}${space}${to}`);
}

/** Which exercise of which day a scheme is for. */
export const schemeKey = (template: Id, index: number): string => `${template}#${index}`;

export type NewTemplate = Omit<Template, 'id'>;

/**
 * The templates of the weeks that follow `source`, numbered from `first`, in
 * week and day order. A source with no week is taken as the week before.
 */
export function followingWeeks(
  source: ProgramWeek,
  first: number,
  kinds: readonly WeekKind[],
  schemes: ReadonlyMap<string, Scheme>,
  ctx: { plate: number; at: Date },
): NewTemplate[] {
  const now = ctx.at.toISOString();
  return planWeeks(kinds).flatMap((plan, i) =>
    source.days.map(({ id, ...day }) => ({
      ...day,
      name: nameInWeek(day.name, source.week ?? first - 1, first + i),
      label: { ...day.label, week: first + i },
      exercises: day.exercises.map((entry, index) => ({
        ...entry,
        prescribed: targetsFor(
          entry.prescribed,
          schemes.get(schemeKey(id, index)) ?? SAME,
          plan,
          ctx.plate,
        ),
      })),
      created_at: now,
      updated_at: now,
    })),
  );
}

// --- one exercise across the weeks ----------------------------------------------------------

/** An exercise's place in one week: its template there, and where it is in it. */
export interface WeekEntry {
  week: number;
  template: Template;
  index: number;
}

/**
 * The same exercise of the same day in every numbered week of the block, this
 * one included, in order. Days match by number, else weekday, else name; an
 * exercise done twice in a day matches its own turn.
 */
export function acrossWeeks(
  templates: readonly Template[],
  of: Template,
  index: number,
): WeekEntry[] {
  const { label } = of;
  const { week } = label;
  if (week === null || programOf(of) === null) return [];
  const id = of.exercises[index]?.exercise_id;
  const turn = of.exercises.slice(0, index).filter((e) => e.exercise_id === id).length;
  const out: WeekEntry[] = [];
  for (const t of templates) {
    if (t.label.week === null || t.label.block !== label.block || programOf(t) !== programOf(of))
      continue;
    if (t.id !== of.id && (t.label.week === week || !sameDay(of, t, week, t.label.week))) continue;
    const at = t.exercises.flatMap((e, i) => (e.exercise_id === id ? [i] : []))[turn];
    if (at !== undefined) out.push({ week: t.label.week, template: t, index: at });
  }
  return out.sort((a, b) => a.week - b.week);
}

/** Whether two templates are the same day of their weeks: by number, else weekday, else name. */
export function sameDay(a: Template, b: Template, weekA: number, weekB: number): boolean {
  if (a.label.day !== null || b.label.day !== null) return a.label.day === b.label.day;
  if (a.label.weekday !== null || b.label.weekday !== null)
    return a.label.weekday === b.label.weekday;
  return nameInWeek(a.name, weekA, weekB) === b.name;
}

/** Whether a week already written reads as a deload of `source`: fewer sets, and none harder. */
export function looksDeloaded(source: readonly Target[], written: readonly Target[]): boolean {
  const work = (targets: readonly Target[]) => targets.filter((t) => !t.is_warmup);
  const [before, after] = [work(source), work(written)];
  const top = (targets: Target[]) => Math.max(0, ...targets.map((t) => t.rpe?.[1] ?? 0));
  return after.length < before.length && top(after) < top(before);
}

/**
 * The later weeks of one exercise rewritten from this week's targets. Only its
 * targets change; the rest of each template, and weeks not named, stay.
 */
export function carryForward(
  source: readonly Target[],
  weeks: readonly (WeekEntry & { kind: WeekKind })[],
  scheme: Scheme,
  plate: number,
): Template[] {
  const plans = planWeeks(weeks.map((w) => w.kind));
  return weeks.map(({ template, index }, i) => ({
    ...template,
    exercises: template.exercises.map((entry, at) =>
      at === index ? { ...entry, prescribed: targetsFor(source, scheme, plans[i], plate) } : entry,
    ),
  }));
}
