import type {
  CompetitionLift,
  Exercise,
  Id,
  IsoDate,
  OneRmEntry,
  ProgramLabel,
  Session,
  Template,
} from '../model';
import { addDays, weekdayIndex, weekStart } from '../metrics/dates';
import { askedSets, ratioToUsual, workloadOf, type MaxOf } from '../metrics/workload';
import { plural } from './history-view';
import { madeFrom } from './ponos';
import type { StressWeek } from './ponos/StressWeeks.svelte';
import {
  isSame,
  programWeeks,
  sameDay,
  type NewTemplate,
  type ProgramWeek,
  type Scheme,
  type WeekKind,
} from './progression';
import { same } from './session/undo';
import { oneRmInForce } from './suggest';
import { rowFigures, targetRows, weekdayKey, WEEKDAYS, type Target } from './template';
import { isPlanned } from './train';

/**
 * A program seen as weeks: what the program screen and its sheets show and ask.
 * A program is only templates that share a label (progression.ts), so all of
 * this is a view of them.
 */

export const weekKey = (w: Pick<ProgramWeek, 'block' | 'week'>): string =>
  `${w.block ?? '-'}/${w.week ?? '-'}`;

/** Templates of a program with no week number are done any week. */
export const weekName = (week: number | null): string =>
  week === null ? 'Any week' : `Week ${week}`;
export const weekTick = (week: number | null): string => (week === null ? 'Any' : `W${week}`);

export const blockName = (block: number | null): string =>
  block === null ? 'No block' : `Block ${block}`;

/** The blocks of a program, in order. */
export const blocksOf = (weeks: readonly ProgramWeek[]): (number | null)[] => [
  ...new Set(weeks.map((w) => w.block)),
];

const key = (name: string | null): string => name?.trim().toLowerCase() ?? '';

/**
 * The week the lifter is in: that of the program's session under way, else of
 * the next one planned, else of the last one done. With none that is still in
 * the program, its last week.
 */
