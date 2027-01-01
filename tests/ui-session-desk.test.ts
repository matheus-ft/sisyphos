import { describe, expect, it } from 'vitest';
import { EMPTY_DESK, parseDesk, serializeDesk, type DeskState } from '../src/ui/session/desk';

const desk: DeskState = {
  drafts: new Map([['s1', { amount: '102.', reps: '5', rpe: null, unit: 'kg' as const }]]),
  units: new Map([['bench', 'lb' as const]]),
  noWarmups: new Set(['i1']),
};

describe('what is begun and not logged', () => {
  it('reads back as it was written, half-typed figures too', () => {
    expect(parseDesk(serializeDesk(desk))).toEqual(desk);
  });

  it('is not kept when there is nothing in it', () => {
    expect(serializeDesk(EMPTY_DESK)).toBeNull();
  });

  it('reads junk as nothing, and a part that is junk as only that part', () => {
    for (const text of [null, '', 'nonsense', '[]', '3', 'null']) {
      expect(parseDesk(text)).toEqual(EMPTY_DESK);
    }
    const part = JSON.stringify({
      drafts: { a: { amount: 5 }, b: { amount: '5', reps: '3', rpe: 'x', unit: 'kg' } },
      units: { bench: 'stone', squat: 'lb' },
      noWarmups: [1, 'i2'],
    });
    const read = parseDesk(part);
    expect([...read.drafts]).toEqual([['b', { amount: '5', reps: '3', rpe: null, unit: 'kg' }]]);
    expect([...read.units]).toEqual([['squat', 'lb']]);
    expect([...read.noWarmups]).toEqual(['i2']);
  });
});
