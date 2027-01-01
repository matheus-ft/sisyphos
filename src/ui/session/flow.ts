import type {
  BodyweightEntry,
  Exercise,
  ExerciseInstance,
  Id,
  PerformedSet,
  Session,
} from '../../model';
import { boulderProgress } from '../finish';
import {
  MAX_REST_S,
  REST_STORAGE_KEY,
  lastDoneSetId,
  nextPendingSet,
  restClock,
  restTargetS,
  type NextSet,
  type RestState,
} from '../rest';
import { formatSet, planSet } from '../session';
import type { Suggestion } from '../suggest';

/**
 * What happens around saving a set: the toast and its undo, the rest it starts
 * and what comes after it, the boulder's readout, the weigh-in offer. Pure;
 * SessionView and live.svelte.ts wire it.
 */

// --- what came before ---------------------------------------------------------------

/**
 * The sessions "last time" and the suggested weight look back through: those on
 * or before this session's date, so a session logged for last month is not
 * compared with what the lifter did last week.
 */
export function sessionsBefore(sessions: Session[], date: Session['date']): Session[] {
  return sessions.filter((s) => s.date <= date);
}

// --- a set just saved ---------------------------------------------------------------

export interface SavedSet {
  instance: ExerciseInstance;
  set: PerformedSet;
  /** 1-based among the exercise's working sets, or among its warm-ups when `warmup`. */
  number: number;
  warmup: boolean;
}

/**
 * The first set that is done in `after` and was not in `before`: what a save
 * just finished. Null when the edit finished nothing (a number typed, a set
 * corrected or undone).
 */
export function savedSet(before: Session, after: Session): SavedSet | null {
  const was = new Set(
    before.exercises.flatMap((e) => e.performed.filter((s) => s.state === 'done').map((s) => s.id)),
  );
  for (const instance of after.exercises) {
    for (const set of instance.performed) {
      if (set.state !== 'done' || was.has(set.id)) continue;
      const kind = instance.performed.filter((s) => s.is_warmup === set.is_warmup);
      return {
        instance,
        set,
        number: kind.findIndex((s) => s.id === set.id) + 1,
        warmup: set.is_warmup,
      };
    }
  }
  return null;
}

/** "Set 2 saved" and its figures, "92.5 × 5 @ 8": the undo toast's words. */
export function savedToast(
  saved: SavedSet,
  exercise: Exercise | undefined,
): { message: string; strong: string } {
  return {
    message: `${saved.warmup ? 'Warm-up' : 'Set'} ${saved.number} saved`,
    strong: formatSet(saved.set, exercise),
  };
}

/** The session with one set put back as it was: an undo that leaves later edits alone. */
export function restoreSet(session: Session, instanceId: Id, before: PerformedSet): Session {
  return {
    ...session,
    exercises: session.exercises.map((e) =>
      e.id === instanceId
        ? { ...e, performed: e.performed.map((s) => (s.id === before.id ? before : s)) }
        : e,
    ),
  };
}

/**
 * The undo of a set saved a moment ago, put into the session as it is now. The
 * toast outlives the screen it came from, so the session is looked up by id
 * among those held now (the lifter may have gone back to Train), and the undo
 * is nothing once the session is gone.
 */
export function undoSet(
  sessions: Session[],
  sessionId: Id,
  instanceId: Id,
  before: PerformedSet,
): Session | null {
  const now = sessions.find((s) => s.id === sessionId);
  return now ? restoreSet(now, instanceId, before) : null;
}

// --- the suggested weight -----------------------------------------------------------

/**
 * The working sets still to do that the plan asks the same of as `like`, in
 * order: a weight suggested for a top set says nothing about its back-offs.
 */
export function setsLeft(instance: ExerciseInstance, like: PerformedSet): PerformedSet[] {
  const asked = (set: PerformedSet) => {
    const p = instance.prescribed.find((x) => x.id === set.prescribed_id);
    return p ? JSON.stringify([p.reps, p.rpe, p.load]) : null;
  };
  return instance.performed.filter(
    (s) => s.state === 'pending' && !s.is_warmup && asked(s) === asked(like),
  );
}

/** The weight suggested for a set, on it and the sets left like it; their reps stay as they were, and none is done by it. */
export function suggestToAll(
  session: Session,
  instanceId: Id,
  like: PerformedSet,
  s: Suggestion,
): Session {
  const instance = session.exercises.find((e) => e.id === instanceId);
  if (!instance) return session;
  return setsLeft(instance, like).reduce(
    (next, set) =>
      planSet(next, instanceId, set.id, { amount: s.load, unit: s.unit }, 'weight', s.unit),
    session,
  );
}

