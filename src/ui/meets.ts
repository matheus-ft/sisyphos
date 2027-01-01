import { daysBetween } from '../metrics/dates';
import { CONFIG } from '../metrics/definitions';
import type {
  CompetitionLift,
  Exercise,
  Id,
  Instant,
  IsoDate,
  Meet,
  MeetAttempt,
  MeetAttempts,
  Session,
} from '../model';
import { dayAndMonth } from './format';
import {
  BODYWEIGHT_RANGE,
  kgText,
  LIFTS,
  MAX_RANGE,
  parseKg,
  stanceText,
  validDate,
  whenText,
  type BestLine,
  type Problem,
} from './lifter';

/**
 * Meets as the Agora pages show them: what a meet came to, the lifter's bests
 * across all of them, and the rules for entering one. A meet stores only what
 * happened on the platform (`Meet` in model/records.ts); its best of a lift,
 * its total and every best across meets are worked out here, on each call,
 * and never saved (DATA.md, The files).
 */

/** Attempts a lift has at a meet. */
export const ATTEMPTS = 3;

/** "Squat", "Bench", "Deadlift": a lift as a heading. */
export const LIFT_NAMES: Record<CompetitionLift, string> = {
  squat: 'Squat',
  bench: 'Bench',
  deadlift: 'Deadlift',
};

/** What the equipment field suggests; any text is accepted. */
export const EQUIPMENT_SUGGESTIONS: readonly string[] = ['raw', 'wraps', 'single-ply', 'multi-ply'];

const round = (kg: number) => Math.round(kg * 100) / 100;

// --- what a meet came to ---------------------------------------------------------------

/** The heaviest good attempt of a lift's three; the earlier of two equal ones. Null if none was good. */
export function liftBest(slots: MeetAttempts): MeetAttempt | null {
  return slots.reduce<MeetAttempt | null>(
    (best, slot) => (slot?.good && (!best || slot.weight_kg > best.weight_kg) ? slot : best),
    null,
  );
}

/** The sum of the three lifts' bests; null while any lift has no good attempt. */
export function meetTotal(meet: Meet): number | null {
  let total = 0;
  for (const lift of LIFTS) {
    const best = liftBest(meet.lifts[lift]);
    if (!best) return null;
    total += best.weight_kg;
  }
  return round(total);
}

