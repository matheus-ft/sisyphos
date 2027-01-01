import { describe, it, expect } from 'vitest';
import type { Session, Template } from '../src/model';
import {
  serializeConflict,
  serializeSession,
  serializeTemplate,
  TABLES,
} from '../src/storage/formats';
import { blobSha } from '../src/storage/hash';
import { conflictPath, FORMAT_PATH, sessionPath, templatePath } from '../src/storage/paths';
import type { Inflight, LocalStore } from '../src/storage/store/store';
import type { Format1Records } from '../src/storage/store/upgrade';
import { conflictV1, MARKER_V1, sessionV1, templateV1 } from './format1';

/**
 * The store contract (`src/storage/store/store.ts`), written once and run
 * against every store: `MemoryStore` stands in for the device in the sync's
 * tests, so anything it does that `IndexedDbStore` does not would pass there
 * and fail on a phone.
 */

export type StoreFactory = (options: { now?: () => Date }) => Promise<LocalStore>;

/** A store over what a format-1 build left on the device, opened by this build. */
export type UpgradeFactory = (
  records: Format1Records,
  options: { now?: () => Date },
) => Promise<LocalStore>;

export function clock(start = '2026-09-27T10:00:00.000Z') {
  let t = Date.parse(start);
  return { now: () => new Date(t), advance: (ms: number) => (t += ms) };
}

const T0 = '2026-09-27T10:00:00.000Z';
const T1 = '2026-09-27T10:01:00.000Z';

const inflight: Inflight = {
  commit: 'c2',
  tree: 't2',
  parent: 'c1',
  pushed: [
    { path: 'a.json', sha: blobSha('x\n'), body: null },
    { path: 'lifter/bodyweight.csv', sha: null, body: 'date\n' },
  ],
  format: null,
};

