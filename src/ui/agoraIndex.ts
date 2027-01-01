import type { StatusSnapshot } from '../storage/status';
import { PLATE_CHOICES, type PlateUnit } from './prefs';

/** The words on Agora's index, and the plate steps on its Settings. */

/** "2 templates", "1 template". */
export function countOf(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
 * The state of syncing in the few words that fit beside "Sync"; the page behind
 * it says the rest. Conflicts have a row of their own.
 */
export function syncValue(snapshot: StatusSnapshot | null, inSession: boolean): string {
  if (!snapshot) return '';
  switch (snapshot.status) {
    case 'not_set_up':
      return 'Only on this phone';
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return 'Offline';
    case 'retrying':
      return 'Will try again';
    case 'needs_token':
      return 'Needs a new token';
    case 'repo_problem':
      return 'Stopped';
    case 'needs_update':
      return 'Needs an app update';
    case 'idle':
      if (snapshot.exposure.level === 'safe') return 'Synced';
      return inSession
        ? 'After this session'
        : `${countOf(snapshot.exposure.unsyncedDocuments, 'change')} to sync`;
  }
}

/** The choice that asks for a step to be typed. */
export const OTHER_PLATE = 'other';

/**
 * The plate steps as a Segmented's options, whose values are text. The last is
 * the one to type in, and reads as the typed step while that is in force.
 */
export function plateOptions(unit: PlateUnit, now: number): { value: string; label: string }[] {
  const offered: readonly number[] = PLATE_CHOICES[unit];
  return [
    ...offered.map((step) => ({ value: String(step), label: String(step) })),
    { value: OTHER_PLATE, label: offered.includes(now) ? 'Other' : String(now) },
  ];
}

/** Which of them is in force. */
export function plateChoice(unit: PlateUnit, now: number): string {
  return (PLATE_CHOICES[unit] as readonly number[]).includes(now) ? String(now) : OTHER_PLATE;
}
