import type {
  CompetitionLift,
  Exercise,
  Id,
  Interval,
  IsoDate,
  LoadPrescription,
  OneRmEntry,
  PrescribedSet,
  ProgramLabel,
  Template,
  WeightPrescription,
} from '../model';
import { adjustRest, REST_STEP_S, restTargetS } from './rest';
import { measureOf, move, parseNumber, parseRpe, parseSeconds, restSeconds } from './session';
import { backInPlace, inOrder, same } from './session/undo';
import { oneRmInForce, resolveLoad } from './suggest';

/**
 * What the template screen does to a template, as pure functions, like
 * `session.ts` for sessions. A target is one planned set: a load, reps and an
 * RPE, each exact, a range (3–5) or open-ended (5+). A load is kilograms, a
 * percentage of a reference max, left to the RPE, bodyweight plus, or a time.
 */

export type Target = Omit<PrescribedSet, 'id'>;

export function newTemplate(input: { id: Id; name: string; at: Date }): Template {
  const now = input.at.toISOString();
  return {
    id: input.id,
    name: input.name,
    intention: null,
    label: { name: null, block: null, week: null, day: null, weekday: null },
    exercises: [],
    created_at: now,
    updated_at: now,
  };
}

export function emptyTarget(measure: 'weight' | 'time'): Target {
  const load: LoadPrescription =
    measure === 'time'
      ? { kind: 'time', seconds: [null, null] }
      : { kind: 'weight', weight: { mode: 'rpe_driven' } };
  return { reps: null, rpe: null, load, is_warmup: false, notes: null };
}

export function rename(template: Template, name: string): Template {
  return { ...template, name };
}

/** What the template is for, in a line; blank is none, since an empty string is not a value the format keeps. */
export function setIntention(template: Template, text: string): Template {
  return { ...template, intention: text.trim() || null };
}

/** Some of the program label's fields; those not given are kept. */
export function setLabel(template: Template, label: Partial<ProgramLabel>): Template {
  return { ...template, label: { ...template.label, ...label } };
}

export function addTemplateExercise(template: Template, exercise: Exercise): Template {
  const entry = {
    exercise_id: exercise.id,
    rest_s: null,
    prescribed: [emptyTarget(measureOf(exercise))],
  };
  return { ...template, exercises: [...template.exercises, entry] };
}

/** The exercise's target rest; null is its tier's default. */
export function setTemplateRest(
  template: Template,
  index: number,
  seconds: number | null,
): Template {
  return {
    ...template,
    exercises: template.exercises.map((e, i) =>
      i === index ? { ...e, rest_s: restSeconds(seconds) } : e,
    ),
  };
}

export function removeTemplateExercise(template: Template, index: number): Template {
  return { ...template, exercises: template.exercises.filter((_, i) => i !== index) };
}

export function moveTemplateExercise(template: Template, index: number, by: number): Template {
  return { ...template, exercises: move(template.exercises, index, by) };
}

/**
 * Takes back one change, the removal of an exercise, a move, or new targets for
 * one, from a toast that may be tapped after the lifter has done more. `before`
 * and `after` are the template either side of it; `now` keeps everything else
 * done since. Null when what it changed was changed again or is gone.
 */
