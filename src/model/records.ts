import type { Id, Instant, Interval, IsoDate, LoadUnit } from './primitives';
import type { CompetitionLift } from './taxonomy';

/**
 * Everything recorded about your training: sessions and the sets inside them,
 * the templates they start from, and the facts that outlive any one session —
 * reference maxes, records, bodyweight.
 *
 * Two rules hold throughout. Prescribed values are intervals and realized values
 * are scalars. Nothing is stored twice — order comes from array position, units
 * travel with the value they measure, and absent means absent.
 */

/**
 * Set lifecycle, and the single source of truth for whether a set counts.
 *
 *   pending   prescribed, not performed yet. Counts toward nothing. The session
 *             shows as needing input while any set is here
 *   done      performed and complete. Counts, subject to each metric's warm-up
 *             rule. `isComplete` below defines what "complete" requires
 *   skipped   deliberately not performed. Counts toward nothing, and is visible
 *             as a deviation from the prescription
 *
 * There is no separate null policy anywhere in the config, on purpose. A metric
 * asks the state; a set with no RPE simply is not `done`, so the two can never
 * disagree about the same set.
 */
export type SetState = 'pending' | 'done' | 'skipped';

// --- prescription -----------------------------------------------------------

/**
 * Stored exactly as prescribed. A 80%-of-1RM prescription stores 0.80, not the
 * resolved kilograms — the 1RM in force on the session date resolves it for
 * display, so raising your 1RM never rewrites what a past session asked for.
 */
export type WeightPrescription =
  | { mode: 'absolute'; kg: Interval }
  | { mode: 'pct_1rm'; pct: Interval; lift: CompetitionLift }
  | { mode: 'rpe_driven' }
  | { mode: 'bw_plus'; added_kg: Interval };

/**
 * What the set prescribes. Exactly one shape applies, so a timed plank carries
 * no weight prescription and a squat carries no distance.
 */
export type LoadPrescription =
  | { kind: 'weight'; weight: WeightPrescription }
  | { kind: 'time'; seconds: Interval }
  | { kind: 'distance'; meters: Interval };

export interface PrescribedSet {
  id: Id;
  /** Null for time and distance work, which has no rep count. */
  reps: Interval | null;
  rpe: Interval | null;
  load: LoadPrescription;
  is_warmup: boolean;
  notes: string | null;
}

// --- what actually happened -------------------------------------------------

/**
 * What was loaded onto the set. A discriminated union rather than a row of
 * mostly null columns: the unit exists only where a weight does, so there is no
 * such thing as a timed set measured in kilos.
 */
export type Load =
  | { kind: 'weight'; value: number; unit: LoadUnit }
  | { kind: 'time'; seconds: number }
  | { kind: 'distance'; meters: number };

export interface PerformedSet {
  id: Id;
  /** The prescribed set this fulfils. Null for unplanned work. */
  prescribed_id: Id | null;
  state: SetState;
  /** Null for time and distance work, and while `state` is `pending`. */
  reps: number | null;
  /** Null only for warm-ups and `pending` sets. Every working set carries an RPE. */
  rpe: number | null;
  /** Null while `pending` or when `skipped`. */
  load: Load | null;
  is_warmup: boolean;
  notes: string | null;
}

/**
 * What `state: 'done'` requires, so the state cannot lie.
 *
 * A rep-based set needs reps and a load. It also needs an RPE unless it was a
 * warm-up — that rule is why nothing else in the codebase has to ask what a
 * missing RPE means. Time and distance sets carry their measurement instead of
 * reps.
 *
 * Call this before promoting a set to `done`; anything failing it stays
 * `pending`, which is the honest description of a half-entered row.
 */
export function isComplete(set: PerformedSet): boolean {
  if (set.load === null) return false;

  if (set.load.kind === 'weight') {
    if (set.reps === null || set.reps <= 0) return false;
    return set.is_warmup || set.rpe !== null;
  }

  // Time and distance work is measured by its own quantity; reps do not apply.
  const measured = set.load.kind === 'time' ? set.load.seconds : set.load.meters;
  return measured > 0;
}

