import type { Id } from '../model';
import { app } from './app.svelte';
import { restBell, screenAwake } from './device';
import { openLayer } from './layers';
import { adjustRest, parseRest, REST_STORAGE_KEY, serializeRest, type RestState } from './rest';
import { bellAt, type BellState } from './restview';
import {
  restFresh,
  restKey,
  restNextSet,
  restReadout,
  sameRest,
  targetOf,
  type RestReadout,
} from './session/flow';
import { firstPending } from './session/cards';
import { isLive, setRest } from './session';

/**
 * What goes on while a session is lifted, wherever in the app the lifter is:
 * the rest, its bell, the screen kept on, and the clock they all read. The
 * session's own screen, the bar over the tabs and the rest takeover show the
 * same state; the shell runs `watch` once.
 *
 * The rest is kept on the phone and never in the log. It outlives the app: iOS
 * ends a home-screen app it needs the memory of, often while the lifter changes
 * the music, and the count goes on when they come back.
 */

/** What the set that started the rest was, and how to take it back. */
export interface RestedSet {
  message: string;
  strong: string;
  undo: () => void;
}

class Live {
  /** Moves while something counts: four times a second in a rest, else every few seconds. */
  now = $state(Date.now());
  rest = $state.raw<RestState | null>(null);
  /** The set the rest followed, while this launch remembers it. */
  rested = $state.raw<RestedSet | null>(null);
  /** The takeover is up. */
  open = $state(false);

  /** The session being lifted now: started, not finished, and not one logged after the fact. */
  session = $derived(app.running && isLive(app.running) ? app.running : null);

  /** The exercise the rest follows. */
  instance = $derived.by(() => {
    const { rest, session } = this;
    return rest && session
      ? (session.exercises.find((e) => e.id === rest.instanceId) ?? null)
      : null;
  });

  /** The exercise's target now, so −15 and +15 reach the clock at once. */
  target = $derived.by(() => {
    const at = this.instance;
    if (!at) return null;
    return targetOf(
      at,
      app.library.find((e) => e.id === at.exercise_id),
    );
  });

  /** The rest as a readout; null when none runs. */
  reading: RestReadout | null = $derived(
    this.rest && this.target !== null
      ? restReadout(this.rest.startedAt, this.target, this.now)
      : null,
  );

  /** The set that comes next: after the rest's set, or the first still to do. */
  next = $derived.by(() => {
    const { rest, session } = this;
    if (!session) return null;
    const after = rest ? restNextSet(session, rest) : null;
    return after ?? firstPending(session);
  });

  /** Runs the clock, the bell and the wake lock. Called once, while the shell is made. */
  watch = (): void => {
    const sessionId = $derived(this.session?.id ?? null);

    // Here and not in the takeover, which is still sliding for a moment after it closed.
    $effect(() => {
      if (this.open) return openLayer(() => (this.open = false));
    });

    // The rest a reload or a relaunch left counting.
    $effect(() => {
      const id = sessionId;
      this.rest = id ? keptRest(id) : null;
      this.rested = null;
      this.open = false;
    });

    $effect(() => {
      if (!sessionId) return;
      const tick = () => (this.now = Date.now());
      tick();
      const timer = setInterval(tick, this.rest ? 250 : 5_000);
      // iOS suspends a backgrounded app: timers stop, and the first thing back is one of these.
      document.addEventListener('visibilitychange', tick);
      window.addEventListener('pageshow', tick);
      return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', tick);
        window.removeEventListener('pageshow', tick);
      };
    });

    // One bell for the whole app, so it rings on any tab and never twice.
    let bell: BellState = { rung: false };
    $effect(() => {
      const { rest, target, now } = this;
      if (!rest || target === null) {
        bell = { rung: false };
        return;
      }
      const visible = document.visibilityState === 'visible';
      const at = { startedAt: rest.startedAt, targetS: target };
      const step = bellAt(bell, at, now, visible, app.prefs.chime);
      bell = step.state;
      if (step.ring) restBell().play();
    });

    const wake = screenAwake();
    $effect(() => wake.set(sessionId !== null && app.prefs.keepAwake));
    $effect(() => () => wake.dispose());
  };

  start = (rest: RestState, rested: RestedSet | null): void => {
    const session = this.session;
    if (!session) return;
    this.now = Date.now();
    this.rest = rest;
    this.rested = rested;
    this.open = true;
    keep(session.id, rest);
  };

  /** Says the set the rest followed is saved, once it is; nothing if that rest is over. */
  confirm = (rest: RestState, rested: RestedSet): void => {
    if (sameRest(this.rest, rest)) this.rested = rested;
  };

  /** Ends the rest; with `only`, just that one, leaving a later rest running. */
  end = (only?: RestState): void => {
    if (only && !sameRest(this.rest, only)) return;
    if (this.session) keep(this.session.id, null);
    this.rest = null;
    this.rested = null;
    this.open = false;
  };

  /** Moves the target rest of the exercise, for the rest of the session. */
  adjust = (deltaS: number): void => {
    const { session, instance, target } = this;
    if (!session || !instance || target === null) return;
    void app.save(setRest(session, instance.id, adjustRest(target, deltaS)));
  };
}

export const live = new Live();

function keptRest(sessionId: Id): RestState | null {
  const fresh = (key: string): RestState | null => {
    const kept = parseRest(localStorage.getItem(key));
    return kept && restFresh(kept, Date.now()) ? kept : null;
  };
  try {
    // By age and not by session: another one may be under way too, its own rest still counting.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(REST_STORAGE_KEY) && !fresh(key)) localStorage.removeItem(key);
    }
    return fresh(restKey(sessionId));
  } catch {
    return null;
  }
}

function keep(sessionId: Id, rest: RestState | null): void {
  try {
    if (rest) localStorage.setItem(restKey(sessionId), serializeRest(rest));
    else localStorage.removeItem(restKey(sessionId));
  } catch {
    // Storage can be blocked: the rest still counts, and only a reload forgets it.
  }
}