export function storeContract(name: string, make: StoreFactory, upgrade: UpgradeFactory): void {
  describe(`${name}: the store contract`, () => {
    it('keeps the format a base is in until the base moves, and forgets it with the base', async () => {
      const store = await make({});
      await store.exclusive((s) =>
        s.apply([
          { op: 'base', path: 'a.json', sha: 'old', format: 1 },
          { op: 'content', path: 'a.json', text: 'mine\n' },
        ]),
      );
      expect(await store.entry('a.json')).toMatchObject({ base_sha: 'old', base_format: 1 });
      await store.exclusive((s) => s.apply([{ op: 'base', path: 'a.json', sha: 'new' }]));
      expect(await store.entry('a.json')).toMatchObject({ base_sha: 'new', base_format: null });

      await store.exclusive((s) =>
        s.apply([{ op: 'base', path: 'a.json', sha: 'old', format: 1 }]),
      );
      await store.resetSync();
      expect(await store.entry('a.json')).toMatchObject({ base_sha: null, base_format: null });
    });

    it('tracks local content against its base by hash', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'one\n' }]));

      const e = await store.entry('a.json');
      expect(e).toEqual({
        path: 'a.json',
        local_sha: blobSha('one\n'),
        base_sha: null,
        unsynced_since: T0,
        base_body: null,
        base_format: null,
      });
      expect(await store.content('a.json')).toBe('one\n');

      await store.exclusive((s) =>
        s.apply([{ op: 'base', path: 'a.json', sha: blobSha('one\n') }]),
      );
      expect(await store.entry('a.json')).toMatchObject({ unsynced_since: null });
    });

    it('keeps the first divergence time while a path stays unsynced', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'one\n' }]));
      c.advance(60_000);
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'two\n' }]));
      expect((await store.entry('a.json'))?.unsynced_since).toBe(T0);
    });

    it('keeps the first divergence time when the base moves and the path stays unsynced', async () => {
      // A sync that takes some of the remote's rows moves the base, but the
      // device's own change is still unsynced: it is as old as it was, and
      // exposure must not report it as new.
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'one\n' },
          { op: 'base', path: 'a.json', sha: blobSha('one\n') },
        ]),
      );
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'mine\n' }]));
      expect((await store.entry('a.json'))?.unsynced_since).toBe(T0);

      c.advance(60_000);
      await store.exclusive((s) =>
        s.apply([{ op: 'base', path: 'a.json', sha: blobSha('theirs\n') }]),
      );
      expect(await store.entry('a.json')).toMatchObject({
        base_sha: blobSha('theirs\n'),
        local_sha: blobSha('mine\n'),
        unsynced_since: T0,
      });
    });

    it('clears the divergence time when content returns to its base, and restarts it after', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'one\n' },
          { op: 'base', path: 'a.json', sha: blobSha('one\n') },
        ]),
      );
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'two\n' }]));
      expect((await store.entry('a.json'))?.unsynced_since).toBe(T0);

      c.advance(60_000);
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'one\n' }]));
      expect((await store.entry('a.json'))?.unsynced_since).toBeNull();

      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'three\n' }]));
      expect((await store.entry('a.json'))?.unsynced_since).toBe(T1);
    });

    it('drops an entry that has neither content nor base', async () => {
      const store = await make({});
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'x\n' }]));
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: null }]));
      expect(await store.entry('a.json')).toBeNull();
      expect(await store.content('a.json')).toBeNull();
      expect(await store.paths()).toEqual([]);
      expect(await store.entries()).toEqual([]);
    });

    it('keeps a deleted path that has a base, as needing sync', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'x\n' },
          { op: 'base', path: 'a.json', sha: blobSha('x\n') },
        ]),
      );
      c.advance(60_000);
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: null }]));
      expect(await store.content('a.json')).toBeNull();
      expect(await store.entry('a.json')).toEqual({
        path: 'a.json',
        base_sha: blobSha('x\n'),
        local_sha: null,
        unsynced_since: T1,
        base_body: null,
        base_format: null,
      });
      expect(await store.paths()).toEqual(['a.json']);
    });

    it('keeps a base with no content, and a table base body', async () => {
      const store = await make({});
      await store.exclusive((s) =>
        s.apply([
          { op: 'base', path: 'lifter/bodyweight.csv', sha: 'b1', body: 'date\n' },
          { op: 'base', path: 'b.json', sha: 'b2', body: undefined },
        ]),
      );
      expect(await store.entry('lifter/bodyweight.csv')).toEqual({
        path: 'lifter/bodyweight.csv',
        base_sha: 'b1',
        local_sha: null,
        unsynced_since: expect.any(String),
        base_body: 'date\n',
        base_format: null,
      });
      expect((await store.entry('b.json'))?.base_body).toBeNull();

      // Content does not touch the base body; moving the base replaces it.
      await store.exclusive((s) =>
        s.apply([{ op: 'content', path: 'lifter/bodyweight.csv', text: 'x\n' }]),
      );
      expect((await store.entry('lifter/bodyweight.csv'))?.base_body).toBe('date\n');
      await store.exclusive((s) =>
        s.apply([{ op: 'base', path: 'lifter/bodyweight.csv', sha: blobSha('x\n') }]),
      );
      expect(await store.entry('lifter/bodyweight.csv')).toMatchObject({
        base_body: null,
        unsynced_since: null,
      });
    });

    it('applies ops in order, each seeing the ones before it', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'one\n' },
          { op: 'base', path: 'a.json', sha: blobSha('one\n') },
          { op: 'content', path: 'b.json', text: 'x\n' },
          { op: 'content', path: 'b.json', text: null },
          { op: 'content', path: 'c.json', text: 'first\n' },
          { op: 'content', path: 'c.json', text: 'second\n' },
          { op: 'meta', meta: { last_synced_head: 'c0', last_synced_tree: 't0' } },
          { op: 'meta', meta: { last_synced_head: 'c1', last_synced_tree: 't1' } },
          { op: 'inflight', inflight },
          { op: 'inflight', inflight: null },
        ]),
      );
      expect(await store.entry('a.json')).toMatchObject({
        base_sha: blobSha('one\n'),
        local_sha: blobSha('one\n'),
        unsynced_since: null,
      });
      expect(await store.entry('b.json')).toBeNull();
      expect(await store.content('c.json')).toBe('second\n');
      expect(await store.entry('c.json')).toMatchObject({ local_sha: blobSha('second\n') });
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: 't1' });
      expect(await store.inflight()).toBeNull();
    });

    it('lists every path with content or an entry, sorted, and entries by path', async () => {
      const store = await make({});
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'sessions/2026/2026-09-14-k3f9.json', text: 's\n' },
          { op: 'base', path: 'conflicts/2026-09-27-7xq2.json', sha: 'b1' },
          { op: 'content', path: 'lifter/bodyweight.csv', text: 'date\n' },
          { op: 'content', path: 'Z.json', text: 'z\n' },
        ]),
      );
      const all = [
        'Z.json',
        'conflicts/2026-09-27-7xq2.json',
        'lifter/bodyweight.csv',
        'sessions/2026/2026-09-14-k3f9.json',
      ];
      expect(await store.paths()).toEqual(all);
      // Entries in the same plain code-unit order as paths.
      expect((await store.entries()).map((e) => e.path)).toEqual(all);
      // Every path's local sha is its content's blob sha.
      for (const e of await store.entries()) {
        const text = await store.content(e.path);
        expect(e.local_sha).toBe(text === null ? null : blobSha(text));
      }
    });

    it('reads many files at once exactly as it reads each alone', async () => {
      const store = await make({});
      const path = (n: number) => `sessions/2026/2026-09-${10 + n}-aaaa.json`;
      const all = Array.from({ length: 12 }, (_, n) => path(n));
      await store.exclusive((s) =>
        s.apply([
          ...all.map((p, n) => ({ op: 'content' as const, path: p, text: `${n}\n` })),
          // Changed since its base, and deleted here with its base left.
          { op: 'base', path: path(3), sha: 'b3' },
          { op: 'base', path: path(4), sha: 'b4' },
          { op: 'content', path: path(4), text: null },
        ]),
      );
      const single = async (paths: string[]) => {
        const files = [];
        for (const p of [...new Set(paths)].sort()) {
          const text = await store.content(p);
          if (text !== null) files.push({ path: p, sha: blobSha(text), text });
        }
        return files;
      };
      // Every file, a few of them far apart, one, one asked for twice in no
      // order, some it does not hold, and none.
      for (const asked of [
        all,
        [path(0), path(11)],
        [path(7)],
        [path(9), path(2), path(9)],
        ['Z.json', path(1), path(4), 'zzz.json'],
        ['Z.json'],
        [],
      ]) {
        expect(await store.files(asked), asked.join()).toEqual(await single(asked));
      }
      expect(await store.files(all)).toHaveLength(11);
    });

    it('gives each file read in bulk the sha of its own text while writes land', async () => {
      const store = await make({});
      const paths = ['a.json', 'b.json', 'c.json'];
      const write = (n: number) =>
        store.exclusive((s) =>
          s.apply(paths.map((path) => ({ op: 'content', path, text: `${path} ${n}\n` }))),
        );
      await write(0);
      const writes = (async () => {
        for (let n = 1; n <= 20; n++) await write(n);
      })();
      for (let i = 0; i < 20; i++) {
        const files = await store.files(paths);
        expect(files.map((f) => f.sha)).toEqual(files.map((f) => blobSha(f.text)));
        // One apply is one moment: never one file from before it and one from after.
        expect(new Set(files.map((f) => f.text.split(' ')[1])).size).toBe(1);
      }
      await writes;
    });

    it('keeps sync meta and the in-flight commit', async () => {
      const store = await make({});
      expect(await store.meta()).toEqual({ last_synced_head: null, last_synced_tree: null });
      expect(await store.inflight()).toBeNull();

      await store.exclusive((s) =>
        s.apply([
          { op: 'meta', meta: { last_synced_head: 'c1', last_synced_tree: 't1' } },
          { op: 'inflight', inflight },
        ]),
      );
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: 't1' });
      expect(await store.inflight()).toEqual(inflight);

      await store.exclusive((s) => s.apply([{ op: 'inflight', inflight: null }]));
      expect(await store.inflight()).toBeNull();
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: 't1' });
    });

    it('hands out copies, and keeps none of what it was given', async () => {
      const store = await make({});
      const given = structuredClone(inflight);
      const meta = { last_synced_head: 'c1', last_synced_tree: 't1' };
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'x\n' },
          { op: 'meta', meta },
          { op: 'inflight', inflight: given },
        ]),
      );
      given.pushed[0].path = 'changed';
      meta.last_synced_head = 'changed';

      const read = await store.inflight();
      read!.pushed.push({ path: 'more', sha: null, body: null });
      const entry = await store.entry('a.json');
      entry!.base_sha = 'changed';
      (await store.entries())[0].base_sha = 'changed';
      (await store.meta()).last_synced_tree = 'changed';

      expect(await store.inflight()).toEqual(inflight);
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: 't1' });
      expect((await store.entry('a.json'))?.base_sha).toBeNull();
    });

    it('applies all ops or none', async () => {
      const store = await make({});
      const bad = { op: 'bogus' } as never;
      await expect(
        store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'x\n' }, bad])),
      ).rejects.toThrow();
      expect(await store.content('a.json')).toBeNull();
      expect(await store.entry('a.json')).toBeNull();
    });

    it('applies nothing when an op fails after others were made', async () => {
      const store = await make({});
      await store.exclusive((s) =>
        s.apply([{ op: 'meta', meta: { last_synced_head: 'c1', last_synced_tree: 't1' } }]),
      );
      // A function cannot be stored. It is the last op, so every other change
      // has been made by the time it fails.
      const unstorable = { ...inflight, extra: () => 1 } as Inflight;
      await expect(
        store.exclusive((s) =>
          s.apply([
            { op: 'content', path: 'a.json', text: 'x\n' },
            { op: 'base', path: 'b.json', sha: 'b1' },
            { op: 'meta', meta: { last_synced_head: 'c2', last_synced_tree: 't2' } },
            { op: 'inflight', inflight: unstorable },
          ]),
        ),
      ).rejects.toThrow();
      expect(await store.paths()).toEqual([]);
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: 't1' });
      expect(await store.inflight()).toBeNull();
    });

    it('does nothing for an empty apply', async () => {
      const store = await make({});
      await store.exclusive((s) => s.apply([]));
      expect(await store.paths()).toEqual([]);
    });

    it('runs exclusive callbacks one at a time, in order', async () => {
      const store = await make({});
      const order: string[] = [];
      const slow = store.exclusive(async () => {
        order.push('slow start');
        await new Promise((r) => setTimeout(r, 10));
        order.push('slow end');
      });
      const fast = store.exclusive(async () => {
        order.push('fast');
      });
      const last = store.exclusive(async () => {
        order.push('last');
      });
      await Promise.all([slow, fast, last]);
      expect(order).toEqual(['slow start', 'slow end', 'fast', 'last']);
    });

    it("resolves with the callback's value once what it applied is readable", async () => {
      const store = await make({});
      const value = await store.exclusive(async (s) => {
        await s.apply([{ op: 'content', path: 'a.json', text: 'x\n' }]);
        return (await s.content('a.json'))?.length;
      });
      expect(value).toBe(2);
      expect(await store.content('a.json')).toBe('x\n');
    });

    it('keeps going after a failed exclusive callback', async () => {
      const store = await make({});
      await expect(
        store.exclusive(async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      await expect(store.exclusive((s) => s.apply([{ op: 'bogus' } as never]))).rejects.toThrow();
      await store.exclusive((s) => s.apply([{ op: 'content', path: 'a.json', text: 'x\n' }]));
      expect(await store.content('a.json')).toBe('x\n');
    });

    it('has a device id and no repo until settings are saved', async () => {
      const store = await make({});
      const settings = await store.settings();
      expect(settings).toEqual({
        owner: null,
        repo: null,
        branch: null,
        repo_id: null,
        token: null,
        device_id: expect.stringMatching(/.+/),
      });

      await store.saveSettings({ owner: 'lifter', repo: 'sisyphos-log', token: 'tok' });
      await store.saveSettings({ branch: 'main', repo_id: 861234567, token: 'tok2' });
      expect(await store.settings()).toEqual({
        owner: 'lifter',
        repo: 'sisyphos-log',
        branch: 'main',
        repo_id: 861234567,
        token: 'tok2',
        device_id: settings.device_id,
      });
    });

    it('keeps device preferences beside the repo settings, merged and never required', async () => {
      const store = await make({});
      const before = await store.settings();
      expect(before).not.toHaveProperty('plateKg');

      await store.saveSettings({ deviceName: 'Phone', plateKg: 1.25, chime: true });
      await store.saveSettings({ owner: 'lifter', keepAwake: true, plateLb: 10 });
      await store.saveSettings({ chime: false });
      expect(await store.settings()).toEqual({
        ...before,
        owner: 'lifter',
        deviceName: 'Phone',
        plateKg: 1.25,
        plateLb: 10,
        keepAwake: true,
        chime: false,
      });
    });

    it('forgets every base on resetSync, keeping content', async () => {
      const c = clock();
      const store = await make({ now: c.now });
      await store.exclusive((s) =>
        s.apply([
          { op: 'content', path: 'a.json', text: 'x\n' },
          { op: 'base', path: 'a.json', sha: blobSha('x\n') },
          { op: 'base', path: 'gone.json', sha: 'abc' },
          { op: 'content', path: 't.csv', text: 'date\n' },
          { op: 'base', path: 't.csv', sha: 'b1', body: 'date\n' },
          { op: 'meta', meta: { last_synced_head: 'c1', last_synced_tree: 't1' } },
          { op: 'inflight', inflight },
        ]),
      );
      c.advance(60_000);
      await store.resetSync();
      expect(await store.entry('a.json')).toEqual({
        path: 'a.json',
        base_sha: null,
        local_sha: blobSha('x\n'),
        unsynced_since: T1,
        base_body: null,
        base_format: null,
      });
      expect(await store.entry('t.csv')).toMatchObject({ base_sha: null, base_body: null });
      expect(await store.entry('gone.json')).toBeNull();
      expect(await store.paths()).toEqual(['a.json', 't.csv']);
      expect(await store.content('a.json')).toBe('x\n');
      expect(await store.meta()).toEqual({ last_synced_head: null, last_synced_tree: null });
      expect(await store.inflight()).toBeNull();
    });
  });

  describe(`${name}: opening what a format-1 build left`, () => {
    it('migrates every file, and every base it holds the text of, keeping changes unsynced', async () => {
      const c = clock(T1);
      const store = await upgrade(format1Device(), { now: c.now });

      // Synced: content and base move together, still in agreement.
      for (const [path, text] of [
        [sessionPath(SYNCED.id), serializeSession(SYNCED)],
        [templatePath(PLAN.id), serializeTemplate(PLAN)],
        [conflictPath(SAVED.id), serializeConflict(SAVED)],
      ]) {
        expect(await store.content(path), path).toBe(text);
        expect(await store.entry(path), path).toEqual({
          path,
          base_sha: blobSha(text),
          local_sha: blobSha(text),
          unsynced_since: null,
          base_body: null,
          base_format: null,
        });
      }

      // Changed here since: the change is migrated and still unsynced, its base
      // still format 1's, marked so the sync can migrate it from the log.
      const edited = sessionPath(EDITED.id);
      expect(await store.content(edited)).toBe(serializeSession(EDITED));
      expect(await store.entry(edited)).toEqual({
        path: edited,
        base_sha: blobSha(sessionV1(SYNCED_BEFORE_EDIT)),
        local_sha: blobSha(serializeSession(EDITED)),
        unsynced_since: T0,
        base_body: null,
        base_format: 1,
      });
      const deleted = sessionPath(DELETED.id);
      expect(await store.content(deleted)).toBeNull();
      expect(await store.entry(deleted)).toEqual({
        path: deleted,
        base_sha: blobSha(sessionV1(DELETED)),
        local_sha: null,
        unsynced_since: T0,
        base_body: null,
        base_format: 1,
      });

      // Never synced: nothing to agree with, still to be pushed.
      const fresh = sessionPath(UNSYNCED.id);
      expect(await store.entry(fresh)).toEqual({
        path: fresh,
        base_sha: null,
        local_sha: blobSha(serializeSession(UNSYNCED)),
        unsynced_since: T0,
        base_body: null,
        base_format: null,
      });

      // Tables, the marker and a file that never parsed are left as they were.
      expect(await store.content(BODYWEIGHT)).toBe(WEIGH_INS);
      expect(await store.entry(BODYWEIGHT)).toMatchObject({
        base_body: WEIGH_INS,
        base_format: null,
      });
      expect(await store.content(FORMAT_PATH)).toBe(MARKER_V1);
      expect(await store.content(BROKEN)).toBe('not json\n');
      expect(await store.entry(BROKEN)).toMatchObject({ base_format: null, unsynced_since: null });

      expect(await store.paths()).toEqual(
        format1Device()
          .entries.map((e) => e.path)
          .sort(),
      );
      for (const e of await store.entries()) {
        const text = await store.content(e.path);
        expect(e.local_sha, e.path).toBe(text === null ? null : blobSha(text));
      }

      // The head stays; the tree, whose blobs the bases no longer are, goes.
      expect(await store.meta()).toEqual({ last_synced_head: 'c1', last_synced_tree: null });
      expect(await store.inflight()).toEqual({ ...OLD_INFLIGHT, format: 1 });
    });

    it('then works as any store does', async () => {
      const store = await upgrade(format1Device(), {});
      const path = sessionPath(EDITED.id);
      await store.exclusive((s) => s.apply([{ op: 'content', path, text: 'again\n' }]));
      expect(await store.entry(path)).toMatchObject({ unsynced_since: T0, base_format: 1 });
      await store.exclusive((s) => s.apply([{ op: 'base', path, sha: blobSha('again\n') }]));
      expect(await store.entry(path)).toMatchObject({ unsynced_since: null, base_format: null });
    });

    it('opens an empty one as empty', async () => {
      const store = await upgrade({ content: [], entries: [], meta: null, inflight: null }, {});
      expect(await store.paths()).toEqual([]);
      expect(await store.meta()).toEqual({ last_synced_head: null, last_synced_tree: null });
      expect(await store.inflight()).toBeNull();
    });
  });
}

