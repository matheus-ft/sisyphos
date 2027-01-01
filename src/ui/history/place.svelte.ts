import type { Id } from '../../model';

/** How many weeks History draws at first, and adds each time the end comes near. */
export const WEEKS_STEP = 10;
/** The same for the visits of one exercise. */
export const VISITS_STEP = 16;

export type HistoryView = 'list' | 'month';

const VIEW_KEY = 'sisyphos.history.view';
const FILTER_KEY = 'sisyphos.history.filter';

/** Storage may be refused; the choices then last until the app is reloaded. */
function recall(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // As above.
  }
}

/**
 * Where the lifter was in History, kept outside its screens so that coming back
 * from a session finds the same list, as long, and the same month. The app
 * restores the scroll itself, which only lands if the rows are there already.
 */
export const place = $state<{
  view: HistoryView;
  /** The exercise the sessions are filtered by. */
  exerciseId: Id | null;
  weeks: number;
  /** The month on the calendar; null for this one. */
  month: { year: number; month: number } | null;
  /** How many visits of the exercise last looked at are drawn. */
  visits: { exerciseId: Id | null; count: number };
}>({
  view: recall(VIEW_KEY) === 'month' ? 'month' : 'list',
  exerciseId: recall(FILTER_KEY),
  weeks: WEEKS_STEP,
  month: null,
  visits: { exerciseId: null, count: VISITS_STEP },
});

// The app reloads itself to update and after being put away for long, and should
// come back to what was being looked at: these two are written down as well.

export function showView(view: HistoryView): void {
  place.view = view;
  remember(VIEW_KEY, view);
}

export function filterBy(exerciseId: Id | null): void {
  place.exerciseId = exerciseId;
  place.weeks = WEEKS_STEP;
  remember(FILTER_KEY, exerciseId);
}