export function undoTemplateChange(
  now: Template,
  before: Template,
  after: Template,
): Template | null {
  const sameExercise = (a: Entry, b: Entry) => a.exercise_id === b.exercise_id;
  if (reordered(before.exercises, after.exercises)) {
    const exercises = moveBack(now.exercises, before.exercises, after.exercises, sameExercise);
    return exercises && { ...now, exercises };
  }
  const at = before.exercises.findIndex((e, i) => !same(e, after.exercises[i]));
  if (at < 0) return now;
  const was = before.exercises[at];
  if (after.exercises.length < before.exercises.length) {
    return { ...now, exercises: now.exercises.toSpliced(at, 0, was) };
  }
  const changed = after.exercises[at];
  if (reordered(was.prescribed, changed.prescribed)) {
    const entry = traced(now.exercises, after.exercises, sameExercise).find(
      (t) => t.id === String(at),
    )?.items[0];
    // A target changed since has no name to know it by, only its place among those that were not.
    const prescribed =
      entry &&
      moveBack(entry.prescribed, was.prescribed, changed.prescribed, (_a, _b, near) => near);
    if (!prescribed) return null;
    return {
      ...now,
      exercises: now.exercises.map((e) => (e === entry ? { ...e, prescribed } : e)),
    };
  }
  const isIt = (e: Entry | undefined) =>
    e?.exercise_id === changed.exercise_id && same(e.prescribed, changed.prescribed);
  // An exercise can be in a template twice, so its own place is tried first; elsewhere only while
  // nothing else could be taken for it.
  const twin = after.exercises.filter(isIt).length > 1;
  const place = isIt(now.exercises[at]) ? at : twin ? -1 : now.exercises.findIndex(isIt);
  if (place < 0) return null;
  return {
    ...now,
    exercises: now.exercises.map((e, i) =>
      i === place ? { ...e, prescribed: was.prescribed } : e,
    ),
  };
}

type Entry = Template['exercises'][number];

/** Whether two items are one before and after a change to it; `near` when they stand between the same unchanged ones. */
type Alike<T> = (a: T, b: T, near: boolean) => boolean;

/**
 * The items of `now` named by their places in `after`. A template's exercises
 * and targets have no ids, so each is known by being the same, first in order,
 * then anywhere, and one changed since by `alike`. One added since gets a name
 * of its own, unless it repeats the one before it: a row given more sets is
 * still one row.
 */
function traced<T>(
  now: readonly T[],
  after: readonly T[],
  alike: Alike<T>,
): { id: string; items: T[] }[] {
  const anchors = inOrder(now, after, same);
  const place = new Map(anchors);
  const free = new Set(after.keys());
  for (const [, a] of anchors) free.delete(a);
  const match = (fits: (n: number, a: number) => boolean) => {
    for (const n of now.keys()) {
      const a = place.has(n) ? undefined : [...free].find((a) => fits(n, a));
      if (a === undefined) continue;
      place.set(n, a);
      free.delete(a);
    }
  };
  match((n, a) => same(now[n], after[a]));
  const near = (n: number, a: number) => anchors.every(([i, j]) => i < n === j < a);
  const repeats = (n: number) => n > 0 && same(now[n], now[n - 1]);
  match((n, a) => !repeats(n) && alike(now[n], after[a], near(n, a)));
  match((n, a) => alike(now[n], after[a], near(n, a)));

  const out: { id: string; items: T[] }[] = [];
  now.forEach((item, n) => {
    const a = place.get(n);
    const last = out.at(-1);
    if (a === undefined && last && same(last.items[0], item)) last.items.push(item);
    else out.push({ id: a === undefined ? `new ${n}` : String(a), items: [item] });
  });
  return out;
}

/** Whether `after` is the same items as `before` in another order. */
function reordered<T>(before: readonly T[], after: readonly T[]): boolean {
  if (before.length !== after.length || same(before, after)) return false;
  const was = traced(before, after, () => false);
  return was.length === after.length && was.every((t) => !t.id.startsWith('new'));
}

/** `now` with what moved between `before` and `after` moved back; null when that changes nothing. */
function moveBack<T>(
  now: readonly T[],
  before: readonly T[],
  after: readonly T[],
  alike: Alike<T>,
): T[] | null {
  const was = traced(before, after, () => false);
  const names = after.map((_, i) => ({ id: String(i) }));
  const back = backInPlace(traced(now, after, alike), was, names).flatMap((t) => t.items);
  return same(back, now) ? null : back;
}

function updateTargets(
  template: Template,
  index: number,
  update: (targets: Target[]) => Target[],
): Template {
  return {
    ...template,
    exercises: template.exercises.map((e, i) =>
      i === index ? { ...e, prescribed: update(e.prescribed) } : e,
    ),
  };
}

/** A new target copying the last: a plan usually repeats a set. */
export function addTarget(template: Template, index: number, measure: 'weight' | 'time'): Template {
  return updateTargets(template, index, (targets) => [
    ...targets,
    targets.at(-1) ?? emptyTarget(measure),
  ]);
}