// --- what a format-1 build left ------------------------------------------------------

const NO_LABEL = { name: null, block: null, week: null, day: null, weekday: null };

function oldSession(id: string, notes: string): Session {
  const date = id.slice(0, 10);
  return {
    id,
    date,
    started_at: `${date}T07:00:00.000Z`,
    tz: 'Europe/Lisbon',
    time_precision: 'instant',
    ended_at: `${date}T08:30:00.000Z`,
    label: NO_LABEL,
    bodyweight_kg: null,
    notes,
    exercises: [
      {
        id: 'e1',
        exercise_id: 'low_bar_squat',
        rest_s: null,
        prescribed: [],
        performed: [],
        notes: null,
      },
    ],
    created_at: `${date}T07:00:00.000Z`,
    updated_at: `${date}T08:30:00.000Z`,
    device_id: 'old-phone',
  };
}

const SYNCED = oldSession('2026-09-14-aaaa', 'synced');
const SYNCED_BEFORE_EDIT = oldSession('2026-09-15-bbbb', 'as the log has it');
const EDITED = oldSession('2026-09-15-bbbb', 'changed on this phone');
const DELETED = oldSession('2026-09-16-cccc', 'deleted on this phone');
const UNSYNCED = oldSession('2026-09-17-dddd', 'never synced');
const PLAN: Template = {
  id: 'squat-day-k3f9',
  name: 'Squat day',
  intention: null,
  label: NO_LABEL,
  exercises: [{ exercise_id: 'low_bar_squat', rest_s: null, prescribed: [] }],
  created_at: T0,
  updated_at: T0,
};
const SAVED = {
  id: '2026-09-20-7xq2',
  path: templatePath(PLAN.id),
  key: null,
  found_at: T0,
  device_id: 'old-phone',
  version: { ...PLAN, name: 'Squat day, mine' },
};
const BODYWEIGHT = TABLES.bodyweight.path;
const WEIGH_INS = 'date,weight_kg,source\n2026-09-14,82,manual\n';
const BROKEN = 'sessions/2026/2026-09-18-eeee.json';
const OLD_INFLIGHT = {
  commit: 'c2',
  tree: 't2',
  parent: 'c1',
  pushed: [{ path: sessionPath(EDITED.id), sha: blobSha(sessionV1(EDITED)), body: null }],
};

