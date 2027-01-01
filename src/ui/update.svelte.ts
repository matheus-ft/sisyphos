import { registerSW } from 'virtual:pwa-register';
import { CHECK_EVERY_MS, onTakeover } from './update';

/**
 * The app's updates. The service worker installs a new version in the
 * background and then waits: it takes over only when the lifter taps Reload,
 * which the shell offers outside a session (update.ts decides when). A fresh
 * launch uses the waiting version anyway.
 */
class Update {
  /** A new version is installed and waiting. */
  waiting = $state(false);
  #apply: ((reload?: boolean) => Promise<void>) | null = null;
  #tapped = false;
  /** The new version already took over, in another tab; this tab only has to reload. */
  #tookOver = false;

  /**
   * Registers the service worker; a no-op where the browser has none.
   * `inSession` says whether this tab holds a live session.
   */
  start = (inSession: () => boolean): void => {
    if (this.#apply) return;
    this.#apply = registerSW({
      onNeedRefresh: () => (this.waiting = true),
      // Without this the library reloads every tab on takeover, a session's included.
      onNeedReload: () => {
        const gate = {
          tapped: this.#tapped,
          inSession: inSession(),
          hidden: document.visibilityState === 'hidden',
        };
        if (onTakeover(gate) === 'reload') {
          location.reload();
        } else {
          // Offered again once the session ends, as any update is.
          this.#tookOver = true;
          this.waiting = true;
        }
      },
      // A phone app can stay open for days, asleep for most of them: timers stop with it,
      // so it looks for a new version as it comes back on screen.
      onRegisteredSW: (_url, registration) => {
        if (!registration) return;
        let looked = Date.now();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return;
          if (Date.now() - looked < CHECK_EVERY_MS) return;
          looked = Date.now();
          // Offline, or GitHub unreachable: the next time will do.
          registration.update().catch(() => {});
        });
      },
    });
  };

  /** Switches to the waiting version and reloads. */
  reload = (): void => {
    if (this.#tookOver) {
      location.reload();
      return;
    }
    this.#tapped = true;
    void this.#apply?.(true);
  };
}

export const update = new Update();
