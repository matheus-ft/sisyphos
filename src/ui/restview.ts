import { restClock } from './rest';

/**
 * What the rest takeover shows at a moment, and whether the bell rings. The
 * numbers come from `rest.ts`; this turns them into the screen's words.
 */

/** "1:13", or "1:05:00" past the hour, for a count-up left running. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const sec = String(s % 60).padStart(2, '0');
  if (s < 3600) return `${Math.floor(s / 60)}:${sec}`;
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${sec}`;
}

export interface RestFace {
  over: boolean;
  /** The big clock, without the overtime plus, which is set apart. */
  clock: string;
  /** Count-up past the target: draw the "+" before the clock. */
  plus: boolean;
  /** How much of the rest has passed, 0 to 1. */
  fraction: number;
  /** The clock reads in words for a screen reader. */
  spoken: string;
  /** A clock of five characters or more ("10:00") steps down a size to fit. */
  long: boolean;
}

function spokenTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const parts = [
    m > 0 ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : '',
    `${s} ${s === 1 ? 'second' : 'seconds'}`,
  ];
  return parts.filter(Boolean).join(' ');
}

/** The takeover at `now`. */
export function restFace(startedAt: number, targetS: number, now: number): RestFace {
  const c = restClock(startedAt, targetS, now);
  const clock = clockText(c.over ? c.overtimeS : c.remainingS);
  return {
    over: c.over,
    clock,
    plus: c.over,
    fraction: c.fraction,
    spoken: c.over ? `${spokenTime(c.overtimeS)} over` : `${spokenTime(c.remainingS)} left`,
    long: clock.length >= 5,
  };
}

export interface BellState {
  /** Whether the count has already been past zero, so it rings once per crossing. */
  rung: boolean;
}

/**
 * Rings the bell once as the count crosses zero while the app is in view. A
 * rest opened, or an app returned to, after the deadline shows the overtime
 * without a bell, since the moment it marks is already gone; so does the app
 * hidden at zero. Moving the target out again (+15 s) re-arms it.
 */
export function bellStep(
  state: BellState,
  face: Pick<RestFace, 'over'>,
  overtimeMs: number,
  visible: boolean,
  chime: boolean,
): { state: BellState; ring: boolean } {
  if (!face.over) return { state: { rung: false }, ring: false };
  if (state.rung) return { state, ring: false };
  // Ticks come four times a second; a crossing seen later than this was slept through.
  const fresh = overtimeMs >= 0 && overtimeMs < BELL_WINDOW_MS;
  return { state: { rung: true }, ring: chime && visible && fresh };
}

export const BELL_WINDOW_MS = 1500;

/**
 * The bell for a rest at `now`, as live.svelte.ts polls it: the takeover may be
 * closed, and a rest picked up again after a reload never had one up.
 */
export function bellAt(
  state: BellState,
  rest: { startedAt: number; targetS: number },
  now: number,
  visible: boolean,
  chime: boolean,
): { state: BellState; ring: boolean } {
  const face = { over: restClock(rest.startedAt, rest.targetS, now).over };
  const overtimeMs = now - (rest.startedAt + rest.targetS * 1000);
  return bellStep(state, face, overtimeMs, visible, chime);
}
