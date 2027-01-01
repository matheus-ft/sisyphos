/* eslint-disable svelte/prefer-svelte-reactivity -- the desk is replaced whole at each change, and that is what is watched */
import type { Id, LoadUnit } from '../../model';
import {
  DESK_KEY,
  deskKey,
  EMPTY_DESK,
  parseDesk,
  serializeDesk,
  type DeskState,
  type Draft,
} from './desk';

/** One session's desk (desk.ts), kept in localStorage as it changes. */
export class Desk {
  #state = $state.raw<DeskState>(EMPTY_DESK);

  constructor(readonly sessionId: Id) {
    try {
      this.#state = parseDesk(localStorage.getItem(deskKey(sessionId)));
    } catch {
      // Storage can be blocked: the desk then lasts as long as the screen.
    }
  }

  draft = (setId: Id): Draft | null => this.#state.drafts.get(setId) ?? null;
  unit = (exerciseId: Id): LoadUnit | null => this.#state.units.get(exerciseId) ?? null;
  hidesWarmups = (instanceId: Id): boolean => this.#state.noWarmups.has(instanceId);

  setDraft = (setId: Id, draft: Draft | null): void => {
    const drafts = new Map(this.#state.drafts);
    if (draft) drafts.set(setId, draft);
    else if (!drafts.delete(setId)) return;
    this.#keep({ ...this.#state, drafts });
  };

  pickUnit = (exerciseId: Id, unit: LoadUnit): void => {
    this.#keep({ ...this.#state, units: new Map(this.#state.units).set(exerciseId, unit) });
  };

  hideWarmups = (instanceId: Id, hidden: boolean): void => {
    const noWarmups = new Set(this.#state.noWarmups);
    if (hidden) noWarmups.add(instanceId);
    else noWarmups.delete(instanceId);
    this.#keep({ ...this.#state, noWarmups });
  };

  #keep(state: DeskState): void {
    this.#state = state;
    try {
      const text = serializeDesk(state);
      if (text === null) localStorage.removeItem(deskKey(this.sessionId));
      else localStorage.setItem(deskKey(this.sessionId), text);
    } catch {
      // As above.
    }
  }
}

/** Forgets the desks of sessions other than these: finished, or deleted. */
export function clearDesks(keep: readonly Id[]): void {
  const kept = new Set(keep.map(deskKey));
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(DESK_KEY) && !kept.has(key)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing kept, nothing to forget.
  }
}
