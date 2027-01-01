import { flushSync } from 'svelte';

/**
 * Going from one screen to another, moved as iOS moves it: a screen opened
 * from another slides in over it, back slides it off, and a session rises and
 * sinks like a sheet. The browser pictures the screen before and after
 * (`document.startViewTransition`); app.css says how each kind moves, keyed on
 * `data-nav`. Where the browser cannot, or the lifter asked for less motion,
 * the screen just changes.
 */
export type Nav = 'push' | 'pop' | 'present' | 'dismiss' | 'none';

let running: ViewTransition | null = null;

/** Runs `change`, which must put the next screen up synchronously, moved as `kind` says. */
export function moved(kind: Nav, change: () => void): void {
  const still =
    kind === 'none' ||
    typeof document.startViewTransition !== 'function' ||
    document.visibilityState === 'hidden' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A change made while another is still sliding ends that slide where it was going.
  running?.skipTransition();
  if (still) {
    change();
    flushSync();
    return;
  }
  const root = document.documentElement;
  root.dataset.nav = kind;
  const mine = document.startViewTransition(() => {
    change();
    flushSync();
  });
  running = mine;
  // Skipped (another change, the app put away): the screen has changed all the same.
  mine.ready.catch(() => {});
  mine.finished
    .catch(() => {})
    .finally(() => {
      if (running !== mine) return;
      running = null;
      delete root.dataset.nav;
    });
}
