import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Unsaved } from '../src/ui/unsaved.svelte';

interface Note {
  id: string;
  text: string;
}
const note = (id: string, text: string): Note => ({ id, text });

/** A disk that can be full, or stuck, and says what reached it. */
function disk() {
  const wrote: Note[] = [];
  const state = { full: false, stuck: false };
  const write = (n: Note) =>
    state.stuck
      ? new Promise<void>(() => {})
      : state.full
        ? Promise.reject(new Error('disk is full'))
        : (wrote.push(n), Promise.resolve());
  return { wrote, state, notes: new Unsaved<Note>(write) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a write that fails', () => {
  it('is said, kept, and tried again until it lands', async () => {
    const { wrote, state, notes } = disk();
    state.full = true;
    expect(await notes.save(note('a', 'one'))).toBe(false);
    expect(notes.count).toBe(1);
    expect(notes.detail).toBe('disk is full');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(notes.count).toBe(1);
    state.full = false;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(wrote).toEqual([note('a', 'one')]);
    expect(notes.count).toBe(0);
    expect(notes.detail).toBeNull();
  });

  it('is tried at once when the lifter asks', async () => {
    const { wrote, state, notes } = disk();
    state.full = true;
    await notes.save(note('a', 'one'));
    state.full = false;
    await notes.retry();
    expect(wrote).toHaveLength(1);
    expect(notes.count).toBe(0);
  });

  it('gives way to a later edit of the same record', async () => {
    const { wrote, state, notes } = disk();
    state.full = true;
    await notes.save(note('a', 'one'));
    state.full = false;
    expect(await notes.save(note('a', 'two'))).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrote).toEqual([note('a', 'two')]);
    expect(notes.count).toBe(0);
  });

  it('is not brought back by a retry once the record is deleted', async () => {
    const { wrote, state, notes } = disk();
    state.full = true;
    await notes.save(note('a', 'one'));
    notes.forget('a');
    state.full = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrote).toEqual([]);
    expect(notes.count).toBe(0);
  });
});

it('says a write that hangs, and not one that is only quick', async () => {
  const { state, notes } = disk();
  await notes.save(note('a', 'one'));
  expect(notes.count).toBe(0);
  state.stuck = true;
  void notes.save(note('b', 'one'));
  await vi.advanceTimersByTimeAsync(2_900);
  expect(notes.count).toBe(0);
  await vi.advanceTimersByTimeAsync(200);
  expect(notes.count).toBe(1);
});

describe('a read that comes back older than the screen', () => {
  it('does not replace what changed here since it began', async () => {
    const { notes } = disk();
    const mark = notes.mark();
    const held = [note('a', 'edited'), note('b', 'same')];
    await notes.save(held[0]);
    expect(notes.merge([note('a', 'old'), note('b', 'from sync')], held, mark)).toEqual([
      note('a', 'edited'),
      note('b', 'from sync'),
    ]);
  });

  it('does not replace, or lose, what could not be written', async () => {
    const { state, notes } = disk();
    state.full = true;
    const held = [note('a', 'only on screen')];
    await notes.save(held[0]);
    expect(notes.merge([], held, notes.mark())).toEqual(held);
  });

  it('does not bring back what was deleted meanwhile', () => {
    const { notes } = disk();
    const mark = notes.mark();
    notes.touch('a');
    expect(notes.merge([note('a', 'old')], [], mark)).toEqual([]);
  });
});
