import { Log } from '../storage/log';
import { shippedExercises } from '../storage/app';
import { DB_NAME, IndexedDbStore, LOG_DB } from '../storage/store/indexeddb';
import { localDate } from '../ui/session';
import { demoLog } from './log';

/** The day the demo was last filled for. */
const FILLED = 'sisyphos.demo';
/** The app's own note that its greeting was put off (app.svelte.ts). */
const SKIPPED = 'sisyphos.setup-skipped';

/**
 * Fills this browser with a made-up log before the app opens it. `npm run demo`
 * only: no other build contains this folder (main.ts).
 *
 * What is changed in the demo stays until the day is over, since the log is dated
 * around today. `?reset` starts it over at once, and `?empty` shows a first launch.
 */
export async function prepareDemo(): Promise<void> {
  // The app itself was used at this address: starting over would clear its drafts and settings.
  if ((await indexedDB.databases()).some((db) => db.name === LOG_DB)) return refuse();
  stayHome();
  shimInsecureContext();

  const asked = new URLSearchParams(location.search);
  const now = new Date();
  const today = localDate(now);
  const empty = asked.has('empty');
  if (!empty && !asked.has('reset') && localStorage.getItem(FILLED) === today) return;

  localStorage.clear();
  sessionStorage.clear();
  await deleteDatabase(DB_NAME);
  if (!empty) {
    await fill(now);
    localStorage.setItem(SKIPPED, 'yes');
  }
  localStorage.setItem(FILLED, today);
  // Without the question, so that a reload keeps what was done since.
  history.replaceState(null, '', location.pathname + location.hash);
}

/** Says so in place of the app, which waits for this and so never opens. */
function refuse(): Promise<never> {
  const words = document.createElement('p');
  words.style.padding = '3rem 1.5rem';
  words.textContent =
    'This address already holds a log of the app itself, so the demo leaves it alone. ' +
    'Open the demo at another: npm run demo -- --port 4182';
  document.getElementById('app')!.replaceChildren(words);
  return new Promise(() => {});
}

async function fill(now: Date): Promise<void> {
  const store = await IndexedDbStore.open();
  const { device_id: deviceId } = await store.settings();
  const log = new Log(store, { deviceId, shipped: shippedExercises() });
  const demo = demoLog(now);
  await Promise.all([
    ...demo.sessions.map((x) => log.putSession(x)),
    ...demo.templates.map((x) => log.putTemplate(x)),
    ...demo.meets.map((x) => log.putMeet(x)),
    ...demo.bodyweights.map((x) => log.putRow('bodyweight', x)),
    ...demo.oneRms.map((x) => log.putRow('oneRm', x)),
    ...demo.manualRecords.map((x) => log.putRow('manualRecords', x)),
  ]);
  store.close();
}

/** The made-up log must never reach a real one, even if someone connects it. */
function stayHome(): void {
  const real = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    return url.origin === location.origin
      ? real(input, init)
      : Promise.reject(new TypeError('The demo never leaves this machine'));
  };
  // Nor is a made-up exercise proposed to the shared library, which opens a tab.
  window.open = () => null;
}

/** A phone opens the demo at a bare http address, where browsers withhold this. */
function shimInsecureContext(): void {
  crypto.randomUUID ??= () => {
    const hex = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b, i) => (i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex.replace(
      /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
      '$1-$2-$3-$4-$5',
    ) as `${string}-${string}-${string}-${string}-${string}`;
  };
}

/** Another demo tab holding it open only delays this; the app closes its connection for it. */
function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('The demo could not start over'));
  });
}
