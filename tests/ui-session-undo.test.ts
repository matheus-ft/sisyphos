import { describe, expect, it } from 'vitest';
import type { Session } from '../src/model';
import {
  addExercise,
  addSet,
  editSet,
  moveSet,
  removeExercise,
  removeSet,
  setExerciseNotes,
  setRest,
  skipSet,
} from '../src/ui/session';
import { undoChange } from '../src/ui/session/undo';
import { byId, ids, sessionOn, withSets } from './ui-fixtures';

const squat = byId('low_bar_squat');
const bench = byId('bench');

/** Two squat sets done and one to go, then a bench set to go. */
function lifting(): Session {
  const newId = ids();
  let s = withSets(
    sessionOn(4),
    squat,
    [
      { amount: 140, reps: 5, rpe: 8 },
      { amount: 140, reps: 5, rpe: 8.5 },
    ],
    newId,
  );
  s = addSet(s, s.exercises[0].id, newId);
  return addExercise(s, bench, newId);
}
const log = (s: Session, e: number, i: number) =>
  editSet(
    s,
    s.exercises[e].id,
    s.exercises[e].performed[i].id,
    { amount: 100, reps: 5, rpe: 9 },
    'weight',
    'kg',
  );

describe('undoing a change to a session', () => {
  it('puts back a set removed, in its place', () => {
    const before = lifting();
    const [e] = before.exercises;
    const after = removeSet(before, e.id, e.performed[0].id);
    expect(undoChange(after, before, after)).toEqual(before);
  });

  it('keeps a set logged since: the undo takes back only its own change', () => {
    const before = lifting();
    const [e] = before.exercises;
    const after = removeSet(before, e.id, e.performed[0].id);
    const since = log(after, 0, 1);
    const undone = undoChange(since, before, after);
    expect(undone.exercises[0].performed).toHaveLength(3);
    expect(undone.exercises[0].performed[0]).toEqual(e.performed[0]);
    expect(undone.exercises[0].performed[2]).toMatchObject({ state: 'done', rpe: 9 });
  });

  it('puts back a removed exercise and keeps one added since', () => {
    const before = lifting();
    const after = removeExercise(before, before.exercises[0].id);
    const since = addExercise(after, squat, ids('new'));
    const undone = undoChange(since, before, after);
    expect(undone.exercises.map((x) => x.exercise_id)).toEqual([
      'low_bar_squat',
      'bench',
      'low_bar_squat',
    ]);
  });

  it('takes away what the change added, unless it was used since', () => {
    const before = lifting();
    const after = addSet(before, before.exercises[1].id, ids('added'));
    expect(undoChange(after, before, after)).toEqual(before);
    const since = log(after, 1, 1);
    expect(undoChange(since, before, after).exercises[1].performed).toHaveLength(2);
  });

  it('undoes a skip and leaves a note and a rest changed since', () => {
    const before = lifting();
    const [e] = before.exercises;
    const after = skipSet(before, e.id, e.performed[2].id, true);
    const since = setRest(setExerciseNotes(after, e.id, 'left knee'), e.id, 240);
    const undone = undoChange(since, before, after);
    expect(undone.exercises[0].performed[2].state).toBe('pending');
    expect(undone.exercises[0]).toMatchObject({ notes: 'left knee', rest_s: 240 });
  });

  it('puts a moved set back in order, and does not bring back one removed since', () => {
    const before = lifting();
    const [e] = before.exercises;
    const after = moveSet(before, e.id, e.performed[0].id, 1);
    expect(undoChange(after, before, after)).toEqual(before);
    const since = removeSet(after, e.id, e.performed[1].id);
    expect(undoChange(since, before, after).exercises[0].performed.map((s) => s.id)).toEqual([
      e.performed[0].id,
      e.performed[2].id,
    ]);
  });

  it('works on a session read back from storage meanwhile', () => {
    const before = lifting();
    const [e] = before.exercises;
    const after = removeSet(before, e.id, e.performed[1].id);
    const reread = JSON.parse(JSON.stringify(after)) as Session;
    expect(undoChange(reread, before, after)).toEqual(before);
  });
});