export type LoadMode = WeightPrescription['mode'];

/** A number, a range or null (open): the one shape every field of a target is edited in. */
export type Amount = number | Interval | null;

export interface TargetEdit {
  /**
   * The load, read by the target's mode: kilograms, added kilograms, seconds,
   * or for a percentage the percent points (80, not 0.8), which are stored as
   * the fraction the format keeps.
   */
  amount?: Amount;
  reps?: Amount;
  rpe?: Amount;
  /** Changes how the load is prescribed. A percentage also needs `lift`, or the change is refused. */
  mode?: LoadMode;
  lift?: CompetitionLift;
}

const OPEN: Interval = [null, null];

function asInterval(amount: Amount): Interval | null {
  if (amount === null) return null;
  if (typeof amount === 'number') return [amount, amount];
  return amount[0] === null && amount[1] === null ? null : [amount[0], amount[1]];
}

/** Percent points to the stored fraction, free of the float noise of 0.8 * 100. */
const toFraction = (n: number | null): number | null =>
  n === null ? null : Math.round(n * 100) / 10000;
const toPercent = (n: number | null): number | null =>
  n === null ? null : Math.round(n * 10000) / 100;

const mapInterval = (i: Interval, f: (n: number | null) => number | null): Interval => [
  f(i[0]),
  f(i[1]),
];

/** The mode's own number carries across a change of mode where it still means something. */
function switchMode(
  weight: WeightPrescription,
  mode: LoadMode,
  lift?: CompetitionLift,
): WeightPrescription {
  if (weight.mode === mode) return weight;
  const carried: Interval =
    weight.mode === 'absolute' ? weight.kg : weight.mode === 'bw_plus' ? weight.added_kg : OPEN;
  switch (mode) {
    case 'absolute':
      return { mode, kg: carried };
    case 'bw_plus':
      return { mode, added_kg: carried };
    case 'rpe_driven':
      return { mode };
    case 'pct_1rm':
      return lift ? { mode, pct: OPEN, lift } : weight;
  }
}

function withAmount(weight: WeightPrescription, amount: Amount): WeightPrescription {
  const i = asInterval(amount) ?? OPEN;
  switch (weight.mode) {
    case 'absolute':
      return { ...weight, kg: i };
    case 'bw_plus':
      return { ...weight, added_kg: i };
    case 'pct_1rm':
      return { ...weight, pct: mapInterval(i, toFraction) };
    case 'rpe_driven':
      return weight;
  }
}

export function editTarget(
  template: Template,
  index: number,
  target: number,
  edit: TargetEdit,
  measure: 'weight' | 'time',
): Template {
  return updateTargets(template, index, (targets) =>
    targets.map((t, i) => {
      if (i !== target) return t;
      const next: Target = { ...t };
      if (edit.reps !== undefined) next.reps = measure === 'time' ? null : asInterval(edit.reps);
      if (edit.rpe !== undefined) next.rpe = asInterval(edit.rpe);
      if (measure === 'time') {
        if (edit.amount !== undefined) {
          next.load = { kind: 'time', seconds: asInterval(edit.amount) ?? OPEN };
        }
      } else if (next.load.kind === 'weight') {
        let weight = next.load.weight;
        // A figure typed for a set planned by feel makes it a kilogram target.
        const mode =
          edit.mode ??
          (weight.mode === 'rpe_driven' && asInterval(edit.amount ?? null)
            ? 'absolute'
            : undefined);
        if (mode !== undefined) weight = switchMode(weight, mode, edit.lift);
        if (edit.amount !== undefined) weight = withAmount(weight, edit.amount);
        next.load = { kind: 'weight', weight };
      }
      return next;
    }),
  );
}

/** The number a target's load holds: kilograms, or seconds. Null for a percentage, which holds a fraction. */
export function targetAmount(target: Target): number | null {
  if (target.load.kind === 'time') return target.load.seconds[0];
  if (target.load.kind === 'weight') {
    const w = target.load.weight;
    if (w.mode === 'absolute') return w.kg[0];
    if (w.mode === 'bw_plus') return w.added_kg[0];
  }
  return null;
}

