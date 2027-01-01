import type { Exercise, LoadUnit, PerformedSet } from '../../model';
import { convertLoad, type Prefill } from '../entry';
import {
  amountOf,
  formatSeconds,
  formatSet,
  parseNumber,
  parseSeconds,
  type SetEdit,
} from '../session';
import type { Draft } from './desk';
import { panelFigure } from './panel';

/**
 * The composer's arithmetic: what it shows for a set, what a key does to a
 * figure, and the edit that saves it. Pure; Composer.svelte draws it.
 */

export type Measure = 'weight' | 'time';

/**
 * What finishes a set. One being lifted is saved by the RPE it felt like, a
 * warm-up by Done; a set of a session not started yet is only planned; and one
 * already done is being corrected, which takes a Save of its own so that no tap
 * on the way changes the log.
 */
export type ComposerMode = 'lift' | 'warmup' | 'plan' | 'correct';

export function composerMode(set: PerformedSet, planning: boolean): ComposerMode {
  if (planning) return 'plan';
  if (set.state === 'done') return 'correct';
  return set.is_warmup ? 'warmup' : 'lift';
}

/** The figures a set starts from, before the lifter touches them. */
export function figuresFrom(
  prefill: Prefill,
  set: PerformedSet,
  measure: Measure,
  unit: LoadUnit,
): Draft {
  return {
    amount: prefill.amount === null ? '' : panelFigure(measure, prefill.amount, unit).text,
    reps: prefill.reps === null ? '' : String(prefill.reps),
    rpe: set.rpe,
    unit,
  };
}

const parseAmount = (text: string, measure: Measure) =>
  measure === 'time' ? parseSeconds(text) : parseNumber(text);

/** The load or the seconds as a number, or null while there is none. */
export function amountIn(draft: Draft, measure: Measure): number | null {
  return parseAmount(draft.amount, measure) ?? null;
}

/** The reps as a number, or null while there is none; a set of no reps is not one. */
export function repsIn(draft: Draft): number | null {
  const n = parseNumber(draft.reps);
  return n !== undefined && n !== null && n > 0 && Number.isInteger(n) ? n : null;
}

/** The edit that saves the figures, or null while the set lacks its load or its reps. */
export function editOf(draft: Draft, measure: Measure, rpe: number | null): SetEdit | null {
  const amount = amountIn(draft, measure);
  if (amount === null) return null;
  if (measure === 'time') return amount > 0 ? { amount, rpe } : null;
  const reps = repsIn(draft);
  // The unit goes with the number: the set may hold a load in the unit just switched from.
  return reps === null ? null : { amount, reps, unit: draft.unit, rpe };
}

/**
 * The edit that keeps the figures on a set still to do, where a missing one is
 * none rather than in the way: tonight's weight without its reps, or a figure
 * emptied. Null while one of them is not a number. It never holds an RPE.
 */
export function partialOf(draft: Draft, measure: Measure): SetEdit | null {
  const amount = amountIn(draft, measure);
  const reps = repsIn(draft);
  if (amount === null && draft.amount.trim() !== '') return null;
  // No hold lasts no time at all.
  if (measure === 'time') return { amount: amount || null, rpe: null };
  if (reps === null && draft.reps.trim() !== '') return null;
  return { amount, reps, unit: draft.unit, rpe: null };
}

/** What a set still to do holds: "100 × 5", "100 kg, reps open"; null for nothing. */
export function heldText(set: PerformedSet, exercise?: Exercise): string | null {
  const figures = formatSet({ ...set, rpe: null }, exercise);
  if (amountOf(set) === null) {
    return set.reps === null ? null : `${set.reps} ${set.reps === 1 ? 'rep' : 'reps'}, load open`;
  }
  if (set.load?.kind !== 'weight' || set.reps !== null) return figures;
  return `${figures}${set.load.unit === 'kg' ? ' kg' : ''}, reps open`;
}

/** Whether the figures differ from what the set holds: whether there is anything to save. */
export function differs(draft: Draft, set: PerformedSet, measure: Measure): boolean {
  if (draft.rpe !== set.rpe) return true;
  const amount = amountIn(draft, measure);
  if (set.load?.kind === 'time') return amount !== set.load.seconds;
  if (measure === 'weight' && repsIn(draft) !== set.reps) return true;
  if (set.load?.kind !== 'weight') return amount !== null;
  return amount !== set.load.value || draft.unit !== set.load.unit;
}

/**
 * The load in another unit: kilograms and pounds convert, onto the plates of
 * the new unit; a pin setting is no weight, so to or from one the number stays
 * and only its unit changes.
 */
export function inUnit(draft: Draft, unit: LoadUnit, step: number): Draft {
  const amount = amountIn(draft, 'weight');
  if (amount === null || draft.unit === unit) return { ...draft, unit };
  const converted = convertLoad(amount, draft.unit, unit, step);
  return { ...draft, unit, amount: converted === null ? draft.amount : String(converted) };
}

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | ':' | 'delete';

/** More digits than any load, rep count or hold has. */
const MAX_LENGTH = 6;

/**
 * A figure after one key. The first key replaces what was there (`fresh`), as
 * typing over a selection does; a second separator does nothing.
 */
export function press(text: string, key: Key, fresh: boolean): string {
  if (key === 'delete') return fresh ? '' : text.slice(0, -1);
  const now = fresh ? '' : text;
  if (key === '.' || key === ':') {
    if (/[.:]/.test(now)) return now;
    return `${now === '' ? '0' : now}${key}`;
  }
  if (now === '0') return key;
  return now.length >= MAX_LENGTH ? now : now + key;
}

/** "127.5 kg", "1:30": a figure and its unit as the rows write them. */
export function amountText(amount: number, measure: Measure): string {
  return measure === 'time' ? formatSeconds(amount).replace(' s', '') : String(amount);
}
