/**
 * When the app may tell the lifter a new version is waiting. A session is never
 * interrupted: the notice waits for it to end, and a fresh launch picks the
 * new version up without asking.
 */
export interface UpdateGate {
  /** The service worker has a newer version installed and waiting. */
  waiting: boolean;
  /** A session is started and not finished. */
  inSession: boolean;
  /** Something fuller is on screen (setup, the new-exercise form). */
  takeover?: boolean;
}

export function showUpdateNotice({ waiting, inSession, takeover = false }: UpdateGate): boolean {
  return waiting && !inSession && !takeover;
}

/**
 * What this tab does when a new service worker takes over. The library reloads
 * every open tab at that moment, whichever one the lifter tapped Reload in, so
 * a tab must decide for itself: only the one that asked, or one out of sight
 * with nothing live in it, reloads now. One on screen may hold a half-filled
 * form, so it offers the reload instead.
 */
export function onTakeover({
  tapped,
  inSession,
  hidden,
}: {
  tapped: boolean;
  inSession: boolean;
  hidden: boolean;
}): 'reload' | 'wait' {
  return tapped || (hidden && !inSession) ? 'reload' : 'wait';
}

/** The least time between two looks for a new version, by an app that stays open for days. */
export const CHECK_EVERY_MS = 60 * 60 * 1000;
