import type { ExerciseInstance, Session } from '../../model';

/**
 * Taking back one change to a session's exercises, from a toast that may be
 * tapped after the lifter has done more. `before` and `after` are the session
 * either side of the change; whatever differs from `after` by now was done
 * since, and stays.
 */
export function undoChange(now: Session, before: Session, after: Session): Session {
  return { ...now, exercises: merge(now.exercises, before.exercises, after.exercises, exercise) };
}

function exercise(
  now: ExerciseInstance,
  before: ExerciseInstance,
  after: ExerciseInstance,
): ExerciseInstance {
  const field = <K extends keyof ExerciseInstance>(key: K) =>
    same(now[key], after[key]) ? before[key] : now[key];
  return {
    ...now,
    rest_s: field('rest_s'),
    notes: field('notes'),
    prescribed: merge(now.prescribed, before.prescribed, after.prescribed),
    performed: merge(now.performed, before.performed, after.performed),
  };
}

/**
 * A list as it is now, less the change: what it added goes, unless used since,
 * what it removed or moved goes back to its place (`backInPlace`), and the rest
 * stays where it stands. An item changed since is kept as it is, or merged by
 * `inner`; one removed since stays removed.
 */
function merge<T extends { id: string }>(
  now: readonly T[],
  before: readonly T[],
  after: readonly T[],
  inner?: (now: T, before: T, after: T) => T,
): T[] {
  const [current, was, changed] = [byId(now), byId(before), byId(after)];
  const kept = now.flatMap((mine) => {
    const [old, base] = [was.get(mine.id), changed.get(mine.id)];
    if (!old) return same(mine, base) ? [] : [mine];
    if (!base || same(mine, base)) return [old];
    return [inner ? inner(mine, old, base) : mine];
  });
  const removed = before.filter((x) => !changed.has(x.id) && !current.has(x.id));
  return backInPlace(kept, before, after, removed);
}

interface Named {
  id: string;
}

/**
 * `now` with what was moved between `before` and `after` moved back, and
 * `removed` in it again: first if it stood first, else after the item above it
 * (or, with none left above, before the one below), wherever that is by now. Nothing else changes place.
 */
export function backInPlace<T extends Named>(
  now: readonly T[],
  before: readonly Named[],
  after: readonly Named[],
  removed: readonly T[] = [],
): T[] {
  const stayed = new Set(
    inOrder(before, after, (a, b) => a.id === b.id).map(([i]) => before[i].id),
  );
  const [was, changed] = [byId(before), byId(after)];
  const moved = (x: T) => was.has(x.id) && changed.has(x.id) && !stayed.has(x.id);
  const waiting = byId([...removed, ...now.filter(moved)]);
  const out = now.filter((x) => !waiting.has(x.id));
  before.forEach(({ id }, i) => {
    const item = waiting.get(id);
    if (!item) return;
    const place = (x: Named) => out.findIndex((o) => o.id === x.id);
    const above = before.slice(0, i).findLast((x) => place(x) >= 0);
    const below = before.slice(i + 1).find((x) => place(x) >= 0);
    const at = above ? place(above) + 1 : i > 0 && below ? place(below) : i > 0 ? out.length : 0;
    out.splice(at, 0, item);
  });
  return out;
}

/** The most pairs of equal items that stand in the same order in both lists, as their places. */
export function inOrder<A, B>(
  a: readonly A[],
  b: readonly B[],
  equal: (a: A, b: B) => boolean,
): [number, number][] {
  // best[i][j]: how many pairs a from i and b from j can make.
  const best = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i][j] = equal(a[i], b[j])
        ? best[i + 1][j + 1] + 1
        : Math.max(best[i + 1][j], best[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (equal(a[i], b[j])) pairs.push([i++, j++]);
    else if (best[i + 1][j] >= best[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

const byId = <T extends { id: string }>(list: readonly T[]) => new Map(list.map((x) => [x.id, x]));

/** Equal as data: a session read back from storage is another object with the same content. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => same(x[k], y[k]));
}
