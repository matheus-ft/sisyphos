import type { RecordOf } from '../../storage/formats';
import { app } from '../app.svelte';

/** The lifter's tables, by the name storage knows them by. */
type Kind = 'bodyweight' | 'oneRm' | 'manualRecords';

/** What one entry writes. A row is keyed by its date, so moving a date puts one row and drops another. */
export interface RowChange<T> {
  put: T | null;
  drop: T | null;
  /** The row `put` takes the place of, for the undo to bring back. */
  replaced: T | null;
}

/**
 * Writes a change to one of the lifter's tables. Resolves to what undoes it, or
 * to null when it was not written, which the shell says. The new row goes in
 * before the old one goes, so a failure between the two loses nothing.
 */
export async function changeRow<K extends Kind>(
  kind: K,
  { put, drop, replaced }: RowChange<RecordOf<K>>,
): Promise<(() => void) | null> {
  if (put && !(await app.saveRow(kind, put))) return null;
  if (drop && !(await app.removeRow(kind, drop))) return null;
  return () => {
    void (async () => {
      if (drop && !(await app.saveRow(kind, drop))) return;
      if (replaced) await app.saveRow(kind, replaced);
      else if (put) await app.removeRow(kind, put);
    })();
  };
}
