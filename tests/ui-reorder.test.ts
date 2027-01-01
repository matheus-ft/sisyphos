import { describe, expect, it } from 'vitest';
import type { Session } from '../src/model';
import { edgeSpeed, placeAt, shifts, tethered, type Box } from '../src/ui/kit/reorder';
import {
  addExercise,
  addSet,
  duplicateSet,
  move,
  moveExercise,
  moveSet,
  removeExercise,
  removeSet,
  setExerciseNotes,
} from '../src/ui/session';
import { undoChange } from '../src/ui/session/undo';
import {
  addTarget,
  addTemplateExercise,
  editTarget,
  moveTargetRow,
  moveTemplateExercise,
  newTemplate,
  removeTemplateExercise,
  rename,
  rowAfterMove,
  setTargetRow,
  setTemplateRest,
  targetAmount,
  targetRows,
  undoTemplateChange,
} from '../src/ui/template';
import { byId, ids, sessionOn } from './ui-fixtures';

/** Boxes of these heights down a list, `gap` apart, from 100. */
function stack(heights: number[], gap = 0): Box[] {
  let top = 100;
  return heights.map((height) => {
    const box = { top, height };
    top += height + gap;
    return box;
  });
}

describe('where a carried item would go', () => {
  const rows = stack([50, 50, 50, 50]);

  it('keeps its place until it is half over a neighbour', () => {
    expect(placeAt(rows, 1, 150)).toBe(1);
    expect(placeAt(rows, 1, 174)).toBe(1);
    expect(placeAt(rows, 1, 176)).toBe(2);
    expect(placeAt(rows, 1, 126)).toBe(1);
    expect(placeAt(rows, 1, 124)).toBe(0);
  });

  it('goes as far as it is carried, and no further than the ends', () => {
    expect(placeAt(rows, 0, 900)).toBe(3);
    expect(placeAt(rows, 3, -900)).toBe(0);
  });

  it('passes a tall item once half over it', () => {
    const mixed = stack([50, 200]);
    expect(placeAt(mixed, 0, 199)).toBe(0);
    expect(placeAt(mixed, 0, 201)).toBe(1);
  });
});

describe('the gap the others open', () => {
  it('slides those passed by the size of what passed them, and shows where it lands', () => {
    expect(shifts(stack([50, 60, 70], 8), 0, 2)).toEqual([146, -58, -58]);
    expect(shifts(stack([50, 60, 70], 8), 2, 0)).toEqual([78, 78, -126]);
  });

  it('moves nothing for an item in its own place', () => {
    expect(shifts(stack([50, 60, 70], 8), 1, 1)).toEqual([0, 0, 0]);
  });
});

describe('scrolling near an edge', () => {
  it('stands still in the middle and is faster the closer', () => {
    expect(edgeSpeed(400, 50, 800)).toBe(0);
    expect(edgeSpeed(780, 50, 800)).toBeGreaterThan(edgeSpeed(750, 50, 800));
    expect(edgeSpeed(750, 50, 800)).toBeGreaterThan(0);
    expect(edgeSpeed(60, 50, 800)).toBeLessThan(0);
  });

  it('does not run away past the edge, nor where nothing is in sight', () => {
    expect(edgeSpeed(5000, 50, 800)).toBe(edgeSpeed(800, 50, 800));
    expect(edgeSpeed(100, 200, 200)).toBe(0);
  });
});

it('a carried item gives way less and less past the end of its list', () => {
  expect(tethered(150, 100, 300)).toBe(150);
  expect(tethered(340, 100, 300)).toBeGreaterThan(300);
  expect(tethered(5000, 100, 300)).toBeLessThan(340);
  expect(tethered(-5000, 100, 300)).toBeGreaterThan(60);
});

const [squat, bench, dips, plank] = ['low_bar_squat', 'bench', 'dips', 'plank'].map(byId);

describe('undoing a move in a session, with more done since', () => {
  const three = () => {
    const newId = ids();
    return [squat, bench, dips].reduce((s, e) => addExercise(s, e, newId), sessionOn(4));
  };
  const names = (s: Session) => s.exercises.map((e) => e.exercise_id);

  it('puts back only the exercise that was moved', () => {
    const before = three();
    const [a, , c] = before.exercises;
    const after = moveExercise(before, a.id, 2);
    expect(undoChange(after, before, after)).toEqual(before);
    // Since: another moved from the menu, one added, a note.
    let now = addExercise(moveExercise(after, c.id, -1), plank, ids('new'));
    now = setExerciseNotes(now, a.id, 'left knee');
    const undone = undoChange(now, before, after);
    expect(names(undone)).toEqual(['low_bar_squat', 'dips', 'bench', 'plank']);
    expect(undone.exercises[0].notes).toBe('left knee');
  });

  it('leaves alone an exercise removed since', () => {
    const before = three();
    const after = moveExercise(before, before.exercises[0].id, 1);
    const now = removeExercise(after, before.exercises[0].id);
    expect(names(undoChange(now, before, after))).toEqual(['bench', 'dips']);
  });

  it('puts a set back among sets copied and removed since', () => {
    const newId = ids();
    let before = addExercise(sessionOn(4), squat, newId);
    const e = before.exercises[0].id;
    for (let i = 0; i < 3; i++) before = addSet(before, e, newId);
    const [a, b, c, d] = before.exercises[0].performed.map((s) => s.id);
    const after = moveSet(before, e, d, -3);
    const now = duplicateSet(removeSet(after, e, b), e, a, ids('copy'));
    expect(undoChange(now, before, after).exercises[0].performed.map((s) => s.id)).toEqual([
      a,
      'copy1',
      c,
      d,
    ]);
  });
});

