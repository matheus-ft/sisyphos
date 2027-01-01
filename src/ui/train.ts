import type { Exercise, IsoDate, ProgramLabel, Session, Template } from '../model';
import { addDays, daysBetween, weekdayIndex } from '../metrics/dates';
import {
  dayAndMonth,
  formatMinutes,
  longDate,
  programLabel,
  sessionMinutes,
  weekday,
  weekOf,
  workingSets,
} from './format';
import { monthGrid, monthOf, type CalendarDay } from './history';

/**
 * What the Train tab shows when asked what to do today: the plans, sorted by
 * how soon they are due, the line about the last session, and the names it
 * gives a plan. Pure, so the screen has nothing to decide.
 */

export const isPlanned = (s: Session): boolean => s.started_at === null && s.ended_at === null;

export interface Plans {
  /** Planned for today. */
  today: Session[];
  /** Planned for an earlier date and never started, oldest first. */
  overdue: Session[];
  /** Later in the same Monday-to-Sunday week as today. */
  thisWeek: Session[];
  /** Beyond this week. */
  ahead: Session[];
}

const byDate = (a: Session, b: Session): number =>
  a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at);

export function plansOf(sessions: readonly Session[], today: IsoDate): Plans {
  const plans = sessions.filter(isPlanned).sort(byDate);
  const week = weekOf(today);
  return {
    today: plans.filter((s) => s.date === today),
    overdue: plans.filter((s) => s.date < today),
    thisWeek: plans.filter((s) => s.date > today && weekOf(s.date) === week),
    ahead: plans.filter((s) => s.date > today && weekOf(s.date) !== week),
  };
}

/** The last session finished, newest by date, then by when it started. */
export function lastFinished(sessions: readonly Session[]): Session | null {
  const done = sessions.filter((s) => s.ended_at !== null);
  return (
    done.sort(
      (a, b) =>
        b.date.localeCompare(a.date) || (b.started_at ?? '').localeCompare(a.started_at ?? ''),
    )[0] ?? null
  );
}

/** "Last session Friday, 54 min, 7 sets": a weekday only while it is unambiguous. */
export function lastSessionLine(session: Session, today: IsoDate): string {
  const ago = daysBetween(session.date, today);
  const when =
    ago <= 0
      ? 'today'
      : ago === 1
        ? 'yesterday'
        : ago <= 6
          ? weekday(session.date)
          : dayAndMonth(session.date);
  const minutes = sessionMinutes(session);
  const sets = workingSets(session);
  return [
    `Last session ${when}`,
    minutes !== null ? formatMinutes(minutes) : null,
    `${sets} ${sets === 1 ? 'set' : 'sets'}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * The plan Train puts first: today's, else the soonest to come, else the one
 * missed most recently. A plan missed weeks ago never stands before a new one.
 */
export function nextPlan(plans: Plans): Session | null {
  return plans.today[0] ?? plans.thisWeek[0] ?? plans.ahead[0] ?? plans.overdue.at(-1) ?? null;
}

/** When a plan is for: "Today", "Tomorrow", "Friday 9 October", "Thursday 1 October, not started". */
export function planDay(date: IsoDate, today: IsoDate): string {
  const ahead = daysBetween(today, date);
  if (ahead === 0) return 'Today';
  if (ahead === 1) return 'Tomorrow';
  return ahead < 0 ? `${longDate(date)}, not started` : longDate(date);
}

/** The seven days around today, Sunday first as in the calendar, with what is on each. */
export function weekDays(sessions: readonly Session[], today: IsoDate): CalendarDay[] {
  const sunday = addDays(today, -((weekdayIndex(today) + 1) % 7));
  const { year, month } = monthOf(today);
  const weeks = monthGrid(year, month, sessions, { today }).weeks;
  return weeks.find((week) => week[0].date === sunday) ?? [];
}

/** The same words told apart, for a menu: "Squat and bench", "Squat and bench (2)". */
export function toldApart(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} (${n})`;
  });
}

/**
 * A plan has no name of its own, so it is named by the lifts it trains, the
 * way a lifter would say it: "Squat and bench", "Squat, bench and deadlift".
 * With no competition lift in it, by its first exercises.
 */
export function sessionName(
  session: Pick<Session, 'exercises'>,
  library: readonly Exercise[],
): string {
  const byId = new Map(library.map((e) => [e.id, e]));
  const lifts = new Set<string>();
  for (const e of session.exercises) {
    const lift = byId.get(e.exercise_id)?.base_lift;
    if (lift) lifts.add(lift);
  }
  const words =
    lifts.size > 0
      ? [...lifts]
      : session.exercises.slice(0, 2).map((e) => byId.get(e.exercise_id)?.name ?? e.exercise_id);
  if (words.length === 0) return 'Empty session';
  const sentence =
    words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** A template's second line: its program label, else how many exercises it holds. */
export function templateLine(template: Pick<Template, 'label' | 'exercises'>): string {
  const label: ProgramLabel = template.label;
  const text = programLabel(label);
  if (text) return text;
  const n = template.exercises.length;
  return n === 0 ? 'Nothing in it yet' : `${n} ${n === 1 ? 'exercise' : 'exercises'}`;
}

/**
 * A template's second line inside its program's folder and block, which say the
 * rest: "Week 6, day 1, Mon", else how many exercises it holds.
 */
export function templatePlace(template: Pick<Template, 'label' | 'exercises'>): string {
  const { week, day, weekday: on } = template.label;
  const weekdayName = on?.trim();
  const text = [
    week !== null ? `week ${week}` : null,
    day !== null ? `day ${day}` : null,
    weekdayName
      ? weekdayName.charAt(0).toUpperCase() + weekdayName.slice(1, 3).toLowerCase()
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  if (text) return text.charAt(0).toUpperCase() + text.slice(1);
  return templateLine({ ...template, label: NO_LABEL });
}

const NO_LABEL: ProgramLabel = { name: null, block: null, week: null, day: null, weekday: null };