/** A device a format-1 build synced, then changed: what IndexedDB held at version 1. */
function format1Device(): Format1Records {
  const content: Array<[string, string]> = [
    [sessionPath(SYNCED.id), sessionV1(SYNCED)],
    [sessionPath(EDITED.id), sessionV1(EDITED)],
    [sessionPath(UNSYNCED.id), sessionV1(UNSYNCED)],
    [templatePath(PLAN.id), templateV1(PLAN)],
    [conflictPath(SAVED.id), conflictV1(SAVED)],
    [BODYWEIGHT, WEIGH_INS],
    [FORMAT_PATH, MARKER_V1],
    [BROKEN, 'not json\n'],
  ];
  const synced = (path: string, text: string): Format1Records['entries'][number] => ({
    path,
    base_sha: blobSha(text),
    local_sha: blobSha(text),
    unsynced_since: null,
    base_body: path === BODYWEIGHT ? text : null,
  });
  const entries = content.map(([path, text]) => synced(path, text));
  const at = (path: string) => entries.findIndex((e) => e.path === path);
  entries[at(sessionPath(EDITED.id))] = {
    ...entries[at(sessionPath(EDITED.id))],
    base_sha: blobSha(sessionV1(SYNCED_BEFORE_EDIT)),
    unsynced_since: T0,
  };
  entries[at(sessionPath(UNSYNCED.id))] = {
    ...entries[at(sessionPath(UNSYNCED.id))],
    base_sha: null,
    unsynced_since: T0,
  };
  entries.push({
    path: sessionPath(DELETED.id),
    base_sha: blobSha(sessionV1(DELETED)),
    local_sha: null,
    unsynced_since: T0,
    base_body: null,
  });
  return {
    content: content.map(([path, text]) => ({ path, text })),
    entries,
    meta: { last_synced_head: 'c1', last_synced_tree: 't1' },
    inflight: OLD_INFLIGHT,
  };
}
