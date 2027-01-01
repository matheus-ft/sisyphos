import type { Look, Prefs, Theme } from './prefs';

/**
 * Putting the appearance choices on the page, where src/app.css reads them off
 * <html>: `data-theme`, absent with System, when the phone's setting decides;
 * and `data-look`, absent for the vase, whose colours are the defaults.
 *
 * The choices are saved in the device's settings (IndexedDB), which cannot be
 * read before the first paint, so they are mirrored into localStorage and the
 * script in index.html reads them there, synchronously. Keep the keys and that
 * script in step.
 */

export const THEME_KEY = 'sisyphos.theme';
export const LOOK_KEY = 'sisyphos.look';

/** The page's ground (--ground in src/app.css) by look and mode, for the browser's own chrome. */
export const GROUNDS: Record<Look, { light: string; dark: string }> = {
  vase: { light: '#efefed', dark: '#0c0907' },
  fresco: { light: '#f3e6cf', dark: '#0c1824' },
};

/** The choices as index.html's script put them on the page: what the app opens with, until the settings are read. */
export function paintedPrefs(): { theme?: string; look?: string } {
  if (typeof document === 'undefined') return {};
  const { theme, look } = document.documentElement.dataset;
  return { theme, look };
}

/** Sets an attribute of <html> and its mirror; null is the default, which neither holds. */
function put(attribute: string, key: string, value: string | null): void {
  const root = document.documentElement;
  if (value === null) root.removeAttribute(attribute);
  else root.setAttribute(attribute, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked: the choice is still in the settings, and a launch may flash.
  }
}

/** Applies a theme and a look: the attributes, their mirror and the browser chrome's colour. */
export function applyTheme({ theme, look }: Pick<Prefs, 'theme' | 'look'>): void {
  put('data-theme', THEME_KEY, theme === 'system' ? null : theme);
  put('data-look', LOOK_KEY, look === 'vase' ? null : look);

  // With a mode chosen, both tags of index.html say its colour whatever the phone is set to.
  const mode = (own: Exclude<Theme, 'system'>) => (theme === 'system' ? own : theme);
  for (const tag of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    tag.content = GROUNDS[look][mode(tag.media.includes('dark') ? 'dark' : 'light')];
  }
}
