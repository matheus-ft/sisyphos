import type { Exercise, Id, IsoDate, PerformedSet, Session, Tier } from '../model';
import { addDays, MONTH_NAMES, weekStart } from '../metrics/dates';
import { compareSessions } from '../metrics/flatten';
import type { RecordEvent } from '../metrics/records';
import {
  bestSetOf,
  type BestSet,
  type CalendarDay,
  type HistoryRow,
  type HistoryWeek,
} from './history';
import { formatMinutes, sessionMinutes } from './format';
import { formatSet } from './session';

/**
 * The words and choices of the History screens that history.ts leaves out: the
 * filter's exercises, the row and week lines, what a tapped day does, and one
 * exercise's own history.
 */

// --- the exercise filter ------------------------------------------------------------

/** Exercises that appear in at least one session, by name: what the filter can pick. */
export function exercisesInLog(
  sessions: readonly Session[],
  library: readonly Exercise[],
): Exercise[] {
  const seen = new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exercise_id)));
  return library.filter((e) => seen.has(e.id)).sort((a, b) => a.name.localeCompare(b.name));
}

// --- the list -----------------------------------------------------------------------

const month = (date: IsoDate) => MONTH_NAMES[Number(date.slice(5, 7)) - 1];
const day = (date: IsoDate) => Number(date.slice(8));

/** "This week", "Last week", "15 to 21 December", "28 Sep to 4 Oct", with the year when it is not this one. */
export function weekLabel(start: IsoDate, today: IsoDate): string {
  const now = weekStart(today);
  if (start === now) return 'This week';
  if (start === addDays(now, -7)) return 'Last week';
  if (start === addDays(now, 7)) return 'Next week';
  const end = addDays(start, 6);
  const span =
    start.slice(0, 7) === end.slice(0, 7)
      ? `${day(start)} to ${day(end)} ${month(end)}`
      : `${day(start)} ${month(start).slice(0, 3)} to ${day(end)} ${month(end).slice(0, 3)}`;
  return end.slice(0, 4) === today.slice(0, 4) ? span : `${span} ${end.slice(0, 4)}`;
}

/** The nearer an exercise is to the platform, the better it speaks for its lift. */
const TIERS: readonly Tier[] = ['comp', 'high_spec', 'low_spec', 'acc'];

/** "Bench", "Conventional": a platform lift needs no more, and a row has no room for it. */
const shortName = (e: Exercise): string =>
  e.tier === 'comp' ? e.name.replace(/ (Press|Deadlift)$/, '') : e.name;

export interface LiftBest {
  exerciseId: string;
  name: string;
  /** "142.5 × 5 @ 8" */
  text: string;
}

/**
 * What a session's row says was lifted: the best set of each competition lift
 * it trained, from the exercise nearest to that lift. A session with none of
 * them gives its first two exercises, as its name does.
 */
export function liftBests(
  session: Session,
  byId: ReadonlyMap<string, Exercise>,
  bodyweightAt?: (date: IsoDate) => number | null,
): LiftBest[] {
  const trained = [...new Set(session.exercises.map((e) => e.exercise_id))].flatMap((id) => {
    const exercise = byId.get(id);
    const best = exercise && bestSetOf(session, exercise, bodyweightAt);
    return best ? [{ exercise, best }] : [];
  });
  const byLift = new Map<string, (typeof trained)[number]>();
  for (const t of trained) {
    const lift = t.exercise.base_lift;
    if (!lift) continue;
    const held = byLift.get(lift);
    if (!held || TIERS.indexOf(t.exercise.tier) < TIERS.indexOf(held.exercise.tier)) {
      byLift.set(lift, t);
    }
  }
  const shown = byLift.size > 0 ? [...byLift.values()] : trained.slice(0, 2);
  return shown.map(({ exercise, best }) => ({
    exerciseId: exercise.id,
    name: shortName(exercise),
    text: setText(best.set, exercise),
  }));
}

/**
 * The exercises a row does not name already, "Also Barbell Row, Plank"; with no
 * best set yet, as on a plan, all of them by name. Null when there are none.
 */
export function otherExercises(
  session: Session,
  byId: ReadonlyMap<string, Exercise>,
  bests: readonly LiftBest[],
): string | null {
  const ids = [...new Set(session.exercises.map((e) => e.exercise_id))];
  // Without a main lift the session is called after its first two exercises (`sessionName`).
  const inName = ids.some((id) => byId.get(id)?.base_lift) ? [] : ids.slice(0, 2);
  const named = new Set([...inName, ...bests.map((b) => b.exerciseId)]);
  const rest = ids.filter((id) => !named.has(id)).map((id) => byId.get(id)?.name ?? id);
  if (rest.length === 0) return null;
  return `${named.size > 0 ? 'Also ' : ''}${rest.join(', ')}`;
}

