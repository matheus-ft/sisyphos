/* eslint-disable svelte/prefer-svelte-reactivity -- only `count` and `detail` are for a screen to watch */
import type { Id } from '../model';

/**
 * Records on their way to storage. The screen shows a change before its write
 * resolves, so this holds what is shown until it is on disk: a failed write is
 * kept and tried again, never dropped, and a read that comes back older than
 * the screen does not replace it.
 */
interface Entry<T> {
  record: T;
  /** `late` has not resolved in the time a write takes; `failed` was refused. */
  state: 'writing' | 'late' | 'failed';
}

/** A write takes milliseconds; one this long stuck (another tab holds the lock) is worth saying. */
const LATE_MS = 3_000;
/** The waits between tries of a failed write; the last repeats. */
const RETRY_MS = [1_000, 3_000, 10_000, 30_000];

/** A moment, to ask later which records changed since. */
export type Mark = ReadonlyMap<Id, number>;

export class Unsaved<T extends { id: Id }> {
  /** How many records should be on disk by now and are not. */
  count = $state(0);
  /** The browser's own words for the last failure. */
  detail = $state<string | null>(null);

  #write: (record: T) => Promise<void>;
  #entries = new Map<Id, Entry<T>>();
  /** Moves whenever a record's write starts or lands, or the record is removed. */
  #revisions = new Map<Id, number>();
  #tries = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(write: (record: T) => Promise<void>) {
    this.#write = write;
  }

  /** Writes the record; resolves whether it landed. A failed one is tried again until it does. */
  async save(record: T): Promise<boolean> {
    const entry: Entry<T> = { record, state: 'writing' };
    this.touch(record.id);
    this.#entries.set(record.id, entry);
    const late = setTimeout(() => {
      entry.state = 'late';
      this.#tally();
    }, LATE_MS);
    try {
      await this.#write(record);
      // A later edit may be on its way; only this one has landed.
      if (this.#entries.get(record.id) === entry) this.#entries.delete(record.id);
      this.#tries = 0;
      return true;
    } catch (error) {
      entry.state = 'failed';
      // Replaced by a later edit, or the record is deleted: this one is nobody's to retry.
      if (this.#entries.get(record.id) === entry) {
        this.detail = error instanceof Error ? error.message : String(error);
        this.#again();
      }
      return false;
    } finally {
      clearTimeout(late);
      this.touch(record.id);
      this.#tally();
    }
  }

  /** Tries every failed write again now: the lifter asked, or the app is back on screen. */
  retry = async (): Promise<void> => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const failed = [...this.#entries.values()].filter((e) => e.state === 'failed');
    await Promise.all(failed.map((e) => this.save(e.record)));
  };

  /**
   * Forgets a record about to be deleted, so no retry brings it back. Returns it
   * if it was still to be written, to save again should the deletion fail.
   */
  forget(id: Id): T | null {
    const held = this.#entries.get(id)?.record ?? null;
    this.#entries.delete(id);
    this.touch(id);
    this.#tally();
    return held;
  }

  /** Notes that this record changed here. */
  touch(id: Id): void {
    this.#revisions.set(id, (this.#revisions.get(id) ?? 0) + 1);
  }

  mark(): Mark {
    return new Map(this.#revisions);
  }

  /**
   * What a read begun at `mark` returned, except that a record changed here
   * since then, or still to be written, stays as `held` has it: including gone,
   * for one deleted meanwhile.
   */
  merge(stored: T[], held: readonly T[], mark: Mark): T[] {
    const ours = (id: Id) =>
      this.#entries.has(id) || (this.#revisions.get(id) ?? 0) !== (mark.get(id) ?? 0);
    const mine = new Map(held.filter((r) => ours(r.id)).map((r) => [r.id, r]));
    const out = stored.flatMap((r) => {
      if (!ours(r.id)) return [r];
      const kept = mine.get(r.id);
      mine.delete(r.id);
      return kept ? [kept] : [];
    });
    return [...out, ...mine.values()];
  }

  #again(): void {
    if (this.#timer !== undefined) return;
    const wait = RETRY_MS[Math.min(this.#tries, RETRY_MS.length - 1)];
    this.#tries += 1;
    this.#timer = setTimeout(() => void this.retry(), wait);
  }

  #tally(): void {
    this.count = [...this.#entries.values()].filter((e) => e.state !== 'writing').length;
    if (this.count === 0) this.detail = null;
  }
}