/** Newest first: by date, then by id, so two meets on one day keep one order. */
export function meetsNewestFirst(meets: readonly Meet[]): Meet[] {
  return [...meets].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** Meets still to come, soonest first; one today is among them until it has an attempt. */
export function meetsAhead(meets: readonly Meet[], today: IsoDate): Meet[] {
  return meetsNewestFirst(meets)
    .filter((m) => isAhead(m, today))
    .reverse();
}

/** Meets lifted, newest first. */
export function meetsBehind(meets: readonly Meet[], today: IsoDate): Meet[] {
  return meetsNewestFirst(meets).filter((m) => !isAhead(m, today));
}

function isAhead(meet: Meet, today: IsoDate): boolean {
  return meet.date === today ? !hasBeenLifted(meet) : meet.date > today;
}

/** Whether it has any attempt, good or missed. */
export function hasBeenLifted(meet: Meet): boolean {
  return LIFTS.some((lift) => meet.lifts[lift].some((slot) => slot !== null));
}

// --- bests across meets ----------------------------------------------------------------

/** One good attempt, with the meet it was made at. */
export interface MeetLift {
  kg: number;
  exercise_id: string;
  date: IsoDate;
  meet_id: Id;
  /** The meet's name, if it has one. */
  meet: string | null;
}

/** Every good attempt of a lift in every meet, as `MeetLift`s. */
function goodAttempts(meets: readonly Meet[], lift: CompetitionLift): MeetLift[] {
  return meets.flatMap((meet) =>
    meet.lifts[lift].flatMap((slot) =>
      slot?.good
        ? [
            {
              kg: slot.weight_kg,
              exercise_id: slot.exercise_id,
              date: meet.date,
              meet_id: meet.id,
              meet: meet.name,
            },
          ]
        : [],
    ),
  );
}

/** The heavier; on a tie the earlier meet, as the record book keeps the first to lift it. */
function heaviest(rows: readonly MeetLift[]): MeetLift | null {
  return rows.reduce<MeetLift | null>(
    (best, r) =>
      !best ||
      r.kg > best.kg ||
      (r.kg === best.kg &&
        (r.date < best.date || (r.date === best.date && r.meet_id < best.meet_id)))
        ? r
        : best,
    null,
  );
}

/** The heaviest good attempt a lift ever had at a meet, whichever exercise it was; null if none. */
export function bestOfLift(meets: readonly Meet[], lift: CompetitionLift): MeetLift | null {
  return heaviest(goodAttempts(meets, lift));
}

/** The heaviest good attempt of one exercise ever made at a meet: sumo and conventional apart. */
export function bestOfExercise(meets: readonly Meet[], exerciseId: string): MeetLift | null {
  return heaviest(
    LIFTS.flatMap((lift) => goodAttempts(meets, lift)).filter((r) => r.exercise_id === exerciseId),
  );
}

/**
 * The exercises a lift was ever taken as at a meet, good or missed. A stance is
 * named only when there is more than one: with one, naming it adds nothing.
 */
function stancesTaken(meets: readonly Meet[], lift: CompetitionLift): Set<string> {
  return new Set(meets.flatMap((m) => m.lifts[lift].flatMap((s) => (s ? [s.exercise_id] : []))));
}

/** Per lift, "Sumo" or "Conventional": how it was done at `meet`; null where there is nothing to tell apart. */
export function meetStances(
  meet: Meet,
  meets: readonly Meet[],
  library: readonly Exercise[],
): Record<CompetitionLift, string | null> {
  const stance = (lift: CompetitionLift): string | null => {
    const here = [...stancesTaken([meet], lift)];
    if (here.length === 0 || stancesTaken(meets, lift).size < 2) return null;
    return here.map((id) => stanceText(library.find((e) => e.id === id)?.name ?? id)).join(' and ');
  };
  return { squat: stance('squat'), bench: stance('bench'), deadlift: stance('deadlift') };
}

/**
 * The lift's all-time meet best as a reference max's card shows it, naming the
 * stance once the lifter has taken more than one to a meet.
 */
export function meetBestLine(
  lift: CompetitionLift,
  meets: readonly Meet[],
  library: readonly Exercise[],
): BestLine | null {
  const best = bestOfLift(meets, lift);
  if (!best) return null;
  const name = library.find((e) => e.id === best.exercise_id)?.name ?? best.exercise_id;
  return {
    kg: best.kg,
    date: best.date,
    exercise: stancesTaken(meets, lift).size > 1 ? name : null,
    meet: best.meet,
  };
}

/** The best total across meets, the earlier on a tie; null while no meet has one. */
export function bestTotal(
  meets: readonly Meet[],
): { kg: number; date: IsoDate; meet_id: Id; meet: string | null } | null {
  let best: { kg: number; date: IsoDate; meet_id: Id; meet: string | null } | null = null;
  for (const meet of meets) {
    const kg = meetTotal(meet);
    if (kg === null) continue;
    if (!best || kg > best.kg || (kg === best.kg && meet.date < best.date)) {
      best = { kg, date: meet.date, meet_id: meet.id, meet: meet.name };
    }
  }
  return best;
}

/**
 * The theoretical total: the sum of the lifter's all-time meet bests of squat,
 * bench and deadlift, each from whichever meet it came at. Null unless all
 * three lifts have a good attempt somewhere.
 */
export function theoreticalTotal(meets: readonly Meet[]): number | null {
  let total = 0;
  for (const lift of LIFTS) {
    const best = bestOfLift(meets, lift);
    if (!best) return null;
    total += best.kg;
  }
  return round(total);
}

/** The days an exercise was made good at a meet, for Labours' "last day with data". */
export function meetDays(meets: readonly Meet[]): Map<string, IsoDate> {
  const last = new Map<string, IsoDate>();
  for (const lift of LIFTS) {
    for (const r of goodAttempts(meets, lift)) {
      const held = last.get(r.exercise_id);
      if (!held || r.date > held) last.set(r.exercise_id, r.date);
    }
  }
  return last;
}

/** The lift's row of the summary above the list. */
export interface LiftSummary {
  lift: CompetitionLift;
  /** The all-time meet best, with the stance named once the lifter has taken more than one. */
  best: (MeetLift & { exercise: string | null }) | null;
  /** The best at the latest meet, likewise. */
  latest: (MeetLift & { exercise: string | null }) | null;
}

export interface MeetsSummary {
  lifts: LiftSummary[];
  total: ReturnType<typeof bestTotal>;
  /** The sum of the all-time bests of the three lifts; null while one has none. */
  theoretical: number | null;
  /** The newest meet lifted, to hold against the bests; null until a second one gives it something to say. */
  latest: { meet: Meet; total: number | null } | null;
}

/** Per lift, the all-time meet best and the latest meet's; and the totals. */
export function meetsSummary(meets: readonly Meet[], library: readonly Exercise[]): MeetsSummary {
  const names = new Map(library.map((e) => [e.id, e.name]));
  const name = (lift: CompetitionLift, id: string) =>
    stancesTaken(meets, lift).size > 1 ? (names.get(id) ?? id) : null;
  const lifted = meetsNewestFirst(meets).filter(hasBeenLifted);
  const latest = lifted.length > 1 ? lifted[0] : null;
  return {
    lifts: LIFTS.map((lift): LiftSummary => {
      const best = bestOfLift(meets, lift);
      const last = latest && bestOfLift([latest], lift);
      return {
        lift,
        best: best && { ...best, exercise: name(lift, best.exercise_id) },
        latest: last && { ...last, exercise: name(lift, last.exercise_id) },
      };
    }),
    total: bestTotal(meets),
    theoretical: theoreticalTotal(meets),
    latest: latest && { meet: latest, total: meetTotal(latest) },
  };
}

// --- the lists -------------------------------------------------------------------------

/** What a meet is called: its name, else the day it was. */
export function meetTitle(meet: Meet): string {
  return meet.name ?? `Meet of ${dayAndMonth(meet.date)} ${meet.date.slice(0, 4)}`;
}

/** "16 May, Lisbon": when, and where if known. */
export function meetWhen(meet: Meet, today: IsoDate): string {
  return [whenText(meet.date, today), meet.location].filter(Boolean).join(', ');
}

/** "600 kg", or in words that a lift has no good attempt: an empty space would say nothing. */
export function totalText(total: number | null): string {
  return total === null ? 'No total' : `${kgText(total)} kg`;
}

/** "Today", "Tomorrow", "In 42 days": how far off a meet to come is. */
export function untilText(date: IsoDate, today: IsoDate): string {
  const days = daysBetween(today, date);
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

/**
 * Agora's row: how far off the next meet is at its right, and under it what the
 * ones behind came to, which a meet ahead does not make less worth knowing.
 */
export function meetsLine(
  meets: readonly Meet[],
  today: IsoDate,
): { value: string; detail: string } {
  if (meets.length === 0) return { value: 'None yet', detail: '' };
  const [next] = meetsAhead(meets, today);
  const count = meetsBehind(meets, today).length;
  const total = bestTotal(meets);
  return {
    value: next ? untilText(next.date, today) : '',
    detail:
      count === 0
        ? ''
        : `${count} past ${count === 1 ? 'meet' : 'meets'}${total ? `, best total ${kgText(total.kg)} kg` : ''}`,
  };
}

/** "Squat 200 good, 210 missed": a lift's attempts read out; null when none was taken. */
export function attemptsSpoken(meet: Meet, lift: CompetitionLift): string | null {
  const said = meet.lifts[lift].flatMap((slot) =>
    slot ? [`${kgText(slot.weight_kg)} ${slot.good ? 'good' : 'missed'}`] : [],
  );
  return said.length === 0 ? null : `${LIFT_NAMES[lift]} ${said.join(', ')}`;
}

// --- the exercises a meet's attempts can be of ---------------------------------------------

/** A lift's competition-tier exercises: each stance of the squat and the deadlift is its own. */
export function meetExercises(library: readonly Exercise[], lift: CompetitionLift): Exercise[] {
  return library.filter((e) => e.tier === 'comp' && e.base_lift === lift);
}

/**
 * The exercise a lift's row starts on: the one the most recent meet used, else
 * the one most trained, else the first lift of that name that keeps a record
 * book (`records` in `definitions.json`), else the first there is. Empty only
 * when the library has no competition exercise for the lift.
 */
export function usualExercises(
  meets: readonly Meet[],
  sessions: readonly Session[],
  library: readonly Exercise[],
): Record<CompetitionLift, string> {
  const trained = new Map<string, number>();
  for (const session of sessions) {
    for (const instance of session.exercises) {
      const sets = instance.performed.filter((p) => p.state === 'done' && !p.is_warmup).length;
      trained.set(instance.exercise_id, (trained.get(instance.exercise_id) ?? 0) + sets);
    }
  }
  const ordered = meetsNewestFirst(meets);
  const usual = (lift: CompetitionLift): string => {
    const options = meetExercises(library, lift);
    const ids = new Set(options.map((e) => e.id));
    for (const meet of ordered) {
      const used = meet.lifts[lift].find((slot) => slot && ids.has(slot.exercise_id));
      if (used) return used.exercise_id;
    }
    const most = options.reduce<Exercise | null>(
      (best, e) => ((trained.get(e.id) ?? 0) > (trained.get(best?.id ?? '') ?? 0) ? e : best),
      null,
    );
    if (most && (trained.get(most.id) ?? 0) > 0) return most.id;
    const kept = options.find((e) => CONFIG.recordExercises.includes(e.id));
    return (kept ?? options[0])?.id ?? '';
  };
  return { squat: usual('squat'), bench: usual('bench'), deadlift: usual('deadlift') };
}

// --- the editor -------------------------------------------------------------------------

/** One attempt as the editor holds it: text for the weight, an empty one meaning not taken. */
export interface AttemptForm {
  exerciseId: string;
  kg: string;
  good: boolean;
}

export interface MeetForm {
  date: string;
  name: string;
  location: string;
  federation: string;
  weightClass: string;
  equipment: string;
  bodyweight: string;
  placing: string;
  notes: string;
  lifts: Record<CompetitionLift, [AttemptForm, AttemptForm, AttemptForm]>;
}

type Usual = Record<CompetitionLift, string>;

function slotsOf(lift: CompetitionLift, usual: Usual, meet: Meet | null) {
  const slots = (meet?.lifts[lift] ?? [null, null, null]) as MeetAttempts;
  // A row's exercise is its first attempt's; one with none starts on the usual.
  const first = slots.find((s) => s !== null)?.exercise_id ?? usual[lift];
  return slots.map((slot): AttemptForm =>
    slot
      ? { exerciseId: slot.exercise_id, kg: kgText(slot.weight_kg), good: slot.good }
      : { exerciseId: first, kg: '', good: true },
  ) as [AttemptForm, AttemptForm, AttemptForm];
}

/** A new meet: today, nothing taken, each row on the lifter's usual exercise. */
export function blankForm(today: IsoDate, usual: Usual): MeetForm {
  return {
    date: today,
    name: '',
    location: '',
    federation: '',
    weightClass: '',
    equipment: '',
    bodyweight: '',
    placing: '',
    notes: '',
    lifts: {
      squat: slotsOf('squat', usual, null),
      bench: slotsOf('bench', usual, null),
      deadlift: slotsOf('deadlift', usual, null),
    },
  };
}

/** A saved meet as the editor shows it. */
export function formFrom(meet: Meet, usual: Usual): MeetForm {
  return {
    date: meet.date,
    name: meet.name ?? '',
    location: meet.location ?? '',
    federation: meet.federation ?? '',
    weightClass: meet.weight_class ?? '',
    equipment: meet.equipment ?? '',
    bodyweight: meet.bodyweight_kg === null ? '' : kgText(meet.bodyweight_kg),
    placing: meet.placing === null ? '' : String(meet.placing),
    notes: meet.notes ?? '',
    lifts: {
      squat: slotsOf('squat', usual, meet),
      bench: slotsOf('bench', usual, meet),
      deadlift: slotsOf('deadlift', usual, meet),
    },
  };
}

/** The exercise a lift's row shows: that of its first attempt (they move together). */
export function rowExercise(form: MeetForm, lift: CompetitionLift): string {
  return form.lifts[lift][0].exerciseId;
}

/** Sets the exercise of all of a lift's attempts: one choice per row. */
export function withRowExercise(form: MeetForm, lift: CompetitionLift, id: string): MeetForm {
  return {
    ...form,
    lifts: {
      ...form.lifts,
      [lift]: form.lifts[lift].map((a) => ({ ...a, exerciseId: id })),
    },
  };
}

const taken = (a: AttemptForm) => a.kg.trim() !== '';

const PLACING = /^\d+$/;

/** Whether the form's day has come: until then it holds the entry, not the lifting. */
export function isLiftable(form: MeetForm, today: IsoDate): boolean {
  return validDate(form.date, today) !== null;
}

/** Any attempt filled in. */
export function hasAttempts(form: MeetForm): boolean {
  return LIFTS.some((lift) => form.lifts[lift].some(taken));
}

/** The furthest a meet's date may be: only a slip of a finger is years away. */
const LATEST = '9999-12-31';

/**
 * Why a meet cannot be saved, or null. A meet may be ahead, entered for its
 * date; its attempts wait until it has been lifted. An attempt's field is its
 * lift and number: "squat-2".
 */
export function meetProblem(
  form: MeetForm,
  library: readonly Exercise[],
  today: IsoDate,
): Problem | null {
  if (!validDate(form.date, LATEST)) return { field: 'date', text: 'Pick the day of the meet.' };
  if (!isLiftable(form, today) && hasAttempts(form)) {
    return { field: 'date', text: 'It has attempts, so its date cannot be in the future.' };
  }
  for (const lift of LIFTS) {
    const allowed = new Set(meetExercises(library, lift).map((e) => e.id));
    for (const [i, attempt] of form.lifts[lift].entries()) {
      if (!taken(attempt)) continue;
      const where = `${LIFT_NAMES[lift]} ${i + 1}`;
      const field = `${lift}-${i + 1}`;
      if (parseKg(attempt.kg, MAX_RANGE) === null) {
        return {
          field,
          text: `${where}: enter the weight in kilograms, between ${MAX_RANGE.min} and ${MAX_RANGE.max}, or leave it empty.`,
        };
      }
      if (!allowed.has(attempt.exerciseId)) {
        return { field, text: `${where}: pick the ${lift} that was lifted.` };
      }
    }
  }
  if (form.bodyweight.trim() !== '' && parseKg(form.bodyweight, BODYWEIGHT_RANGE) === null) {
    return {
      field: 'bodyweight',
      text: `Bodyweight is in kilograms, between ${BODYWEIGHT_RANGE.min} and ${BODYWEIGHT_RANGE.max}.`,
    };
  }
  if (form.placing.trim() !== '') {
    if (!PLACING.test(form.placing.trim()) || Number(form.placing) < 1) {
      return { field: 'placing', text: 'Placing is a whole number from 1.' };
    }
  }
  if (form.name.trim() !== '' || hasAttempts(form)) return null;
  return {
    field: 'name',
    text: isLiftable(form, today)
      ? 'Give the meet a name or at least one attempt.'
      : 'Give the meet a name.',
  };
}

const text = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** The meet the form describes, under `from`'s identity. Call only once `meetProblem` is null. */
export function meetFrom(
  form: MeetForm,
  from: Pick<Meet, 'id' | 'created_at' | 'updated_at' | 'device_id'>,
): Meet {
  const slots = (lift: CompetitionLift): MeetAttempts =>
    form.lifts[lift].map((a) => {
      const kg = parseKg(a.kg, MAX_RANGE);
      return taken(a) && kg !== null
        ? { exercise_id: a.exerciseId, weight_kg: kg, good: a.good }
        : null;
    }) as MeetAttempts;
  return {
    id: from.id,
    date: form.date,
    name: text(form.name),
    location: text(form.location),
    federation: text(form.federation),
    weight_class: text(form.weightClass),
    equipment: text(form.equipment),
    bodyweight_kg:
      text(form.bodyweight) === null ? null : parseKg(form.bodyweight, BODYWEIGHT_RANGE),
    placing: text(form.placing) === null ? null : Number(form.placing.trim()),
    notes: text(form.notes),
    lifts: { squat: slots('squat'), bench: slots('bench'), deadlift: slots('deadlift') },
    created_at: from.created_at as Instant,
    updated_at: from.updated_at as Instant,
    device_id: from.device_id,
  };
}

/** What a toast calls the meet: its name and total. */
export function meetSaid(meet: Meet): string {
  const total = meetTotal(meet);
  return total === null ? meetTitle(meet) : `${meetTitle(meet)}, ${kgText(total)} kg`;
}

// --- a form not yet saved ------------------------------------------------------------------

/** Where the editor's unsaved form is kept: iOS can end the app halfway through nine attempts. */
export const DRAFT_KEY = 'sisyphos.meet-draft';

export interface MeetDraft {
  /** The meet being changed; null for a new one. */
  id: Id | null;
  form: MeetForm;
}

/** The draft kept, or null for none and for anything that is not one. */
export function parseDraft(json: string | null): MeetDraft | null {
  if (!json) return null;
  try {
    const { id, form } = JSON.parse(json) as MeetDraft;
    if (id !== null && typeof id !== 'string') return null;
    const texts = [
      form.date,
      form.name,
      form.location,
      form.federation,
      form.weightClass,
      form.equipment,
      form.bodyweight,
      form.placing,
      form.notes,
    ];
    const whole =
      texts.every((t) => typeof t === 'string') &&
      LIFTS.every(
        (lift) =>
          form.lifts[lift].length === ATTEMPTS &&
          form.lifts[lift].every(
            (a) =>
              typeof a.exerciseId === 'string' &&
              typeof a.kg === 'string' &&
              typeof a.good === 'boolean',
          ),
      );
    return whole ? { id, form } : null;
  } catch {
    return null;
  }
}