/** "18:30", when a session started, on the clock where it was lifted; null for a plan or one logged after the fact. */
export function startClock(session: Session): string | null {
  if (session.started_at === null || session.time_precision === 'date_only') return null;
  return clockIn(session.tz).format(new Date(session.started_at));
}

const clocks = new Map<string, Intl.DateTimeFormat>();

function clockIn(tz: string): Intl.DateTimeFormat {
  const kept = clocks.get(tz);
  if (kept) return kept;
  const as = (timeZone?: string) =>
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    });
  let clock: Intl.DateTimeFormat;
  try {
    clock = as(tz);
  } catch {
    clock = as(); // A zone this phone does not know.
  }
  clocks.set(tz, clock);
  return clock;
}

/** How long a session took, "54 min", after its start, "18:30, 54 min", where a day holds several. */
export function rowTime({ session, shared }: HistoryRow): string | null {
  const minutes = session.ended_at === null ? null : sessionMinutes(session);
  const parts = [
    shared ? startClock(session) : null,
    minutes === null ? null : formatMinutes(minutes),
  ].filter((p) => p !== null);
  return parts.length ? parts.join(', ') : null;
}

export const e1rmText = (kg: number): string => String(Math.round(kg));

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Done working sets of one exercise in one session. */
export function exerciseSets(session: Session, exerciseId: string): number {
  return session.exercises
    .filter((e) => e.exercise_id === exerciseId)
    .reduce((n, e) => n + e.performed.filter((s) => s.state === 'done' && !s.is_warmup).length, 0);
}

/** The working sets a plan holds for one exercise, done or not. */
function plannedSets(session: Session, exerciseId: string): number {
  return session.exercises
    .filter((e) => e.exercise_id === exerciseId)
    .reduce((n, e) => n + e.performed.filter((s) => !s.is_warmup).length, 0);
}

/** The row's second line when filtered: "4 sets, estimated max 118 kg", or for a plan "4 sets planned". */
export function filteredLead(row: HistoryRow, exerciseId: string): string {
  if (row.planned) {
    const n = plannedSets(row.session, exerciseId);
    return n > 0 ? `${plural(n, 'set', 'sets')} planned` : 'Planned';
  }
  const sets = plural(exerciseSets(row.session, exerciseId), 'set', 'sets');
  return row.best?.e1rm != null ? `${sets}, estimated max ${e1rmText(row.best.e1rm)} kg` : sets;
}

/** What a session still needs said of it: "Under way, 3 sets open", "Planned", "2 sets left open"; null when nothing. */
export function rowState(row: HistoryRow): string | null {
  if (row.planned) return 'Planned';
  const open = row.pendingSets > 0 ? plural(row.pendingSets, 'set', 'sets') : null;
  if (row.session.started_at !== null && row.session.ended_at === null) {
    return open ? `Under way, ${open} open` : 'Under way';
  }
  return open && `${open} left open`;
}

/** The week head's summary: "3 sessions, 41 sets", or "best 112 kg" when filtered. */
export function weekSummary(week: HistoryWeek, filtered: boolean): string {
  const { sessions, planned, sets } = week.counts;
  const best = filtered ? Math.max(0, ...week.rows.map((r) => r.best?.e1rm ?? 0)) : 0;
  if (best > 0) return `best ${e1rmText(best)} kg`;
  const done = sessions - planned;
  return [
    done > 0 ? plural(done, 'session', 'sessions') : null,
    planned > 0 ? `${planned} planned` : null,
    !filtered && sets > 0 ? plural(sets, 'set', 'sets') : null,
  ]
    .filter((p) => p !== null)
    .join(', ');
}

/**
 * Where to put the laurel and the calendar's dot. With a filter on, only
 * records of that exercise count: a bench record must not mark a day on the
 * squat's history.
 */
export function recordMarks(
  events: readonly RecordEvent[],
  exerciseId?: string,
): { sessions: Set<Id>; days: Set<IsoDate> } {
  const kept = exerciseId ? events.filter((e) => e.exercise_id === exerciseId) : events;
  return {
    sessions: new Set(kept.map((e) => e.session_id)),
    days: new Set(kept.map((e) => e.date)),
  };
}

// --- the calendar -------------------------------------------------------------------

export type DayTap = { kind: 'none' } | { kind: 'open'; id: Id } | { kind: 'show'; ids: Id[] };

/** One session opens at once; several are shown in the list below; an empty day does nothing. */
export function dayTap(day: CalendarDay): DayTap {
  const ids = [...day.sessions, ...day.planned];
  if (ids.length === 0) return { kind: 'none' };
  return ids.length === 1 ? { kind: 'open', id: ids[0] } : { kind: 'show', ids };
}