// --- the rest it starts -------------------------------------------------------------

/** Kept on the phone, per session, so a relaunch between sets keeps counting. */
export const restKey = (sessionId: Id) => `${REST_STORAGE_KEY}.${sessionId}`;

/** The target rest of an exercise now: its own, else its tier's (an unknown exercise rests like a low-spec one). */
export function targetOf(instance: ExerciseInstance, exercise: Exercise | undefined): number {
  return restTargetS(exercise?.tier ?? 'low_spec', instance.rest_s);
}

/**
 * Whether saving this set starts a rest: a working set with no later working
 * set of its exercise done yet, so the latest one lifted. Giving an earlier set
 * its missing RPE while a later one's rest runs is a correction, not a lift, and
 * leaves that rest running as it was.
 */
export function startsRest(saved: SavedSet, session?: Session): boolean {
  if (saved.warmup) return false;
  const lifted = (s: PerformedSet) => s.state === 'done' && !s.is_warmup;
  const sets = saved.instance.performed;
  const at = sets.findIndex((s) => s.id === saved.set.id);
  if (sets.slice(at + 1).some(lifted)) return false;
  // Filling in the last exercise's RPE once the next one is under way: the lifter
  // has moved on, and the rest that runs is the later exercise's.
  const exercises = session?.exercises ?? [];
  const here = exercises.findIndex((e) => e.id === saved.instance.id);
  return here === -1 || !exercises.slice(here + 1).some((e) => e.performed.some(lifted));
}

export function restStarted(
  saved: SavedSet,
  exercise: Exercise | undefined,
  now: number,
): RestState {
  return {
    startedAt: now,
    instanceId: saved.instance.id,
    setId: saved.set.id,
    targetS: targetOf(saved.instance, exercise),
  };
}

/** The same rest: one started by the same save, whatever object holds it now. */
export function sameRest(a: RestState | null, b: RestState): boolean {
  return a !== null && a.startedAt === b.startedAt && a.setId === b.setId;
}

/**
 * A rest worth keeping on screen: one kept past the longest target there is
 * (a session left open overnight, a tab restored days later) would only show a
 * count of hours, so it is dropped.
 */
export function restFresh(state: RestState, now: number): boolean {
  return now - state.startedAt <= MAX_REST_S * 1000;
}

/**
 * The set that comes after the one the rest follows. A rest whose set has since
 * been undone or removed follows the exercise's last done working set instead,
 * so "next" never points at a set that is gone.
 */
export function restNextSet(session: Session, state: RestState): NextSet | null {
  const exists = (id: Id) => session.exercises.some((e) => e.performed.some((s) => s.id === id));
  const after =
    state.setId && exists(state.setId) ? state.setId : lastDoneSetId(session, state.instanceId);
  return after ? nextPendingSet(session, after) : null;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export interface RestReadout {
  /** "1:13", or "+0:12" once over. */
  text: string;
  /** "3:00". */
  of: string;
  over: boolean;
  /** How much of the target has passed, 0 to 1. */
  fraction: number;
}

export function restReadout(startedAt: number, targetS: number, now: number): RestReadout {
  const c = restClock(startedAt, targetS, now);
  return {
    text: c.over ? `+${clock(c.overtimeS)}` : clock(c.remainingS),
    of: clock(targetS),
    over: c.over,
    fraction: c.fraction,
  };
}

// --- the boulder --------------------------------------------------------------------

export interface Climb {
  fraction: number;
  done: number;
  /** The sets the readout counts against: never fewer than are done. */
  of: number;
}

/**
 * The boulder's place and the header's "9 of 15". A finished session is at the
 * top, and a target never reads below what is done ("16 of 15" would be wrong
 * the moment the lifter adds a set).
 */
export function climb(session: Session, others: Session[]): Climb {
  const b = boulderProgress(session, others, { finished: session.ended_at !== null });
  return { fraction: b.fraction, done: b.done, of: Math.max(b.target, b.done) };
}

// --- the weigh-in -------------------------------------------------------------------

/**
 * The weigh-in to offer saving: the bodyweight typed into the session when no
 * weigh-in is on record for that date, so the lifter's trend gets it with one
 * tap instead of typing it twice.
 */
export function weighInOffer(
  session: Session,
  bodyweights: BodyweightEntry[],
): BodyweightEntry | null {
  if (session.bodyweight_kg === null) return null;
  if (bodyweights.some((b) => b.date === session.date)) return null;
  return { date: session.date, weight_kg: session.bodyweight_kg, source: 'manual' };
}
