import fresco from './art/body/fresco.json';
import frescoBack from './art/body/fresco-back.webp';
import frescoFront from './art/body/fresco-front.webp';
import vase from './art/body/vase.json';
import type { Look } from './prefs';

/**
 * The athlete whose muscles show a lifter's volume, front and back: which cells
 * of the figure are which muscle group of `src/library/muscles.csv`, and the
 * shade each takes. `src/ui/progress/Athlete.svelte` puts him on the screen.
 */

export type AthleteView = 'front' | 'back';
export const ATHLETE_VIEWS: readonly AthleteView[] = ['front', 'back'];

/**
 * A group shows wherever a viewer would see its muscles, so some are on both
 * sides of the body and some in several cells of one. What each group covers is
 * docs/MUSCLES.md.
 */
export const ATHLETE_CELLS = {
  front: {
    deltoid: 'front_delts',
    pectoral: 'pecs',
    abdomen: 'abs',
    oblique: 'abs',
    flank: 'lats', // the lat's edge seen past the chest
    biceps: 'biceps',
    triceps: 'triceps', // its outer head, behind the biceps
    forearm: 'forearms',
    rectusFemoris: 'hip_flexors',
    vastusLateralis: 'quads',
    vastusMedialis: 'quads',
    adductor: 'adductors',
    tibialis: 'tibialis',
    calfOuter: 'calves',
    calfInner: 'calves',
  },
  back: {
    trapezius: 'upper_back',
    // The posterior delt and, on the shoulder blade, infraspinatus and teres
    // minor: the whole rear_delts group in one cell.
    rearDeltoid: 'rear_delts',
    lat: 'lats',
    flank: 'lats',
    erector: 'lower_back',
    triceps: 'triceps',
    forearm: 'forearms',
    glute: 'glutes',
    hamstring: 'hamstrings',
    adductor: 'adductors', // magnus and gracilis, inside the hamstrings
    vastusLateralis: 'quads',
    calf: 'calves',
  },
} as const satisfies Record<AthleteView, Record<string, string>>;

interface Drawn {
  /** The head, the hands, the cloth: what no exercise trains. */
  bare: string;
  cells: Record<string, string>;
}

/**
 * The figure as each look paints it, cut into cells so that the app can colour
 * them. The vase is nothing but its cells, and the glaze between them is its
 * lines. The fresco is cells with the painter's own lines, hair and cloth over
 * them, a picture that is clear wherever there is skin.
 */
const DRAWN: Record<Look, Record<AthleteView, Drawn & { paint?: string }>> = {
  vase,
  fresco: {
    front: { ...fresco.front, paint: frescoFront },
    back: { ...fresco.back, paint: frescoBack },
  },
};

/** Both figures, in both looks, stand in the same frame. */
export const ATHLETE_BOX = { width: 125, height: 370 };

export interface Figure {
  bare: string;
  paint?: string;
  /** One path per group, so that one is one button. In the order of ATHLETE_CELLS, top to toe. */
  muscles: { muscle: string; d: string }[];
}

export function figureOf(look: Look, view: AthleteView): Figure {
  const { bare, cells, paint } = DRAWN[look][view];
  const byMuscle = new Map<string, string>();
  for (const [cell, muscle] of Object.entries(ATHLETE_CELLS[view])) {
    byMuscle.set(muscle, (byMuscle.get(muscle) ?? '') + (cells[cell] ?? ''));
  }
  return { bare, paint, muscles: [...byMuscle].map(([muscle, d]) => ({ muscle, d })) };
}

/** The five shades of the volume ramp, untrained to most trained. */
export const VOLUME_TOKENS = ['--vol-0', '--vol-1', '--vol-2', '--vol-3', '--vol-4'] as const;
export type VolumeToken = (typeof VOLUME_TOKENS)[number];

/** A level outside 0..4, or none at all, reads as the nearest shade, never as an error. */
export function volumeToken(level: number | undefined): VolumeToken {
  if (level === undefined || !Number.isFinite(level)) return VOLUME_TOKENS[0];
  return VOLUME_TOKENS[Math.min(4, Math.max(0, Math.round(level)))];
}
