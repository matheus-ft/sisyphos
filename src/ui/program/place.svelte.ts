import { SvelteMap } from 'svelte/reactivity';
import type { IsoDate } from '../../model';

/**
 * The week the lifter was reading in each program, by its name, so that coming
 * back from a template finds it. For the day only: tomorrow the program opens
 * again on the week the lifter is in.
 */
export const place = new SvelteMap<string, { week: string; on: IsoDate }>();