/** A target's load as the editor shows it: its mode, and the interval in the mode's own units. */
export function loadOf(target: Target): {
  mode: LoadMode | 'time' | 'distance';
  amount: Interval | null;
} {
  const load = target.load;
  if (load.kind === 'time') return { mode: 'time', amount: asInterval(load.seconds) };
  if (load.kind === 'distance') return { mode: 'distance', amount: asInterval(load.meters) };
  const w = load.weight;
  switch (w.mode) {
    case 'absolute':
      return { mode: w.mode, amount: asInterval(w.kg) };
    case 'bw_plus':
      return { mode: w.mode, amount: asInterval(w.added_kg) };
    case 'pct_1rm':
      return { mode: w.mode, amount: asInterval(mapInterval(w.pct, toPercent)) };
    case 'rpe_driven':
      return { mode: w.mode, amount: null };
  }
}

/** The lift a percentage target is of, if it is one. */
export function liftOf(target: Target): CompetitionLift | null {
  return target.load.kind === 'weight' && target.load.weight.mode === 'pct_1rm'
    ? target.load.weight.lift
    : null;
}

export const MODE_LABELS: Record<LoadMode, string> = {
  absolute: 'Weight',
  pct_1rm: '% of max',
  rpe_driven: 'By RPE',
  bw_plus: 'Bodyweight +',
};

/**
 * The ways to prescribe a load for this exercise, in the order they are offered.
 * A percentage needs a lift to be a percentage of; bodyweight work is loaded
 * as bodyweight plus, never as the bar. The mode a target already has is
 * always offered, so a template saved from a session never loses its own.
 */
export function loadModes(exercise: Exercise | undefined, current?: LoadMode): LoadMode[] {
  const modes: LoadMode[] = !exercise
    ? ['absolute', 'rpe_driven']
    : exercise.load_type === 'bw_plus'
      ? ['bw_plus', 'rpe_driven']
      : exercise.base_lift
        ? ['absolute', 'pct_1rm', 'rpe_driven']
        : ['absolute', 'rpe_driven'];
  return current && !modes.includes(current) ? [current, ...modes] : modes;
}

// --- typing and showing ranges ------------------------------------------------------

const trimZeros = (n: number): string => String(Math.round(n * 100) / 100);

/** "5", "3–5", "5+"; empty for an interval open on both sides. */
export function formatRange(
  interval: Interval | null,
  show: (n: number) => string = trimZeros,
): string {
  if (!interval) return '';
  const [lo, hi] = interval;
  if (lo === null && hi === null) return '';
  if (hi === null) return `${show(lo as number)}+`;
  if (lo === null) return `≤${show(hi)}`;
  return lo === hi ? show(lo) : `${show(lo)}–${show(hi)}`;
}

/** Seconds as a clock reads them: 90 is "1:30", 45 is "0:45". */
export function formatClock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Percent points, a trailing % allowed; above 0 and up to 200. */
export function parsePercent(text: string): number | null | undefined {
  const n = parseNumber(text.replace('%', ''));
  return n === null || n === undefined ? n : n > 0 && n <= 200 ? n : undefined;
}

/** Kilograms, assistance written with a minus sign. */
export function parseSigned(text: string): number | null | undefined {
  const t = text.trim().replace('−', '-');
  if (/^-\s*\d/.test(t)) {
    const n = parseNumber(t.slice(1));
    return typeof n === 'number' ? -n : undefined;
  }
  return parseNumber(t);
}

/**
 * What was typed into a field that takes a number, a range ("3-5", "3–5") or
 * a floor ("5+", "≥5"): the interval, null for an empty field, undefined for
 * text that is not one, which the field then puts back. `one` reads each end.
 */
