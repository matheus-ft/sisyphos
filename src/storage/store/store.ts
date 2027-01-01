import type { Instant } from '../../model';

/**
 * The device's side of the log repo.
 *
 * The store keeps, for every log-repo path, the device's current content as
 * text, plus the sync bookkeeping for that path. It knows nothing about what the
 * files mean: parsing them into sessions, rows and the rest is `log.ts`, on top.
 * That is what lets the sync treat every file the same way, and lets the
 * in-memory and IndexedDB stores share one contract and one test suite. The one
 * exception is opening what an older build left in an older log format, which
 * `upgrade.ts` brings to this one before anything reads it.
 *
 * Two implementations: `MemoryStore` (tests, the simulation) and `IndexedDbStore`
 * (the app). Both must behave identically.
 */

/** Sync bookkeeping for one log-repo path. */
export interface SyncEntry {
  path: string;
  /** Blob sha of the remote content at the last point this device agreed with it. Null: never agreed. */
  base_sha: string | null;
  /** Blob sha of the device's current content. Null: no local content. Kept in step by `apply`. */
  local_sha: string | null;
  /** Set when local first diverged from base; kept while it stays diverged; null when they agree. */
  unsynced_since: Instant | null;
  /** Tables only: the base content itself, which the per-key decision needs. */
  base_body: string | null;
  /**
   * The older log format `base_sha` is in, when the store's upgrade could not
   * bring it to the content's (`upgrade.ts`): the device had changed the file
   * since, so the base's own text was not on it. The sync reads that version
   * from the remote by its sha and migrates it before comparing. Null: the
   * base is in the content's format.
   */
  base_format: number | null;
}

/** A file the device holds, with the blob sha its sync entry gives it. */
export interface StoredFile {
  path: string;
  /** The entry's `local_sha`, which `apply` writes together with the content it is the sha of. */
  sha: string;
  text: string;
}

export interface SyncMeta {
  /**
   * The newest commit the bases were moved against: every base describes that
   * commit or its history. The history check asks whether the head
   * still holds it.
   */
  last_synced_head: string | null;
  /**
   * That commit's tree, recorded only when every base agrees with it; null
   * otherwise. The step-3 shortcut takes the bases as the remote's files only
   * when this is set.
   */
  last_synced_tree: string | null;
}

/** A commit this device is trying to land, recorded before moving the branch. */
export interface Inflight {
  commit: string;
  tree: string;
  parent: string;
  /** What each pushed path will hold once the commit lands. `sha` null: deleted. `body`: tables only. */
  pushed: Array<{ path: string; sha: string | null; body: string | null }>;
  /**
   * The older log format the pushed files are in, when an older build recorded
   * the commit: once it is found to have landed, their bases take this as their
   * `base_format`. Null: the content's format.
   */
  format: number | null;
}

export interface Settings {
  owner: string | null;
  repo: string | null;
  branch: string | null;
  /**
   * GitHub's id for the repo (`RepoInfo.id`), saved by setup; null or absent
   * until then. The name alone cannot say whether a repo is the one the bases
   * describe: one deleted and created again under the same name holds another
   * history, and gets a new id. Optional, so a settings record
   * saved without it still reads as settings; setup treats absent as unknown.
   */
  repo_id?: number | null;
  token: string | null;
  /** Random, generated once per install, never copied between devices. */
  device_id: string;
  /**
   * Device preferences, all optional: `saveSettings` merges whole objects, so a
   * record saved before they existed still reads as settings, and `readPrefs`
   * (src/ui/prefs.ts) fills what is absent. They stay on the device and never
   * enter the log repo.
   */
  /** How this device names itself where a conflict puts two versions side by side. */
  deviceName?: string;
  /** Plate increment in kilograms and in pounds, the step of the entry panel's - and +. */
  plateKg?: number;
  plateLb?: number;
  /** Hold a Wake Lock while a session is open. */
  keepAwake?: boolean;
  /** Chime when a rest reaches zero. */
  chime?: boolean;
  /** How the Body view counts muscles: a preset of `muscle_roles` in `definitions.json`. */
  muscleCounting?: string;
  /** The appearance: 'system', 'light' or 'dark'; `readPrefs` treats anything else as 'system'. */
  theme?: string;
  /** What the app is painted as: 'vase' or 'fresco'; `readPrefs` treats anything else as 'vase'. */
  look?: string;
  /** The template folder (a program's name) pinned open at the top of Train; null for none. */
  pinnedFolder?: string | null;
}

/**
 * One change, applied by `Exclusive.apply` together with the others in its call
 * as a single all-or-nothing transaction.
 */
export type StoreOp =
  /**
   * Replace the device's content for a path (null deletes it). The store sets
   * `local_sha` to the new content's blob sha and updates `unsynced_since`.
   */
  | { op: 'content'; path: string; text: string | null }
  /**
   * Move a path's base. `body` is for tables and is ignored otherwise; `format`
   * is the new base's `base_format`, null when omitted. The store updates
   * `unsynced_since` against the new base.
   */
  | { op: 'base'; path: string; sha: string | null; body?: string | null; format?: number | null }
  | { op: 'meta'; meta: SyncMeta }
  | { op: 'inflight'; inflight: Inflight | null };

export interface StoreReader {
  /** The device's current content for a path, or null. */
  content(path: string): Promise<string | null>;
  /** Every path with local content or a sync entry, sorted. */
  paths(): Promise<string[]>;
  entry(path: string): Promise<SyncEntry | null>;
  entries(): Promise<SyncEntry[]>;
  meta(): Promise<SyncMeta>;
  inflight(): Promise<Inflight | null>;
}

/** The store, inside the write queue: reads cannot go stale before `apply`. */
export interface Exclusive extends StoreReader {
  /** Applies every op in one transaction: all of them, or none. */
  apply(ops: StoreOp[]): Promise<void>;
}

export interface LocalStore extends StoreReader {
  /**
   * The files at these paths, sorted by path, all as of one moment; a path with
   * no content is left out. For reading many at once: a read for each path
   * costs a transaction for each. Each sha is read in the same transaction as
   * its text, so it is that text's sha even while another tab writes, and need
   * not be computed again.
   */
  files(paths: readonly string[]): Promise<StoredFile[]>;

  /**
   * Runs `fn` in the write queue: first in, first out, with no other write
   * interleaving. Resolves once `fn` has finished and everything it applied has
   * committed. `fn` must not call `exclusive` itself, which would deadlock.
   */
  exclusive<T>(fn: (store: Exclusive) => Promise<T>): Promise<T>;

  settings(): Promise<Settings>;
  saveSettings(patch: Partial<Omit<Settings, 'device_id'>>): Promise<void>;

  /**
   * Forgets every base, `sync_meta` and `inflight`, keeping all content: the
   * device now shares nothing with any remote (pointing at a different repo). Every path with content then needs syncing.
   */
  resetSync(): Promise<void>;
}

/**
 * How `apply` keeps `unsynced_since`: set when a path starts to
 * differ from its base, left alone while it keeps differing, cleared when they
 * agree. Shared so both stores do exactly the same thing.
 */
export function nextUnsyncedSince(
  previous: Pick<SyncEntry, 'local_sha' | 'base_sha' | 'unsynced_since'> | null,
  next: Pick<SyncEntry, 'local_sha' | 'base_sha'>,
  now: Instant,
): Instant | null {
  if (next.local_sha === next.base_sha) return null;
  const wasDiverged = previous !== null && previous.local_sha !== previous.base_sha;
  return wasDiverged ? (previous.unsynced_since ?? now) : now;
}