/** What a screen reader hears for a day: "4 October, 2 sessions, record set". */
export function dayAria(day: CalendarDay, longDate: string): string {
  const parts = [longDate];
  if (day.sessions.length > 0) parts.push(plural(day.sessions.length, 'session', 'sessions'));
  if (day.planned.length > 0) parts.push(`${day.planned.length} planned`);
  if (day.record) parts.push('record set');
  if (day.today) parts.push('today');
  return parts.join(', ');
}

// --- one exercise's history ---------------------------------------------------------

export interface VisitLine {
  text: string;
  /** Holds the best set of the visit: the one its estimated max came from, or the longest hold. */
  best: boolean;
}

export interface ExerciseVisit {
  session: Session;
  /** Done working sets, consecutive identical ones folded: "140 × 5 @ 8 ×3". */
  sets: VisitLine[];
  warmups: number;
  best: BestSet | null;
}

export interface ExerciseHistoryView {
  /** Months, newest first, each with its sessions newest first. */
  months: { key: string; label: string; visits: ExerciseVisit[] }[];
  sessions: number;
  /** The best e1RM of any visit, with when it was set; null when no set can be priced. */
  bestE1rm: { kg: number; date: IsoDate } | null;
  /** For timed work, which has no e1RM: the longest hold, as a clock, and when. */
  longest: { text: string; date: IsoDate } | null;
}

/** The first `count` visits of a history, still by month; a month's `visits` may be cut, its `total` is not. */
export function newestVisits(
  months: ExerciseHistoryView['months'],
  count: number,
): (ExerciseHistoryView['months'][number] & { total: number })[] {
  const out: ReturnType<typeof newestVisits> = [];
  let left = count;
  for (const m of months) {
    if (left <= 0) break;
    out.push({ ...m, visits: m.visits.slice(0, left), total: m.visits.length });
    left -= m.visits.length;
  }
  return out;
}

/** A hold as a clock, "0:45", so that 45 s and 1:00 read as one kind of figure in a list. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

function setText(set: PerformedSet, exercise: Exercise): string {
  return set.load?.kind === 'time' ? clock(set.load.seconds) : formatSet(set, exercise);
}

function fold(sets: PerformedSet[], exercise: Exercise, best: PerformedSet | null): VisitLine[] {
  const out: { text: string; n: number; best: boolean }[] = [];
  for (const set of sets) {
    const text = setText(set, exercise);
    const last = out.at(-1);
    if (last?.text === text) {
      last.n += 1;
      last.best ||= set === best;
    } else out.push({ text, n: 1, best: set === best });
  }
  return out.map(({ text, n, best }) => ({ text: n > 1 ? `${text} ×${n}` : text, best }));
}

export function exerciseHistory(
  exercise: Exercise,
  sessions: readonly Session[],
  bodyweightAt?: (date: IsoDate) => number | null,
): ExerciseHistoryView {
  const visits: ExerciseVisit[] = [];
  for (const session of [...sessions].sort(compareSessions).reverse()) {
    const performed = session.exercises
      .filter((e) => e.exercise_id === exercise.id)
      .flatMap((e) => e.performed.filter((s) => s.state === 'done'));
    const working = performed.filter((s) => !s.is_warmup);
    if (working.length === 0) continue;
    const best = bestSetOf(session, exercise, bodyweightAt);
    visits.push({
      session,
      sets: fold(working, exercise, best?.set ?? null),
      warmups: performed.length - working.length,
      best: best && { ...best, text: setText(best.set, exercise) },
    });
  }

  const months: ExerciseHistoryView['months'] = [];
  for (const visit of visits) {
    const key = visit.session.date.slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.visits.push(visit);
    else {
      months.push({ key, label: `${month(key)} ${key.slice(0, 4)}`, visits: [visit] });
    }
  }

  let bestE1rm: ExerciseHistoryView['bestE1rm'] = null;
  for (const { session, best } of visits) {
    if (best?.e1rm != null && (bestE1rm === null || best.e1rm > bestE1rm.kg)) {
      bestE1rm = { kg: best.e1rm, date: session.date };
    }
  }

  let longest: { seconds: number; date: IsoDate } | null = null;
  for (const { session, best } of visits) {
    const load = best?.set.load;
    if (load?.kind === 'time' && (longest === null || load.seconds > longest.seconds)) {
      longest = { seconds: load.seconds, date: session.date };
    }
  }

  return {
    months,
    sessions: visits.length,
    bestE1rm,
    longest: longest && { text: clock(longest.seconds), date: longest.date },
  };
}
