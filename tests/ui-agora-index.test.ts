import { describe, expect, it } from 'vitest';
import { countOf, OTHER_PLATE, plateChoice, plateOptions, syncValue } from '../src/ui/agoraIndex';
import type { StatusSnapshot } from '../src/storage/status';

describe('the words on the index', () => {
  it('counts with the right plural', () => {
    expect(countOf(1, 'conflict')).toBe('1 conflict');
    expect(countOf(2, 'conflict')).toBe('2 conflicts');
  });

  it('offers the plate steps, and shows a typed one in the last place', () => {
    const labels = (now: number) => plateOptions('kg', now).map((o) => o.label);
    expect(labels(2.5)).toEqual(['1.25', '2.5', '5', 'Other']);
    expect(plateChoice('kg', 2.5)).toBe('2.5');
    expect(labels(0.5)).toEqual(['1.25', '2.5', '5', '0.5']);
    expect(plateChoice('kg', 0.5)).toBe(OTHER_PLATE);
    // A step offered in one unit is typed in the other.
    expect(plateChoice('lb', 1.25)).toBe(OTHER_PLATE);
  });

  describe('beside Sync', () => {
    const at = (
      status: StatusSnapshot['status'],
      level: StatusSnapshot['exposure']['level'] = 'safe',
      unsyncedDocuments = 0,
    ): StatusSnapshot => ({
      status,
      nextRetryAt: null,
      message: null,
      conflicts: 0,
      libraryConflicts: 0,
      unreadable: [],
      exposure: { level, unsyncedDocuments, oldestUnsyncedMinutes: null, message: '' },
    });

    it('says in a few words where syncing stands', () => {
      expect(syncValue(null, false)).toBe('');
      expect(syncValue(at('not_set_up', 'unprotected'), false)).toBe('Only on this phone');
      expect(syncValue(at('needs_token'), false)).toBe('Needs a new token');
      expect(syncValue(at('offline', 'pending', 2), false)).toBe('Offline');
      expect(syncValue(at('idle'), false)).toBe('Synced');
    });

    it('never says synced of what is not, and during a session says when it will be', () => {
      expect(syncValue(at('idle', 'pending', 1), false)).toBe('1 change to sync');
      expect(syncValue(at('idle', 'at_risk', 3), false)).toBe('3 changes to sync');
      expect(syncValue(at('idle', 'pending', 1), true)).toBe('After this session');
    });
  });
});