/**
 * One exercise within a session, with its prescribed and performed sets.
 * Position comes from this object's index in `Session.exercises` — there is
 * deliberately no `order` field, because a stored index can drift out of
 * agreement with the array that holds it.
 */
export interface ExerciseInstance {
  id: Id;
  exercise_id: string;
  /**
   * Target rest between sets, in whole seconds; null is the default for the
   * exercise's tier, which the screen decides. Saved rather than kept on the
   * screen: nudging the rest timer changes it for the rest of the session, and
   * another device showing the session shows the same rest.
   */
  rest_s: number | null;
  prescribed: PrescribedSet[];
  performed: PerformedSet[];
  notes: string | null;
}

// --- sessions ---------------------------------------------------------------

/**
 * Copied from whatever prescription source started the session. Purely
 * descriptive: analysis NEVER groups by these. They exist so the UI can offer a
 * fast way to select a date range. A block is the date bounds of the sessions
 * carrying a label, and everything inside those bounds belongs to it.
 */
export interface ProgramLabel {
  /** The program's own name, e.g. "Off-season 2026". */
  name: string | null;
  block: number | null;
  week: number | null;
  /** Ordinal day within the week as programmed. */
  day: number | null;
  /** Calendar weekday as programmed, e.g. "wednesday". */
  weekday: string | null;
}

export interface Session {
  id: Id;
  /**
   * The aggregation key for everything. Derived from `started_at` in `tz` but
   * stored explicitly, so moving a session to another date is one edit.
   */
  date: IsoDate;
  /**
   * Null while the session is planned: filled in ahead (at lunch, for tonight)
   * and not started yet. Starting it sets this, and its date to that day.
   */
  started_at: Instant | null;
  /** IANA zone, e.g. "Europe/Lisbon". Never a fixed offset — offsets break across DST. */
  tz: string;
  /**
   * `date_only` means entered after the fact with no clock time. Such sessions
   * are excluded from time-of-day and elapsed-hours analysis by construction,
   * rather than polluting it with a fake midnight.
   */
  time_precision: 'instant' | 'date_only';
  /** Null while the session is still open. Duration derives from this. */
  ended_at: Instant | null;
  label: ProgramLabel;
  /** Entered when a bw_plus exercise needs it. Never pre-filled. */
  bodyweight_kg: number | null;
  notes: string | null;
  exercises: ExerciseInstance[];
  created_at: Instant;
  updated_at: Instant;
  /** Last device to write. Used for conflict reporting, never for resolution. */
  device_id: string;
}

/** A reusable, undated skeleton. Set order is array order here too. */
export interface Template {
  id: Id;
  name: string;
  intention: string | null;
  /** Where the template sits in a program; a session started from it copies this. */
  label: ProgramLabel;
  exercises: Array<{
    exercise_id: string;
    /** Copied into a session started from the template (`ExerciseInstance.rest_s`). */
    rest_s: number | null;
    prescribed: Omit<PrescribedSet, 'id'>[];
  }>;
  created_at: Instant;
  updated_at: Instant;
}

// --- what is true of the lifter rather than of any one session ---

/**
 * The reference max that resolves percentage prescriptions. Effective-dated: a
 * percentage on a past session resolves against the entry in force on that date.
 * Always set by hand — the app suggests from e1RM and records but never writes
 * this itself, because one fluke grindy single should not rewrite your
 * programming.
 */
export interface OneRmEntry {
  date: IsoDate;
  lift: CompetitionLift;
  weight_kg: number;
  note: string | null;
}

