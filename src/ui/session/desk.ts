import type { Id, LoadUnit } from '../../model';

/**
 * What the lifter has begun on a session and not logged: numbers entered for a
 * set not saved yet, the unit picked for an exercise, warm-up suggestions put
 * away. Kept on the phone, by session, so an app that iOS ended comes back with
 * the numbers still there; never written to the log. Pure: Desk
 * (desk.svelte.ts) keeps it.
 */

/** A set being entered, as typed: text, so "102." is not lost on the way to 102.5. */
export interface Draft {
  amount: string;
  reps: string;
  /** Only for a set already done, whose RPE is being changed. */
  rpe: number | null;
  unit: LoadUnit;
}

export interface DeskState {
  drafts: ReadonlyMap<Id, Draft>;
  /** By exercise id: an empty set holds no load to carry a unit. */
  units: ReadonlyMap<Id, LoadUnit>;
  /** Exercises (instances) whose suggested warm-ups the lifter put away. */
  noWarmups: ReadonlySet<Id>;
}

export const EMPTY_DESK: DeskState = {
  drafts: new Map(),
  units: new Map(),
  noWarmups: new Set(),
};

export const DESK_KEY = 'sisyphos.desk';
export const deskKey = (sessionId: Id) => `${DESK_KEY}.${sessionId}`;

const UNITS: readonly unknown[] = ['kg', 'lb', 'pins'];
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function draftOf(raw: unknown): Draft | null {
  if (!isRecord(raw)) return null;
  const { amount, reps, rpe, unit } = raw;
  if (typeof amount !== 'string' || typeof reps !== 'string') return null;
  if (!UNITS.includes(unit)) return null;
  return {
    amount,
    reps,
    rpe: typeof rpe === 'number' && Number.isFinite(rpe) ? rpe : null,
    unit: unit as LoadUnit,
  };
}

/** What was kept for a session; junk, and any part that is not what it should be, reads as nothing. */
export function parseDesk(text: string | null | undefined): DeskState {
  if (!text) return EMPTY_DESK;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY_DESK;
  }
  if (!isRecord(raw)) return EMPTY_DESK;
  const drafts = isRecord(raw.drafts) ? Object.entries(raw.drafts) : [];
  const units = isRecord(raw.units) ? Object.entries(raw.units) : [];
  const none = Array.isArray(raw.noWarmups) ? raw.noWarmups : [];
  return {
    drafts: new Map(
      drafts.flatMap(([id, d]) => {
        const draft = draftOf(d);
        return draft ? [[id, draft] as const] : [];
      }),
    ),
    units: new Map(units.filter((e): e is [Id, LoadUnit] => UNITS.includes(e[1]))),
    noWarmups: new Set(none.filter((x): x is Id => typeof x === 'string')),
  };
}

/** The state as text, or null when there is nothing worth keeping. */
export function serializeDesk(state: DeskState): string | null {
  if (state.drafts.size === 0 && state.units.size === 0 && state.noWarmups.size === 0) return null;
  return JSON.stringify({
    drafts: Object.fromEntries(state.drafts),
    units: Object.fromEntries(state.units),
    noWarmups: [...state.noWarmups],
  });
}
