import { describe, expect, it } from 'vitest';
import type { StatusSnapshot } from '../src/storage/status';
import { newSession } from '../src/ui/session';
import { bannerOf, liveSession, statusLine, syncState } from '../src/ui/status';

const snapshot = (over: Partial<StatusSnapshot>): StatusSnapshot => ({
  status: 'idle',
  nextRetryAt: null,
  message: null,
  conflicts: 0,
  libraryConflicts: 0,
  unreadable: [],
  exposure: {
    level: 'safe',
    unsyncedDocuments: 0,
    oldestUnsyncedMinutes: null,
    message: 'Everything is backed up.',
  },
  ...over,
});

const atRisk = {
  level: 'at_risk' as const,
  unsyncedDocuments: 3,
  oldestUnsyncedMinutes: 90,
  message: '3 changes are only on this phone.',
};

describe('the banner on every screen', () => {
  it('is absent while everything is in the log', () => {
    expect(bannerOf(snapshot({}), false)).toBeNull();
  });

  it('announces conflicts first, sessions and exercises together, and leads to them', () => {
    expect(
      bannerOf(snapshot({ conflicts: 1, libraryConflicts: 1, status: 'offline' }), false),
    ).toEqual({
      kind: 'conflict',
      text: '2 conflicts to settle',
      action: { label: 'Review', to: 'conflicts' },
    });
    expect(bannerOf(snapshot({ conflicts: 1 }), false)?.text).toBe('1 conflict to settle');
  });

  it('announces only conflicts during a session', () => {
    expect(bannerOf(snapshot({ conflicts: 1 }), true)?.kind).toBe('conflict');
    expect(bannerOf(snapshot({ status: 'offline' }), true)).toBeNull();
    expect(bannerOf(snapshot({ exposure: atRisk }), true)).toBeNull();
  });

  it('says that sync stopped, and leads to the sync page, which says why', () => {
    expect(
      bannerOf(snapshot({ status: 'needs_token', message: 'Paste a new token.' }), false),
    ).toEqual({ kind: 'info', text: 'Sync has stopped', action: { label: 'Fix', to: 'sync' } });
  });

  it('says that sets still save while offline', () => {
    expect(bannerOf(snapshot({ status: 'retrying' }), false)).toEqual({
      kind: 'offline',
      text: 'Offline, saving on this phone',
      action: null,
    });
  });

  it('warns of work only on this phone for too long', () => {
    expect(bannerOf(snapshot({ exposure: atRisk }), false)).toEqual({
      kind: 'info',
      text: '3 changes not synced',
      action: { label: 'Sync', to: 'sync' },
    });
  });

  it('leaves a device never set up to say so in Agora', () => {
    expect(bannerOf(snapshot({ status: 'not_set_up', exposure: atRisk }), false)).toBeNull();
  });
});

describe('the line that says where the log is', () => {
  it('is one sentence, with the conflicts kept added to it', () => {
    expect(statusLine(snapshot({}), false)).toEqual({ text: 'Synced', alarm: false });
    expect(statusLine(snapshot({ conflicts: 1 }), false).text).toBe(
      'Synced, 1 conflict kept, none lost',
    );
    expect(statusLine(snapshot({ exposure: atRisk, conflicts: 2 }), false).text).toBe(
      '3 changes are only on this phone, 2 conflicts kept, none lost',
    );
  });

  it('never joins with a middle dot', () => {
    for (const over of [
      { status: 'not_set_up' },
      { status: 'offline', nextRetryAt: new Date() },
      { status: 'idle', conflicts: 1 },
    ] as Partial<StatusSnapshot>[]) {
      for (const inSession of [true, false]) {
        expect(statusLine(snapshot(over), inSession).text).not.toContain('·');
      }
    }
  });

  it('is calm in a session, whose sync waits for its end', () => {
    expect(statusLine(snapshot({ exposure: atRisk }), true)).toEqual({
      text: 'Saved on this phone, syncs when you finish',
      alarm: false,
    });
  });
});

describe('the state the sync page opens with', () => {
  it('says that nothing is only on this phone', () => {
    expect(syncState(snapshot({}), false)).toEqual({
      title: 'Everything is synced',
      detail: 'Nothing is only on this phone.',
      tone: 'safe',
    });
  });

  it('counts what is, and says when it goes', () => {
    const one = { ...atRisk, level: 'pending' as const, unsyncedDocuments: 1 };
    expect(syncState(snapshot({ exposure: one }), false).title).toBe(
      '1 change is only on this phone',
    );
    expect(syncState(snapshot({ exposure: one }), true)).toMatchObject({ tone: 'waiting' });
    expect(syncState(snapshot({ exposure: atRisk }), false)).toMatchObject({
      title: '3 changes are only on this phone',
      tone: 'alarm',
    });
  });

  it('gives the reason when sync has stopped, and never says synced', () => {
    const stopped = syncState(
      snapshot({ status: 'needs_token', message: 'Paste a new token.' }),
      false,
    );
    expect(stopped.tone).toBe('alarm');
    expect(stopped.detail).toBe('Paste a new token. Nothing is only on this phone.');
  });

  it('calls a phone with no sync the only copy, whatever the counts say', () => {
    expect(syncState(snapshot({ status: 'not_set_up' }), false).detail).toContain('only copy');
  });
});

describe('a session being lifted', () => {
  const at = new Date('2026-10-05T12:00:00Z');
  const hoursAgo = (h: number) => new Date(at.getTime() - h * 3_600_000);
  const session = (id: string, started: Date) =>
    newSession({ id, at: started, tz: 'UTC', deviceId: 'phone' });

  it('is one started and not finished, written to recently', () => {
    expect(liveSession([session('a', hoursAgo(1))], at)).toBe(true);
  });

  it('is not one left open for days, on whichever device', () => {
    expect(liveSession([session('a', hoursAgo(24 * 20))], at)).toBe(false);
  });

  it('is not a plan, nor a finished session', () => {
    const planned = { ...session('a', hoursAgo(0)), started_at: null };
    const done = { ...session('b', hoursAgo(0)), ended_at: at.toISOString() };
    expect(liveSession([planned, done], at)).toBe(false);
  });

  it('is never one logged after the fact', () => {
    const past = { ...session('a', hoursAgo(0)), time_precision: 'date_only' as const };
    expect(liveSession([past], at)).toBe(false);
  });

  it("counts this device's own latest save, which the copy in memory has not caught up with", () => {
    const open = session('a', hoursAgo(5));
    expect(liveSession([open], at)).toBe(false);
    expect(liveSession([open], at, new Map([['a', at.getTime()]]))).toBe(true);
  });
});