/**
 * Your best weight at a rep count, from either of the two places a record can
 * come from. The record book shows both together and picks whichever is heavier
 * at each rep count.
 *
 * `session` records are DERIVED — recomputed by scanning sessions, exactly like
 * tonnage and e1RM, because a stored record is a derived value that can fall out
 * of agreement with the set that produced it. They point at that set rather than
 * copying it, so the UI can open the session and show the sets around it.
 *
 * `manual` records are STORED, because nothing can derive them: a competition
 * lift, or anything you did before this app existed. Entering your current
 * records on day one is exactly what these are for, and no recompute will ever
 * touch them.
 */
export type PersonalRecord = SessionRecord | ManualRecord;

export interface SessionRecord {
  source: 'session';
  exercise_id: string;
  /** 1 through RECORD_MAX_REPS. */
  reps: number;
  weight_kg: number;
  date: IsoDate;
  /** Null only for a warm-up, when `definitions.json` counts warm-ups toward records. */
  rpe: number | null;
  session_id: Id;
  exercise_instance_id: Id;
  set_id: Id;
}

/**
 * Identified by date, exercise and reps: a day has one best at each rep count
 * for an exercise, so no separate id is needed.
 */
export interface ManualRecord {
  source: 'manual';
  exercise_id: string;
  reps: number;
  weight_kg: number;
  date: IsoDate;
  /** Optional: a lift from 2019 may have no RPE attached to it. */
  rpe: number | null;
  /** Where it happened, e.g. "Nationals 2026" — the reason it has no session. */
  context: string | null;
}

// --- meets ---------------------------------------------------------------------

/**
 * One attempt at a meet. `exercise_id` is a competition exercise, so sumo and
 * conventional stay apart on one platform; the parser does not check it against
 * the library, the screen that enters it does. There is no live logging, so
 * `good` is always known.
 */
export interface MeetAttempt {
  exercise_id: string;
  weight_kg: number;
  good: boolean;
}

/** An attempt, or null: not taken, or not known. */
export type MeetSlot = MeetAttempt | null;

/** A lift's three attempts, in the order they were taken. */
export type MeetAttempts = [MeetSlot, MeetSlot, MeetSlot];

/**
 * A powerlifting meet: judged, peaked for, lifted on commands, so a different
 * thing from anything lifted in training, kept apart from the record book and
 * from the reference max. A record of its own, one file, entered by hand: ahead,
 * with every attempt empty, or once lifted.
 *
 * The best of a lift and the total are never stored: the heaviest good attempt,
 * and the sum of the three bests, are worked out wherever they are shown
 * (`src/ui/meets.ts`).
 */
export interface Meet {
  /** `<date when created>-<4 random>`. Names its file and never changes, whatever the date does. */
  id: Id;
  date: IsoDate;
  name: string | null;
  location: string | null;
  federation: string | null;
  weight_class: string | null;
  /** Free text: raw, wraps, single-ply, multi-ply, or whatever the federation calls it. */
  equipment: string | null;
  bodyweight_kg: number | null;
  /** A whole number from 1. */
  placing: number | null;
  notes: string | null;
  lifts: Record<CompetitionLift, MeetAttempts>;
  created_at: Instant;
  updated_at: Instant;
  /** Last device to write. Used for conflict reporting, never for resolution. */
  device_id: string;
}

export interface BodyweightEntry {
  date: IsoDate;
  weight_kg: number;
  source: 'manual' | 'import';
}

// --- conflicts ---------------------------------------------------------------

/** A table row as it appears in its CSV file: column name to cell text. */
export type TableRow = Record<string, string>;

/**
 * The version that did not stand when two devices changed the same record
 * differently. The version that stands is whatever
 * the data holds now; it is not copied here. Written once, only ever deleted.
 */
export interface ConflictRecord {
  /** `<date found>-<4 random>`, e.g. `2026-09-27-7xq2`. Names its file. */
  id: Id;
  /** The log-repo file in conflict. */
  path: string;
  /** For a table, the row's key as column to cell text; null for a file. */
  key: TableRow | null;
  found_at: Instant;
  /** The device whose version this is. */
  device_id: string;
  /** That device's version: the whole record, the row, or null if it had deleted it. */
  version: Session | Template | Meet | TableRow | null;
}