export function parseRange(
  text: string,
  one: (end: string) => number | null | undefined = parseNumber,
): Interval | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  const end = (s: string): number | undefined => {
    const n = one(s);
    return typeof n === 'number' ? n : undefined;
  };
  const floor = /^(?:≥|>=)\s*(.+)$/.exec(t) ?? /^(.+?)\s*\+$/.exec(t);
  if (floor) {
    const lo = end(floor[1]);
    return lo === undefined ? undefined : [lo, null];
  }
  // A leading minus is a sign (assisted work), so only a dash between two numbers is a range.
  const parts = t.split(/\s*[-–—]\s*/);
  if (parts.length === 2 && parts[0] !== '' && parts[1] !== '') {
    const [a, b] = [end(parts[0]), end(parts[1])];
    return a === undefined || b === undefined ? undefined : [Math.min(a, b), Math.max(a, b)];
  }
  const n = end(t);
  return n === undefined ? undefined : [n, n];
}

/** Reps: whole, at least one. */
export function parseReps(text: string): number | null | undefined {
  const n = parseNumber(text);
  if (n === null || n === undefined) return n;
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

/** How each field of a target reads the ends of what is typed. */
export const READERS = {
  reps: parseReps,
  rpe: parseRpe,
  kg: parseSigned,
  percent: parsePercent,
  time: parseSeconds,
} as const;

// --- targets as rows ----------------------------------------------------------------

/** Neighbouring targets that ask the same, shown and edited as one row: "3 sets of 5 @ 8". */
export interface TargetRow {
  /** Where its first set is among the exercise's targets. */
  at: number;
  sets: number;
  target: Target;
}

export function targetRows(prescribed: readonly Target[]): TargetRow[] {
  const rows: TargetRow[] = [];
  let last = '';
  prescribed.forEach((target, at) => {
    const same = JSON.stringify(target);
    if (rows.length > 0 && same === last) rows[rows.length - 1].sets += 1;
    else rows.push({ at, sets: 1, target });
    last = same;
  });
  return rows;
}

/** The row at `at` asking for something else, or for another number of sets; none removes it. */
export function setTargetRow(
  template: Template,
  index: number,
  row: Pick<TargetRow, 'at' | 'sets'>,
  target: Target,
  sets: number,
): Template {
  return updateTargets(template, index, (targets) => [
    ...targets.slice(0, row.at),
    ...Array.from({ length: sets }, () => structuredClone(target)),
    ...targets.slice(row.at + row.sets),
  ]);
}

/** The `n`th row moved `by` places among its exercise's rows. */
export function moveTargetRow(template: Template, index: number, n: number, by: number): Template {
  return updateTargets(template, index, (targets) =>
    move(targetRows(targets), n, by).flatMap((row) => targets.slice(row.at, row.at + row.sets)),
  );
}

/** The row the sets of the `n`th are in once moved `by` places: beside sets that ask the same, they join them. */
export function rowAfterMove(prescribed: readonly Target[], n: number, by: number): number {
  const rows = targetRows(prescribed);
  const moved = move(rows, n, by);
  const at = moved.slice(0, moved.indexOf(rows[n])).reduce((sets, row) => sets + row.sets, 0);
  const after = targetRows(moved.flatMap((r) => prescribed.slice(r.at, r.at + r.sets)));
  return after.findIndex((row) => at < row.at + row.sets);
}

/** A row's figures as the card shows them; empty where nothing is asked. */
export function rowFigures(target: Target): {
  reps: string;
  rpe: string;
  load: string;
  unit: string;
} {
  const { mode, amount } = loadOf(target);
  const show = mode === 'time' ? formatClock : trimZeros;
  let load = formatRange(amount, show);
  if (load && mode === 'pct_1rm') load += '%';
  if (load && mode === 'bw_plus' && !load.startsWith('-')) load = `+${load}`;
  return {
    reps: formatRange(target.reps),
    rpe: formatRange(target.rpe),
    load: mode === 'rpe_driven' ? 'By RPE' : load.replaceAll('-', '−'),
    unit: load && (mode === 'absolute' || mode === 'bw_plus') ? 'kg' : '',
  };
}

// --- a target being edited ------------------------------------------------------------

/** One figure, a range or a floor, as it is typed: "3" to "5", or "5" or more. */
export interface Bounds {
  from: string;
  to: string;
  orMore: boolean;
}

export type TargetMode = ReturnType<typeof loadOf>['mode'];

/** A row of targets as its editor holds it. Each way of loading keeps its own figure, so trying another loses nothing. */
export interface TargetDraft {
  sets: number;
  mode: TargetMode;
  amounts: Partial<Record<TargetMode, Bounds>>;
  reps: Bounds;
  rpe: Bounds;
}

const NO_BOUNDS: Bounds = { from: '', to: '', orMore: false };

function boundsOf(interval: Interval | null, show: (n: number) => string = trimZeros): Bounds {
  if (!interval) return NO_BOUNDS;
  const [lo, hi] = interval;
  return {
    from: lo === null ? '' : show(lo),
    to: hi === null || hi === lo ? '' : show(hi),
    orMore: lo !== null && hi === null,
  };
}

/** The interval typed: null for nothing, undefined for what is not one. */
export function readBounds(
  bounds: Bounds,
  read: (end: string) => number | null | undefined,
): Interval | null | undefined {
  if (bounds.orMore) {
    const lo = read(bounds.from);
    return typeof lo === 'number' ? [lo, null] : undefined;
  }
  // "3-5" typed whole into the first field is a range too.
  if (bounds.to.trim() === '') return parseRange(bounds.from, read);
  const [lo, hi] = [read(bounds.from), read(bounds.to)];
  if (lo === undefined || typeof hi !== 'number') return undefined;
  return lo === null ? [null, hi] : [Math.min(lo, hi), Math.max(lo, hi)];
}

export function draftTarget(target: Target, sets: number, measure: 'weight' | 'time'): TargetDraft {
  const load = loadOf(target);
  const mode = measure === 'time' && target.load.kind === 'weight' ? 'time' : load.mode;
  const amount = mode === load.mode ? load.amount : null;
  return {
    sets,
    mode,
    amounts: { [mode]: boundsOf(amount, mode === 'time' ? formatClock : trimZeros) },
    reps: boundsOf(target.reps),
    rpe: boundsOf(target.rpe),
  };
}

/** The same draft with the load prescribed another way, its figure as it was last typed that way. */
export function withMode(draft: TargetDraft, mode: TargetMode): TargetDraft {
  return { ...draft, mode, amounts: { [mode]: NO_BOUNDS, ...draft.amounts } };
}

/** What is wrong with a draft, by field. */
export type DraftProblems = Partial<Record<'amount' | 'reps' | 'rpe', string>>;

const AMOUNT_READERS = {
  absolute: { read: READERS.kg, problem: 'Enter kilograms, such as 100.' },
  bw_plus: { read: READERS.kg, problem: 'Enter kilograms, such as 10.' },
  pct_1rm: { read: READERS.percent, problem: 'Enter a percentage, such as 80.' },
  time: { read: READERS.time, problem: 'Enter seconds, or 1:30.' },
} as const;

/** The target a draft asks for, on top of `was`, or what has to be put right first. */
export function readDraft(
  draft: TargetDraft,
  was: Target,
  lift: CompetitionLift | null,
): { target: Target; problems: null } | { target: null; problems: DraftProblems } {
  const problems: DraftProblems = {};
  const next: Target = { ...was };
  const { mode } = draft;

  if (mode === 'time' || mode === 'distance') next.reps = null;
  else {
    const reps = readBounds(draft.reps, READERS.reps);
    if (reps === undefined) problems.reps = 'Enter whole numbers, such as 5.';
    else next.reps = reps;
  }
  const rpe = readBounds(draft.rpe, READERS.rpe);
  if (rpe === undefined) problems.rpe = 'RPE goes from 1 to 10, in halves.';
  else next.rpe = rpe;

  if (mode === 'rpe_driven') next.load = { kind: 'weight', weight: { mode } };
  else if (mode !== 'distance') {
    const { read, problem } = AMOUNT_READERS[mode];
    const amount = readBounds(draft.amounts[mode] ?? NO_BOUNDS, read);
    if (amount === undefined) problems.amount = problem;
    else if (mode === 'time') next.load = { kind: 'time', seconds: amount ?? OPEN };
    else {
      const own = liftOf(was) ?? lift;
      const from: WeightPrescription = { mode: 'rpe_driven' };
      const weight = switchMode(from, mode, own ?? undefined);
      next.load = { kind: 'weight', weight: withAmount(weight, amount) };
    }
  }
  return Object.keys(problems).length > 0
    ? { target: null, problems }
    : { target: next, problems: null };
}

// --- the label and the rest ---------------------------------------------------------

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/** "Sun", "sunday" and "SUNDAY" are one day; null for anything else. */
export function weekdayKey(text: string | null): (typeof WEEKDAYS)[number] | null {
  const t = text?.trim().toLowerCase();
  if (!t || t.length < 3) return null;
  return WEEKDAYS.find((d) => d.startsWith(t)) ?? null;
}

/** A whole number from 1 to 99, as block, week and day are; null for empty, undefined for junk. */
export function parseOrdinal(text: string): number | null | undefined {
  const n = parseNumber(text);
  if (n === null || n === undefined) return n;
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : undefined;
}

/** The label's fields as they are typed. */
export interface LabelDraft {
  name: string;
  block: string;
  week: string;
  day: string;
  weekday: string;
}

export function labelDraft(label: ProgramLabel): LabelDraft {
  const shown = (n: number | null) => (n === null ? '' : String(n));
  return {
    name: label.name ?? '',
    block: shown(label.block),
    week: shown(label.week),
    day: shown(label.day),
    weekday: weekdayKey(label.weekday) ?? label.weekday ?? '',
  };
}

/** The label typed, or which of its numbers are not ones. */
export function readLabel(draft: LabelDraft): {
  label: ProgramLabel | null;
  problems: ('block' | 'week' | 'day')[];
} {
  const numbers = {
    block: parseOrdinal(draft.block),
    week: parseOrdinal(draft.week),
    day: parseOrdinal(draft.day),
  };
  const { block, week, day } = numbers;
  if (block === undefined || week === undefined || day === undefined) {
    const problems = (['block', 'week', 'day'] as const).filter((k) => numbers[k] === undefined);
    return { label: null, problems };
  }
  const name = draft.name.trim() || null;
  return { label: { name, block, week, day, weekday: draft.weekday || null }, problems: [] };
}

/**
 * The rest after one step of the stepper. An exercise with no rest of its own
 * steps from its tier's default, so the first tap reads 3:15 or 2:45, not a
 * jump to some unrelated number.
 */
export function stepTemplateRest(
  exercise: Exercise | undefined,
  current: number | null,
  direction: 1 | -1,
): number {
  return adjustRest(restTargetS(exercise?.tier ?? 'acc', current), direction * REST_STEP_S);
}

/** The rest the exercise will use, as a clock: its own, else its tier's. */
export function restShown(exercise: Exercise | undefined, current: number | null): string {
  return formatClock(restTargetS(exercise?.tier ?? 'acc', current));
}

// --- the live preview of a percentage -----------------------------------------------

export type LoadPreview =
  | { kind: 'resolved'; lead: string; result: string; note: string }
  | { kind: 'missing'; lift: CompetitionLift };

/**
 * What "80% of max" comes to: "80% of 180 → 145 kg, rounded to 2.5". The max
 * is the one in force on `date`, as a session of that date resolves it, and
 * the step is the plate increment, since a percentage is rounded to plates.
 */
export function loadPreview(
  target: Target,
  ctx: { date: IsoDate; oneRms: OneRmEntry[]; step: number },
): LoadPreview | null {
  const lift = liftOf(target);
  if (!lift || target.load.kind !== 'weight') return null;
  const { amount } = loadOf(target);
  if (!amount) return null;
  const max = oneRmInForce(ctx.oneRms, lift, ctx.date);
  if (!max) return { kind: 'missing', lift };
  const resolved = resolveLoad(target.load, { ...ctx, unit: 'kg' });
  if (resolved.kind !== 'weight') return null;
  return {
    kind: 'resolved',
    lead: `${formatRange(amount)}% of ${trimZeros(max.weight_kg)}`,
    result: `${formatRange([resolved.value, amount[1] === null ? null : (resolved.high ?? resolved.value)])} kg`,
    note: `rounded to ${trimZeros(ctx.step)}`,
  };
}

/** What a percentage comes to on the plates, "120 kg"; null for any other load, or with no max to take it of. */
export function percentKilos(
  target: Target,
  ctx: { date: IsoDate; oneRms: OneRmEntry[]; step: number },
): string | null {
  const preview = loadPreview(target, ctx);
  return preview?.kind === 'resolved' ? preview.result : null;
}

// --- a line for a list --------------------------------------------------------------

type Prescribed = Pick<Omit<PrescribedSet, 'id'>, 'reps' | 'load' | 'is_warmup'>;

/**
 * "3 × 5", "4 × 3–5", "3 × 0:45", or "3 sets" where the targets differ: one
 * exercise's working sets, for a card with room for a few words. Empty when
 * there are none.
 */
export function setsSummary(prescribed: Prescribed[]): string {
  const work = prescribed.filter((p) => !p.is_warmup);
  const n = work.length;
  if (n === 0) return '';
  const texts = new Set(
    work.map((p) =>
      p.load.kind === 'time'
        ? formatRange(p.load.seconds, formatClock)
        : p.reps
          ? formatRange(p.reps)
          : '',
    ),
  );
  const [each] = texts.size === 1 ? texts : [''];
  return each ? `${n} × ${each}` : `${n} ${n === 1 ? 'set' : 'sets'}`;
}

// --- folders ------------------------------------------------------------------------

/** Templates of one program with the same block, in the order they are done. */
export interface TemplateBlock {
  /** Null for templates of the program with no block. */
  block: number | null;
  templates: Template[];
}

/** The templates of one program label, or of none. */
export interface TemplateFolder {
  /** Stands for the program across differences of capitals and spaces; for remembering what is collapsed. */
  key: string;
  /** The program's name; null for templates with none, shown as "No program". */
  name: string | null;
  blocks: TemplateBlock[];
  count: number;
}

export const NO_PROGRAM_KEY = '-';

/**
 * The folders with the pinned one first, the rest as they were. The pin is a
 * program name, matched as `groupTemplates` does; one that names no folder
 * (its templates gone or renamed) pins nothing.
 */
export function pinFolder(
  folders: readonly TemplateFolder[],
  pinned: string | null,
): { folders: TemplateFolder[]; pinned: TemplateFolder | null } {
  const key = pinned?.trim() ? `p:${pinned.trim().toLowerCase()}` : null;
  const hit = folders.find((f) => f.key === key) ?? null;
  return { folders: hit ? [hit, ...folders.filter((f) => f !== hit)] : [...folders], pinned: hit };
}

/** Nulls first, then ascending. */
const byNumber = (a: number | null, b: number | null): number => (a ?? 0) - (b ?? 0);

const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Templates in folders by the program label's name, "Rebuild" and "rebuild "
 * being one program: the folders by name, then those with no program last;
 * inside, blocks in order, and in a block week, day and name. A view over the
 * templates, not something stored.
 */
export function groupTemplates(templates: readonly Template[]): TemplateFolder[] {
  const programs = new Map<string, { name: string | null; templates: Template[] }>();
  for (const template of templates) {
    const name = template.label.name?.trim() || null;
    const key = name === null ? NO_PROGRAM_KEY : `p:${name.toLowerCase()}`;
    const program = programs.get(key) ?? { name, templates: [] };
    program.templates.push(template);
    programs.set(key, program);
  }

  return [...programs.entries()]
    .map(([key, program]): TemplateFolder => {
      const sorted = [...program.templates].sort(
        (a, b) =>
          byNumber(a.label.block, b.label.block) ||
          byNumber(a.label.week, b.label.week) ||
          byNumber(a.label.day, b.label.day) ||
          byName(a.name, b.name),
      );
      const blocks: TemplateBlock[] = [];
      for (const template of sorted) {
        const last = blocks.at(-1);
        if (last && last.block === template.label.block) last.templates.push(template);
        else blocks.push({ block: template.label.block, templates: [template] });
      }
      return { key, name: program.name, blocks, count: sorted.length };
    })
    .sort(
      (a, b) =>
        Number(a.name === null) - Number(b.name === null) || byName(a.name ?? '', b.name ?? ''),
    );
}