export function weekOfLifter(
  weeks: readonly ProgramWeek[],
  name: string,
  sessions: readonly Session[],
  today: IsoDate,
): ProgramWeek | undefined {
  const known = new Map(weeks.map((w) => [weekKey(w), w]));
  const mine = sessions
    .filter((s) => key(s.label.name) === key(name) && known.has(weekKey(s.label)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  const at =
    mine.findLast((s) => s.started_at !== null && s.ended_at === null) ??
    mine.find((s) => isPlanned(s) && s.date >= today) ??
    mine.findLast((s) => !isPlanned(s));
  return (at && known.get(weekKey(at.label))) ?? weeks.at(-1);
}

/** The reference maxes in force on a day, for what a plan's weights come to. */
export const maxesOn =
  (oneRms: OneRmEntry[], date: IsoDate): MaxOf =>
  (lift: CompetitionLift) =>
    oneRmInForce(oneRms, lift, date)?.weight_kg ?? null;

/**
 * A program's weeks as the chart takes them. Pass all of its blocks: a block's
 * first week is held against the end of the block before it, which is what the
 * lifter comes from. `drafts` are templates not written yet.
 */
export function stressOf(
  weeks: readonly ProgramWeek[],
  library: readonly Exercise[],
  maxOf: MaxOf,
  drafts: ReadonlySet<Id> = new Set(),
): StressWeek[] {
  const before: number[] = [];
  return weeks.map((w) => {
    const load = workloadOf(
      askedSets(
        w.days.flatMap((d) => d.exercises),
        library,
        maxOf,
      ),
    );
    const ratio = w.week === null ? null : ratioToUsual(load.si, before);
    if (w.week !== null) before.push(load.si);
    return {
      key: weekKey(w),
      label: weekTick(w.week),
      name: weekName(w.week),
      load,
      ratio,
      draft: w.days.some((d) => drafts.has(d.id)),
    };
  });
}

/** "4 weeks, 12.4 to 16.1 stress a week": a program in a line, over its folder. */
export function programLine(weeks: readonly StressWeek[]): string {
  const costs = weeks.map((w) => w.load.si);
  const [low, high] = [Math.min(...costs).toFixed(1), Math.max(...costs).toFixed(1)];
  const stress = low === high ? `${low} stress` : `${low} to ${high} stress`;
  return `${plural(weeks.length, 'week', 'weeks')}, ${stress}${weeks.length > 1 ? ' a week' : ''}`;
}

/** What a day of a week is called beside its name: "Mon", "Day 2". */
export function dayTag(label: Pick<ProgramLabel, 'day' | 'weekday'>): string {
  const day = weekdayKey(label.weekday);
  if (day) return day.charAt(0).toUpperCase() + day.slice(1, 3);
  return label.day === null ? '' : `Day ${label.day}`;
}

// --- what is asked, in few words --------------------------------------------------------

/** "1×1 @8, 4×5 75%", "3×5 100 kg @8": an exercise's working sets as a cell holds them. */
export function askText(prescribed: readonly Target[]): string {
  const rows = targetRows(prescribed.filter((t) => !t.is_warmup));
  if (rows.length === 0) return 'No sets';
  return rows
    .map(({ sets, target }) => {
      const f = rowFigures(target);
      const load = f.load === 'By RPE' ? '' : `${f.load} ${f.unit}`.trim();
      const timed = target.load.kind !== 'weight';
      const each = timed ? load : f.reps;
      return [
        each ? `${sets}×${each}` : plural(sets, 'set', 'sets'),
        timed ? '' : load,
        f.rpe && `@${f.rpe}`,
      ]
        .filter(Boolean)
        .join(' ');
    })
    .join(', ');
}

/** "+2.5", "−1", "0": a step with its sign. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n).replace('-', '−'));

/** "+2.5 kg a week", "+0.5 RPE a week, +1 set", "Same every week". */
export function schemeText(scheme: Scheme, unit: 'kg' | '%' | null): string {
  if (isSame(scheme)) return 'Same every week';
  const of = (n: number, one: string, many: string) =>
    n ? `${signed(n)} ${Math.abs(n) === 1 ? one : many}` : '';
  const [first, ...rest] = [
    scheme.load && unit
      ? unit === '%'
        ? `${signed(scheme.load)}%`
        : `${signed(scheme.load)} kg`
      : '',
    of(scheme.rpe, 'RPE', 'RPE'),
    of(scheme.reps, 'rep', 'reps'),
    of(scheme.sets, 'set', 'sets'),
  ].filter(Boolean);
  return first ? [`${first} a week`, ...rest].join(', ') : 'Same every week';
}

export const KIND_NAMES: Record<WeekKind, string> = {
  build: 'Build',
  repeat: 'Repeat',
  deload: 'Deload',
};

// --- weeks to add ------------------------------------------------------------------------

export const MAX_WEEKS = 8;

/** A template given a place in a program, for it to be repeated from. */
export interface Relabel {
  id: Id;
  label: ProgramLabel;
}

/** What weeks can be added to, and from. */
export interface Growth {
  name: string;
  block: number | null;
  /** The weeks that can be repeated. */
  sources: ProgramWeek[];
  /** The number of the first week added. */
  first: number;
  /** How many to offer at first. */
  count: number;
  /** Templates that become week 1 as the others are written. */
  relabel: Relabel[];
}

export function relabelled(templates: readonly Template[], relabel: readonly Relabel[]) {
  const labels = new Map(relabel.map((r) => [r.id, r.label]));
  return templates.map((t) => {
    const label = labels.get(t.id);
    return label ? { ...t, label } : t;
  });
}

const DEFAULT_WEEKS = 3;

/** More weeks for a block, after its last. One with no week numbers yet becomes week 1. */
export function growBlock(
  templates: readonly Template[],
  name: string,
  block: number | null,
): Growth | null {
  const weeks = programWeeks(templates, name).filter((w) => w.block === block);
  if (weeks.length === 0) return null;
  const spelled = weeks[0].days[0].label.name ?? name;
  const numbered = weeks.filter((w) => w.week !== null);
  if (numbered.length > 0) {
    const first = (numbered.at(-1)?.week ?? 0) + 1;
    return {
      name: spelled,
      block,
      sources: numbered,
      first,
      count: DEFAULT_WEEKS,
      relabel: [],
    };
  }
  const relabel = weeks[0].days.map((d) => ({ id: d.id, label: { ...d.label, week: 1 } }));
  const days = relabelled(weeks[0].days, relabel);
  return {
    name: spelled,
    block,
    sources: [{ block, week: 1, days }],
    first: 2,
    count: DEFAULT_WEEKS,
    relabel,
  };
}

/**
 * More weeks for one template. In a program, those of its whole week; but where
 * the other days already have later weeks, or the template is only now given a
 * program (`name`), those of this day alone, beside what is there.
 */
export function growDay(
  templates: readonly Template[],
  of: Template,
  name: string | null = null,
): Growth | null {
  const program = name ?? of.label.name;
  if (!program?.trim()) return null;
  const there = programWeeks(
    templates.filter((t) => t.id !== of.id),
    program,
  );
  const joining = name !== null;
  const label: ProgramLabel = {
    ...of.label,
    // As the program already spells it, and in the block it has got to.
    name: there[0]?.days[0].label.name ?? program.trim(),
    block: of.label.block ?? (joining ? (there.at(-1)?.block ?? null) : null),
    week: of.label.week ?? 1,
  };
  const week = label.week ?? 1;
  const later = there.filter((w) => w.block === label.block && (w.week ?? 0) > week);
  const numbered = there.some((w) => w.block === label.block && w.week !== null);
  const inLater = later.some((w) => w.days.some((d) => sameDay(of, d, week, w.week ?? 0)));
  const onlyHere = later.length === 0 && (of.label.week !== null || !numbered);
  if (!joining && (onlyHere || inLater)) return growBlock(templates, program, label.block);
  return {
    name: label.name ?? program,
    block: label.block,
    sources: [{ block: label.block, week, days: [{ ...of, label }] }],
    first: week + 1,
    count: Math.min(MAX_WEEKS, later.length || DEFAULT_WEEKS),
    relabel: same(label, of.label) ? [] : [{ id: of.id, label }],
  };
}

/** What the lifter chose for the weeks to add; what they did not is null and follows the rule. */
export interface WeeksDraft {
  /** The `weekKey` of the week repeated. */
  source: string;
  count: number;
  kinds: (WeekKind | null)[];
  schemes: Record<string, Scheme>;
}

/** The last week of a block is its first, unless the lifter says otherwise. */
export const newWeeksDraft = (growth: Growth): WeeksDraft => ({
  source: weekKey(growth.sources[growth.sources.length - 1]),
  count: growth.count,
  kinds: [],
  schemes: {},
});

/** Each new week's kind: as chosen, else building, with a deload at the end of four or more. */
export const kindsOf = (draft: Pick<WeeksDraft, 'count' | 'kinds'>): WeekKind[] =>
  Array.from(
    { length: draft.count },
    (_, i) => draft.kinds[i] ?? (draft.count >= 4 && i === draft.count - 1 ? 'deload' : 'build'),
  );

/** The program with the new weeks among its own, and the ids they stand under meanwhile. */
export function withDrafts(
  templates: readonly Template[],
  growth: Growth,
  made: readonly NewTemplate[],
): { weeks: ProgramWeek[]; drafts: Set<Id> } {
  const fresh = made.map((t, i): Template => ({ ...t, id: `draft ${i}` }));
  return {
    weeks: programWeeks([...relabelled(templates, growth.relabel), ...fresh], growth.name),
    drafts: new Set(fresh.map((t) => t.id)),
  };
}

// --- a week planned ----------------------------------------------------------------------

/** Days of training spread over a week, as offsets from its first: rest falls between where it can. */
const RHYTHMS: readonly (readonly number[])[] = [
  [],
  [0],
  [0, 3],
  [0, 2, 4],
  [0, 1, 3, 4],
  [0, 1, 2, 4, 5],
  [0, 1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5, 6],
];

const spread = (days: number): readonly number[] =>
  RHYTHMS[days] ?? Array.from({ length: days }, (_, i) => Math.floor((i * 7) / days));

/**
 * A date in the week from `monday` for each day of a program's week: its
 * weekday, else its place in the rhythm, counted from today in a week already
 * begun. Null for a day whose weekday has passed, or that no longer fits.
 */
export function datesFor(
  days: readonly Pick<Template, 'label'>[],
  monday: IsoDate,
  today: IsoDate,
): (IsoDate | null)[] {
  const start = monday < today ? today : monday;
  const sunday = addDays(monday, 6);
  const dates = days.map(({ label }) => {
    const on = weekdayKey(label.weekday);
    return on ? addDays(monday, WEEKDAYS.indexOf(on)) : null;
  });
  const taken = new Set(dates);
  // Among days that have a weekday the rest take what is left, in order.
  const rhythm =
    taken.size > 1 || !taken.has(null) ? WEEKDAYS.map((_, i) => i) : spread(days.length);
  const free = rhythm.map((n) => addDays(start, n)).filter((d) => d <= sunday && !taken.has(d));
  return dates.map((date) => {
    const on = date ?? free.shift() ?? null;
    return on !== null && on >= today ? on : null;
  });
}

/** The Monday of the week to offer first: this one while all of its days are still to come. */
export function weekToPlan(days: readonly Pick<Template, 'label'>[], today: IsoDate): IsoDate {
  const monday = weekStart(today);
  return datesFor(days, monday, today).includes(null) ? addDays(monday, 7) : monday;
}

/** Why a day has no date: "Monday has passed", or there is no day left for it. */
export function noDateText(label: Pick<ProgramLabel, 'weekday'>, monday: IsoDate, today: IsoDate) {
  const on = weekdayKey(label.weekday);
  const passed = on !== null && monday <= today && WEEKDAYS.indexOf(on) < weekdayIndex(today);
  return passed
    ? `${on.charAt(0).toUpperCase()}${on.slice(1)} has passed`
    : 'No day left this week';
}

/** A plan already made from this template and not begun: planning the week again would double it. */
export const planOf = (
  template: Template,
  sessions: readonly Session[],
  today: IsoDate,
): Session | null =>
  sessions.find((s) => isPlanned(s) && s.date >= today && madeFrom(s, template)) ?? null;
