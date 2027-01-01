import { MediaQuery } from 'svelte/reactivity';
import { app } from './app.svelte';
import restDrawn from './art/rest.svg';
import benchDay from './art/fresco/bench-day.webp';
import benchNight from './art/fresco/bench-night.webp';
import deadliftDay from './art/fresco/deadlift-day.webp';
import deadliftNight from './art/fresco/deadlift-night.webp';
import heroDay from './art/fresco/hero-day.webp';
import heroNight from './art/fresco/hero-night.webp';
import restDay from './art/fresco/rest-day.webp';
import restNight from './art/fresco/rest-night.webp';
import squatDay from './art/fresco/squat-day.webp';
import squatNight from './art/fresco/squat-night.webp';
import summitDay from './art/fresco/summit-day.webp';
import summitNight from './art/fresco/summit-night.webp';
import type { Look } from './prefs';

/**
 * The pictures of a look. The vase's are drawn in two colours the stylesheet
 * gives them, so the components hold them; the fresco's are paintings, a day and
 * a night of each, and a component asks for them here. What moves (the climb in a
 * session, the walk down in a rest) is drawn in either look.
 */
const FRESCO = {
  hero: [heroDay, heroNight],
  summit: [summitDay, summitNight],
  rest: [restDay, restNight],
  squat: [squatDay, squatNight],
  bench: [benchDay, benchNight],
  deadlift: [deadliftDay, deadliftNight],
} as const;
export type Picture = keyof typeof FRESCO;

const phoneDark = new MediaQuery('prefers-color-scheme: dark');

/** Whether the page shows its night: as chosen, or as the phone is set. */
export const isNight = (): boolean =>
  app.prefs.theme === 'system' ? phoneDark.current : app.prefs.theme === 'dark';

/** The look's painting of a scene, or null where the look draws it. */
export const painting = (name: Picture, night = isNight()): string | null =>
  app.prefs.look === 'fresco' ? FRESCO[name][night ? 1 : 0] : null;

/** The same scene in each look, to choose between them by. */
export const sampleOf = (look: Look): string =>
  look === 'fresco' ? FRESCO.rest[isNight() ? 1 : 0] : restDrawn;