describe('undoing a move in a template, with more done since', () => {
  const blank = newTemplate({ id: 't', name: 'Squat day', at: new Date(2026, 9, 4) });
  const three = [squat, bench, dips].reduce(addTemplateExercise, blank);
  const names = (t: typeof blank | null) => t?.exercises.map((e) => e.exercise_id);

  it('puts an exercise back and keeps its new rest, targets and name', () => {
    const after = moveTemplateExercise(three, 0, 2);
    expect(undoTemplateChange(after, three, after)).toEqual(three);
    let now = rename(setTemplateRest(after, 2, 240), 'Heavy');
    now = addTemplateExercise(editTarget(now, 0, 0, { reps: 5 }, 'weight'), plank);
    const back = undoTemplateChange(now, three, after);
    expect(names(back)).toEqual(['low_bar_squat', 'bench', 'dips', 'plank']);
    expect(back?.name).toBe('Heavy');
    expect(back?.exercises[0].rest_s).toBe(240);
    expect(back?.exercises[1].prescribed[0].reps).toEqual([5, 5]);
  });

  it('keeps another move made since', () => {
    const after = moveTemplateExercise(three, 0, 2);
    const now = moveTemplateExercise(after, 1, -1);
    expect(names(undoTemplateChange(now, three, after))).toEqual([
      'low_bar_squat',
      'dips',
      'bench',
    ]);
  });

  it('says so when the exercise is gone', () => {
    const after = moveTemplateExercise(three, 0, 2);
    expect(undoTemplateChange(removeTemplateExercise(after, 2), three, after)).toBeNull();
  });

  /** Kilograms of one squat's sets, in order. */
  const squats = (...kg: number[]) =>
    kg.reduce(
      (t, amount, i) =>
        editTarget(i ? addTarget(t, 0, 'weight') : t, 0, i, { amount, reps: 5 }, 'weight'),
      addTemplateExercise(blank, squat),
    );
  const kilos = (t: typeof blank | null) => t?.exercises.at(-1)!.prescribed.map(targetAmount);

  it('puts a row of targets back, whole', () => {
    const before = squats(100, 120, 120, 140);
    const after = moveTargetRow(before, 0, 1, 1);
    expect(kilos(after)).toEqual([100, 140, 120, 120]);
    expect(undoTemplateChange(after, before, after)).toEqual(before);
  });

  it('keeps targets changed since, the moved ones too, and an exercise moved since', () => {
    const before = squats(100, 120, 140);
    const after = moveTargetRow(before, 0, 2, -2);
    let now = editTarget(after, 0, 1, { amount: 105 }, 'weight');
    expect(kilos(undoTemplateChange(now, before, after))).toEqual([105, 120, 140]);
    now = setTargetRow(now, 0, { at: 0, sets: 1 }, squats(150).exercises[0].prescribed[0], 2);
    expect(kilos(now)).toEqual([150, 150, 105, 120]);
    now = moveTemplateExercise(addTemplateExercise(now, bench), 0, 1);
    expect(kilos(undoTemplateChange(now, before, after))).toEqual([105, 120, 150, 150]);
  });

  it('does not take new targets for a move', () => {
    const before = squats(100, 100);
    const after = editTarget(before, 0, 1, { amount: 120 }, 'weight');
    const now = editTarget(after, 0, 1, { amount: 130 }, 'weight');
    expect(undoTemplateChange(now, before, after)).toBeNull();
  });

  it('finds the row moved sets are in, joined to sets that ask the same', () => {
    const { prescribed } = squats(100, 120, 100, 140, 160).exercises[0];
    // 120 past the second 100: the two rows of 100 are one now.
    expect(rowAfterMove(prescribed, 1, 1)).toBe(1);
    // The first 100 past 120 joins the second.
    expect(rowAfterMove(prescribed, 0, 1)).toBe(1);
    const rows = targetRows(prescribed);
    expect(rowAfterMove(prescribed, 4, -4)).toBe(move(rows, 4, -4).indexOf(rows[4]));
  });
});
