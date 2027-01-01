import { openDB, unwrap, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { blobSha } from '../hash';
import {
  nextUnsyncedSince,
  type Exclusive,
  type Inflight,
  type LocalStore,
  type Settings,
  type StoredFile,
  type StoreOp,
  type SyncEntry,
  type SyncMeta,
} from './store';
import { upgradeToFormat2, type Format1Records } from './upgrade';

/**
 * The store on the device, in IndexedDB. Must
 * behave exactly like `MemoryStore`; both run the same contract test suite.
 *
 * - One write queue: `exclusive` runs callbacks first in, first out, and holds
 *   a Web Lock while each runs, so a second tab's writes cannot land between
 *   another tab's read and its write either.
 * - `apply` is one IndexedDB transaction with no `await` between its requests.
 *   IndexedDB commits a transaction as soon as the microtask queue drains with
 *   nothing pending, so an `await` between two requests can split one write in
 *   two. Everything, hashes included, is computed before the transaction opens,
 *   and the only thing awaited is its completion.
 * - The schema is versioned, and upgrading never drops data.
 * - The device id is generated once, when the database is created, and kept.
 */

/** The database of a real log. */
export const LOG_DB = 'sisyphos';
/** The one this build opens: `npm run demo` keeps its made-up log apart. */
export const DB_NAME = import.meta.env.MODE === 'demo' ? 'sisyphos-demo' : LOG_DB;

/** Singleton stores hold their one record under this key. */
const ONLY = 'current';

interface Schema extends DBSchema {
  /** The device's content for each log-repo path. */
  content: { key: string; value: { path: string; text: string } };
  sync: { key: string; value: SyncEntry };
  sync_meta: { key: string; value: SyncMeta };
  inflight: { key: string; value: Inflight };
  settings: { key: string; value: Settings };
}

type StoreName = 'content' | 'sync' | 'sync_meta' | 'inflight' | 'settings';
const STORES: StoreName[] = ['content', 'sync', 'sync_meta', 'inflight', 'settings'];

type Upgrade = (
  db: IDBPDatabase<Schema>,
  tx: IDBPTransaction<Schema, StoreName[], 'versionchange'>,
  now: () => Date,
) => void;

/**
 * `MIGRATIONS[n]` takes the database from version n to n + 1, inside the
 * upgrade transaction. A later version appends a step: it may add stores and
 * rewrite records, and must carry every record forward.
 *
 * Bumping the version also stops an older build still open in another tab
 * (`blocking`), which would otherwise go on writing files this build cannot
 * read.
 */
const MIGRATIONS: Upgrade[] = [
  (db, tx) => {
    db.createObjectStore('content', { keyPath: 'path' });
    db.createObjectStore('sync', { keyPath: 'path' });
    db.createObjectStore('sync_meta');
    db.createObjectStore('inflight');
    db.createObjectStore('settings');
    // Here, and only here: the upgrade to version 1 runs once per install, and
    // two tabs opening a fresh install cannot both run it.
    const settings: Settings = {
      owner: null,
      repo: null,
      branch: null,
      repo_id: null,
      token: null,
      device_id: crypto.randomUUID(),
    };
    unwrap(tx).objectStore('settings').put(settings, ONLY);
  },
  // Log format 2: what format 1 left, read and written back in one go
  // (`upgrade.ts`). The requests run in the order they are made, so once the
  // last has its result, so has every one; and nothing is awaited, so the
  // transaction cannot commit between the reads and the writes. It commits
  // whole or not at all: an app killed during it finds version 1 at the next
  // launch, and upgrades then.
  (_db, tx, now) => {
    const raw = unwrap(tx);
    const content = raw.objectStore('content').getAll();
    const entries = raw.objectStore('sync').getAll();
    const meta = raw.objectStore('sync_meta').get(ONLY);
    const inflight = raw.objectStore('inflight').get(ONLY);
    inflight.onsuccess = () => {
      const old: Format1Records = {
        content: content.result,
        entries: entries.result,
        meta: meta.result ?? null,
        inflight: inflight.result ?? null,
      };
      const next = upgradeToFormat2(old, now().toISOString());
      for (const record of next.content) raw.objectStore('content').put(record);
      for (const entry of next.entries) raw.objectStore('sync').put(entry);
      if (next.meta) raw.objectStore('sync_meta').put(next.meta, ONLY);
      if (next.inflight) raw.objectStore('inflight').put(next.inflight, ONLY);
    };
  },
];

const VERSION = MIGRATIONS.length;

const NO_META: SyncMeta = { last_synced_head: null, last_synced_tree: null };

export interface IndexedDbStoreOptions {
  now?: () => Date;
}

/**
 * The connection is gone for good: a newer build in another tab upgraded the
 * database, and this build cannot open the new version. Reloading runs the new
 * build.
 */
export class SupersededError extends Error {
  constructor() {
    super('Sisyphos was updated in another tab. Reload to keep going.');
    this.name = 'SupersededError';
  }
}

export class IndexedDbStore implements LocalStore {
  private queue: Promise<unknown> = Promise.resolve();
  /** Null once the connection is lost; the next use opens a new one. */
  private db: IDBPDatabase<Schema> | null = null;
  private opening: Promise<IDBPDatabase<Schema>> | null = null;
  private superseded = false;

  private constructor(
    private readonly name: string,
    private readonly now: () => Date,
  ) {}

  static async open(
    name: string = DB_NAME,
    options: IndexedDbStoreOptions = {},
  ): Promise<IndexedDbStore> {
    const store = new IndexedDbStore(name, options.now ?? (() => new Date()));
    await store.connection();
    return store;
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  /**
   * The open connection, opening one if it was lost. The browser can close a
   * connection on its own (older iOS Safari does after the app sits in the
   * background, and so does clearing site data); without this, every read and
   * write would fail until the app was reloaded.
   */
  private connection(): Promise<IDBPDatabase<Schema>> {
    if (this.superseded) return Promise.reject(new SupersededError());
    if (this.db) return Promise.resolve(this.db);
    const now = this.now;
    this.opening ??= openDB<Schema>(this.name, VERSION, {
      upgrade(database, oldVersion, _newVersion, tx) {
        for (let version = oldVersion; version < VERSION; version++) {
          MIGRATIONS[version](database, tx, now);
        }
      },
      // A newer build, opened in another tab, is waiting to upgrade. This
      // connection would block it for as long as this tab lives, so it lets go,
      // and from then on says so instead of reopening a version it cannot read.
      blocking: () => {
        this.superseded = true;
        this.close();
      },
      // The browser closed the connection abnormally: forget it, so the next
      // use opens a fresh one.
      terminated: () => {
        this.db = null;
      },
    })
      .then((db) => {
        this.db = db;
        return db;
      })
      .finally(() => {
        this.opening = null;
      });
    return this.opening;
  }

  /**
   * Runs `fn` on the connection. If the connection turns out to be closed (a
   * transaction refused with InvalidStateError, before any request was made),
   * opens a new one and runs `fn` once more. Retrying is safe because a refused
   * transaction wrote nothing.
   */
  private async withDb<T>(fn: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    const db = await this.connection();
    try {
      return await fn(db);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'InvalidStateError') || this.superseded) {
        throw e;
      }
      if (this.db === db) this.db = null;
      return fn(await this.connection());
    }
  }

  // --- reads -------------------------------------------------------------------

  async content(path: string): Promise<string | null> {
    return this.withDb(async (db) => (await db.get('content', path))?.text ?? null);
  }

  async files(paths: readonly string[]): Promise<StoredFile[]> {
    const wanted = [...new Set(paths)].sort();
    if (wanted.length === 0) return [];
    return this.withDb(async (db) => {
      // One transaction over both stores: `write` replaces a file's content and
      // its entry in one too, so this sees both before a write or both after it.
      const tx = db.transaction(['content', 'sync']);
      const content = tx.objectStore('content');
      const sync = tx.objectStore('sync');
      const range = IDBKeyRange.bound(wanted[0], wanted[wanted.length - 1]);
      // Every session at once, as at launch, is one request for the stretch of
      // keys they fill; a few files far apart are not worth reading all between.
      const [texts, entries] =
        (await content.count(range)) <= 2 * wanted.length
          ? await Promise.all([content.getAll(range), sync.getAll(range)])
          : await Promise.all([
              Promise.all(wanted.map((path) => content.get(path))),
              Promise.all(wanted.map((path) => sync.get(path))),
            ]);
      const textOf = new Map(texts.flatMap((c) => (c ? [[c.path, c.text]] : [])));
      const shaOf = new Map(entries.flatMap((e) => (e ? [[e.path, e.local_sha]] : [])));
      return wanted.flatMap((path) => {
        const text = textOf.get(path);
        const sha = shaOf.get(path) ?? null;
        return text === undefined || sha === null ? [] : [{ path, sha, text }];
      });
    });
  }

  async paths(): Promise<string[]> {
    return this.withDb(async (db) => {
      const tx = db.transaction(['content', 'sync']);
      const [content, entries] = await Promise.all([
        tx.objectStore('content').getAllKeys(),
        tx.objectStore('sync').getAllKeys(),
      ]);
      return [...new Set([...content, ...entries])].sort();
    });
  }

  async entry(path: string): Promise<SyncEntry | null> {
    return this.withDb(async (db) => (await db.get('sync', path)) ?? null);
  }

  async entries(): Promise<SyncEntry[]> {
    // IndexedDB returns string keys in code-unit order, the order `paths()` and
    // `MemoryStore` use: the same on every device, which `localeCompare` is not.
    return this.withDb((db) => db.getAll('sync'));
  }

  async meta(): Promise<SyncMeta> {
    return this.withDb(async (db) => (await db.get('sync_meta', ONLY)) ?? { ...NO_META });
  }

  async inflight(): Promise<Inflight | null> {
    return this.withDb(async (db) => (await db.get('inflight', ONLY)) ?? null);
  }

  async settings(): Promise<Settings> {
    const settings = await this.withDb((db) => db.get('settings', ONLY));
    if (!settings) throw new Error(`${this.name} has no settings record`);
    return settings;
  }

  // --- writes ------------------------------------------------------------------

  exclusive<T>(fn: (store: Exclusive) => Promise<T>): Promise<T> {
    const handle: Exclusive = {
      content: (p) => this.content(p),
      paths: () => this.paths(),
      entry: (p) => this.entry(p),
      entries: () => this.entries(),
      meta: () => this.meta(),
      inflight: () => this.inflight(),
      apply: (ops) => this.applyNow(ops),
    };
    const run = this.queue.then(() => this.acrossTabs(() => fn(handle)));
    this.queue = run.catch(() => undefined);
    return run;
  }

  async saveSettings(patch: Partial<Omit<Settings, 'device_id'>>): Promise<void> {
    await this.exclusive(async () => {
      const settings = { ...(await this.settings()), ...patch };
      await this.write((tx) => {
        tx.objectStore('settings').put(settings, ONLY);
      });
    });
  }

  async resetSync(): Promise<void> {
    await this.exclusive(async () => {
      const now = this.now().toISOString();
      const content = await this.withDb((db) => db.getAll('content'));
      const entries = content.map(({ path, text }): SyncEntry => {
        const local_sha = blobSha(text);
        return {
          path,
          base_sha: null,
          local_sha,
          unsynced_since: nextUnsyncedSince(null, { local_sha, base_sha: null }, now),
          base_body: null,
          base_format: null,
        };
      });
      await this.write((tx) => {
        const sync = tx.objectStore('sync');
        sync.clear();
        for (const entry of entries) sync.put(entry);
        tx.objectStore('sync_meta').put(NO_META, ONLY);
        tx.objectStore('inflight').delete(ONLY);
      });
    });
  }

  /**
   * Each tab has its own queue, but every tab writes to the same database, so
   * the queue alone would let another tab's write land between this tab's read
   * and its write, and be overwritten. The lock is per database, and Web Locks
   * grant it first come, first served.
   */
  private acrossTabs<T>(fn: () => Promise<T>): Promise<T> {
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(`sisyphos-store:${this.name}`, fn) : fn();
  }

  /**
   * Computes everything the ops leave behind, then writes it in one
   * transaction. The same steps as `MemoryStore.applyNow`, in the same order,
   * over just the entries the ops touch.
   */
  private async applyNow(ops: StoreOp[]): Promise<void> {
    if (ops.length === 0) return;
    const now = this.now().toISOString();

    const touched = [
      ...new Set(ops.flatMap((op) => (op.op === 'content' || op.op === 'base' ? [op.path] : []))),
    ];
    const found = await this.withDb((db) => {
      const tx = db.transaction('sync');
      return Promise.all(touched.map((path) => tx.store.get(path)));
    });
    // Null: the path has no entry, or will have none once the ops are applied.
    const entries = new Map(touched.map((path, i) => [path, found[i] ?? null]));

    const content = new Map<string, string | null>();
    let meta: SyncMeta | undefined;
    let inflight: Inflight | null | undefined;

    for (const op of ops) {
      switch (op.op) {
        case 'content': {
          content.set(op.path, op.text);
          const previous = entries.get(op.path) ?? null;
          const local_sha = op.text === null ? null : blobSha(op.text);
          const base_sha = previous?.base_sha ?? null;
          entries.set(
            op.path,
            kept({
              path: op.path,
              base_sha,
              local_sha,
              unsynced_since: nextUnsyncedSince(previous, { local_sha, base_sha }, now),
              base_body: previous?.base_body ?? null,
              base_format: previous?.base_format ?? null,
            }),
          );
          break;
        }
        case 'base': {
          const previous = entries.get(op.path) ?? null;
          const local_sha = previous?.local_sha ?? null;
          entries.set(
            op.path,
            kept({
              path: op.path,
              base_sha: op.sha,
              local_sha,
              unsynced_since: nextUnsyncedSince(previous, { local_sha, base_sha: op.sha }, now),
              base_body: op.body ?? null,
              base_format: op.format ?? null,
            }),
          );
          break;
        }
        case 'meta':
          meta = op.meta;
          break;
        case 'inflight':
          inflight = op.inflight;
          break;
        default:
          throw new Error(`Unknown store op: ${JSON.stringify(op satisfies never)}`);
      }
    }

    await this.write((tx) => {
      const contentStore = tx.objectStore('content');
      for (const [path, text] of content) {
        if (text === null) contentStore.delete(path);
        else contentStore.put({ path, text });
      }
      const syncStore = tx.objectStore('sync');
      for (const [path, entry] of entries) {
        if (entry === null) syncStore.delete(path);
        else syncStore.put(entry);
      }
      if (meta !== undefined) tx.objectStore('sync_meta').put(meta, ONLY);
      if (inflight === null) tx.objectStore('inflight').delete(ONLY);
      else if (inflight !== undefined) tx.objectStore('inflight').put(inflight, ONLY);
    });
  }

  /**
   * One readwrite transaction, all or nothing. `issue` makes every request,
   * synchronously, on the raw transaction: it cannot await, so nothing can
   * separate two requests, and a failed request aborts the transaction instead
   * of leaving a promise to reject unhandled. Resolves once it has committed.
   */
  private async write(issue: (tx: IDBTransaction) => void): Promise<void> {
    // Only opening the transaction is retried on a lost connection: once a
    // request is made, a failure is the write's own and is reported as it is.
    const tx = await this.withDb(async (db) => db.transaction(STORES, 'readwrite'));
    try {
      issue(unwrap(tx));
    } catch (e) {
      // A request that could not even be made, such as a value that cannot be
      // cloned. Those made before it are pending, and would commit on their own.
      try {
        tx.abort();
      } catch {
        // Already aborted.
      }
      await tx.done.catch(() => undefined);
      throw e;
    }
    await tx.done;
  }
}

/** An entry with neither content nor base carries nothing, so it is dropped. */
function kept(entry: SyncEntry): SyncEntry | null {
  return entry.local_sha === null && entry.base_sha === null ? null : entry;
}
