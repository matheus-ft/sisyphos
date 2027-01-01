import { describe, expect, it } from 'vitest';
import type { PerformedSet } from '../src/model';
import {
  amountIn,
  amountText,
  composerMode,
  differs,
  editOf,
  heldText,
  partialOf,
  figuresFrom,
  inUnit,
  press,
  repsIn,
} from '../src/ui/session/composer';
import type { Draft } from '../src/ui/session/desk';

const set = (over: Partial<PerformedSet> = {}): PerformedSet => ({
  id: 's',
  prescribed_id: null,
  state: 'pending',
  reps: null,
  rpe: null,
  load: null,
  is_warmup: false,
  notes: null,
  ...over,
});
const draft = (over: Partial<Draft> = {}): Draft => ({
  amount: '100',
  reps: '5',
  rpe: null,
  unit: 'kg',
  ...over,
});

describe('what saves a set', () => {
  it('is the RPE for a set lifted, Done for a warm-up', () => {
    expect(composerMode(set(), false)).toBe('lift');
    expect(composerMode(set({ is_warmup: true }), false)).toBe('warmup');
  });

  it('is a Save of its own for one already done, so no tap on the way changes the log', () => {
    expect(composerMode(set({ state: 'done' }), false)).toBe('correct');
    expect(composerMode(set({ state: 'done', is_warmup: true }), false)).toBe('correct');
  });

  it('only plans the sets of a session not started', () => {
    expect(composerMode(set({ is_warmup: true }), true)).toBe('plan');
  });
});

describe('a set kept to do later', () => {
  const load = (value: number, unit: 'kg' | 'lb' = 'kg') => ({
    kind: 'weight' as const,
    value,
    unit,
  });

  it('takes a figure that is missing as none, and never an RPE', () => {
    expect(partialOf(draft({ reps: '' }), 'weight')).toEqual({
      amount: 100,
      reps: null,
      unit: 'kg',
      rpe: null,
    });
    expect(partialOf(draft({ amount: '', rpe: 8 }), 'weight')).toMatchObject({
      amount: null,
      reps: 5,
      rpe: null,
    });
    expect(partialOf(draft({ amount: '' }), 'time')).toEqual({ amount: null, rpe: null });
    expect(partialOf(draft({ amount: '0' }), 'time')).toEqual({ amount: null, rpe: null });
    expect(partialOf(draft({ amount: '0' }), 'weight')).toMatchObject({ amount: 0 });
  });

  it('is nothing while a figure is not a number', () => {
    expect(partialOf(draft({ reps: '0' }), 'weight')).toBeNull();
    expect(partialOf(draft({ amount: '.' }), 'weight')).toBeNull();
  });

  it('says what it holds and what is open', () => {
    expect(heldText(set({ load: load(60), reps: 5 }))).toBe('60 × 5');
    expect(heldText(set({ load: load(60) }))).toBe('60 kg, reps open');
    expect(heldText(set({ load: load(135, 'lb') }))).toBe('135 lb, reps open');
    expect(heldText(set({ reps: 1 }))).toBe('1 rep, load open');
    expect(heldText(set())).toBeNull();
  });

  it('differs by its reps alone, with no load yet', () => {
    expect(differs(draft({ amount: '' }), set(), 'weight')).toBe(true);
    expect(differs(draft({ amount: '', reps: '' }), set(), 'weight')).toBe(false);
    expect(differs(draft({ amount: '', reps: '' }), set({ reps: 5 }), 'weight')).toBe(true);
  });
});

describe('the figures', () => {
  it('start from what the set is offered, empty where nothing is known', () => {
    expect(figuresFrom({ amount: 92.5, reps: 5 }, set(), 'weight', 'kg')).toEqual(
      draft({ amount: '92.5' }),
    );
    expect(figuresFrom({ amount: null, reps: null }, set(), 'weight', 'lb')).toEqual(
      draft({ amount: '', reps: '', unit: 'lb' }),
    );
    expect(figuresFrom({ amount: 90, reps: null }, set(), 'time', 'kg').amount).toBe('1:30');
  });

  it('read as numbers, and as nothing while they are not', () => {
    expect(amountIn(draft({ amount: '102.' }), 'weight')).toBe(102);
    expect(amountIn(draft({ amount: '' }), 'weight')).toBeNull();
    expect(amountIn(draft({ amount: '1:30' }), 'time')).toBe(90);
    expect(repsIn(draft({ reps: '0' }))).toBeNull();
    expect(repsIn(draft({ reps: '2.5' }))).toBeNull();
    expect(repsIn(draft({ reps: '12' }))).toBe(12);
  });

  it('save with their unit and RPE, and not at all while one is missing', () => {
    expect(editOf(draft(), 'weight', 8)).toEqual({ amount: 100, reps: 5, unit: 'kg', rpe: 8 });
    expect(editOf(draft({ reps: '' }), 'weight', 8)).toBeNull();
    expect(editOf(draft({ amount: '' }), 'weight', 8)).toBeNull();
    expect(editOf(draft({ amount: '0:45', reps: '' }), 'time', 7)).toEqual({ amount: 45, rpe: 7 });
    expect(editOf(draft({ amount: '0' }), 'time', null)).toBeNull();
  });

  it('are worth saving only when they differ from the set', () => {
    const done = set({
      state: 'done',
      load: { kind: 'weight', value: 100, unit: 'kg' },
      reps: 5,
      rpe: 8,
    });
    expect(differs(draft({ rpe: 8 }), done, 'weight')).toBe(false);
    expect(differs(draft({ rpe: 8.5 }), done, 'weight')).toBe(true);
    expect(differs(draft({ rpe: 8, reps: '6' }), done, 'weight')).toBe(true);
    expect(differs(draft({ rpe: 8, unit: 'lb' }), done, 'weight')).toBe(true);
  });
});

describe('changing the unit', () => {
  it('converts kilograms and pounds onto plates of the new unit', () => {
    expect(inUnit(draft(), 'lb', 5)).toMatchObject({ amount: '220', unit: 'lb' });
    expect(inUnit(draft({ amount: '225', unit: 'lb' }), 'kg', 2.5)).toMatchObject({
      amount: '102.5',
      unit: 'kg',
    });
  });

  it('keeps the number of a pin setting, which is no weight', () => {
    expect(inUnit(draft({ amount: '7' }), 'pins', 1)).toMatchObject({ amount: '7', unit: 'pins' });
  });

  it('keeps an empty figure empty', () => {
    expect(inUnit(draft({ amount: '' }), 'lb', 5)).toMatchObject({ amount: '', unit: 'lb' });
  });
});

describe('the keypad', () => {
  const type = (keys: string, from = '') =>
    [...keys].reduce(
      (text, key, i) => press(text, key as Parameters<typeof press>[1], i === 0),
      from,
    );

  it('replaces the figure with the first key, then adds to it', () => {
    expect(type('102.5', '135')).toBe('102.5');
  });

  it('starts a decimal at nought and takes one point', () => {
    expect(type('.5')).toBe('0.5');
    expect(type('1.2.5')).toBe('1.25');
  });

  it('deletes one figure, or the whole of one just tapped', () => {
    expect(press('102', 'delete', false)).toBe('10');
    expect(press('102', 'delete', true)).toBe('');
  });

  it('writes no leading nought and stops at a sane length', () => {
    expect(type('05')).toBe('5');
    expect(type('123456789')).toBe('123456');
  });
});

it('writes a figure as the rows do', () => {
  expect(amountText(92.5, 'weight')).toBe('92.5');
  expect(amountText(45, 'time')).toBe('45');
  expect(amountText(90, 'time')).toBe('1:30');
});
