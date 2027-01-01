/**
 * The hill and the boulder: where the stone sits for a session's progress, and
 * how far up that progress is. The drawing is `kit/Boulder.svelte`; the
 * numbers are here, so they are tested and the component only paints.
 *
 * Geometry is in the header drawing's units: a hill 200 wide and 72 high, with
 * room above it for Sisyphos at the top. The figures are in `art/figures.ts`.
 */

/** The ridge the stone rolls up: two cubics from the foot to the summit. */
const RIDGE: [number, number][][] = [
  [
    [6, 66],
    [50, 62],
    [86, 52],
    [116, 38],
  ],
  [
    [116, 38],
    [138, 28],
    [160, 22],
    [186, 21],
  ],
];

export const RIDGE_PATH = 'M6,66 C50,62 86,52 116,38 C138,28 160,22 186,21';
/** The ridge on to the plateau, which the incised strata follow. */
export const RIDGE_LINE = `${RIDGE_PATH} L200,21`;
/** The hill: the ridge closed to the bottom, filled with the figure colour. */
export const HILL_PATH = `M0,72 L0,67 L6,66 C50,62 86,52 116,38 C138,28 160,22 186,21 L200,21 L200,72 Z`;
/** The flag on the summit while the stone is still climbing. */
export const SUMMIT_PATH = 'M193,21 V11.5 L200,14 L193,16.5';

/** The stone, radius 1 about its centre, scaled by its radius. */
export const STONE_PATH =
  'M.983,0 C.987,.069 1,.143 .986,.21 C.972,.276 .929,.337 .899,.4 C.868,.463 .845,.53 .806,.585 C.766,.641 .713,.69 .66,.732 C.606,.775 .544,.807 .484,.838 C.423,.868 .361,.895 .298,.916 C.234,.937 .168,.945 .101,.961 C.034,.977 -.032,.996 -.106,1.013 C-.181,1.03 -.267,1.065 -.345,1.062 C-.423,1.059 -.504,1.03 -.574,.995 C-.645,.96 -.705,.902 -.765,.85 C-.826,.797 -.895,.747 -.936,.68 C-.977,.614 -1.003,.528 -1.011,.45 C-1.019,.371 -.982,.284 -.983,.209 C-.985,.134 -1.024,.069 -1.019,0 C-1.015,-.069 -.979,-.138 -.956,-.203 C-.933,-.268 -.895,-.32 -.881,-.392 C-.866,-.464 -.896,-.563 -.871,-.633 C-.846,-.703 -.786,-.762 -.73,-.811 C-.673,-.859 -.599,-.888 -.532,-.922 C-.465,-.955 -.399,-.989 -.329,-1.012 C-.259,-1.034 -.184,-1.053 -.111,-1.057 C-.038,-1.062 .038,-1.051 .109,-1.037 C.18,-1.024 .251,-1.002 .317,-.974 C.382,-.946 .445,-.91 .501,-.868 C.557,-.827 .607,-.776 .652,-.725 C.698,-.673 .729,-.614 .772,-.561 C.816,-.508 .883,-.467 .914,-.407 C.945,-.348 .947,-.272 .959,-.204 C.97,-.136 .978,-.069 .983,0Z';
/** The cracks in it. */
export const STONE_INCISIONS = [
  'M-.44,-.85 L-.07,-.79 L.16,-.61 L.44,-.58 L.71,-.42',
  'M.66,.23 L.35,.39 L.17,.58 L-.05,.7 L-.21,.9',
];

export const BOULDER_RADIUS = 9;
/** On Train's card, twice as wide, where he is never at the top and so has the room. */
export const FRIEZE_RADIUS = 12.5;
/** The drawing's top: at the summit his head is above the hill's own box. */
export const HILL_TOP = -9;
/** From the stone's foot back to his rear one, in radii. */
const STRIDE = 3;

/** Where the strokes of glory stand, in degrees: clear of the arm he rests on the stone. */
const GLORY = [-78, -56, -34, -12, 10];

/** The strokes of glory around the arrived stone, as separate paths. */
export function gloryStrokes(radius = BOULDER_RADIUS): string[] {
  return GLORY.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p = (r: number) => `${round(c * r)},${round(s * r)}`;
    return `M${p(radius * 1.35)} L${p(radius * 1.75)}`;
  });
}

interface Sample {
  /** Arc length from the foot. */
  s: number;
  x: number;
  y: number;
  /** Unit tangent, pointing uphill. */
  tx: number;
  ty: number;
}

const STEPS = 400;

/** A path sampled densely by arc length, once: a lookup is a search, not a solve. */
function sampled(path: [number, number][][]): Sample[] {
  const out: Sample[] = [];
  let s = 0;
  let prev: [number, number] | null = null;
  for (const curve of path) {
    for (let i = out.length === 0 ? 0 : 1; i <= STEPS; i++) {
      const t = i / STEPS;
      const [x, y] = cubic(curve, t);
      const [dx, dy] = cubicDerivative(curve, t);
      const len = Math.hypot(dx, dy) || 1;
      if (prev) s += Math.hypot(x - prev[0], y - prev[1]);
      out.push({ s, x, y, tx: dx / len, ty: dy / len });
      prev = [x, y];
    }
  }
  return out;
}

const SAMPLES = sampled(RIDGE);

/** The ridge's arc length, foot to summit. */
export const RIDGE_LENGTH = SAMPLES[SAMPLES.length - 1].s;

/** Where on the ridge, and which way it runs, at arc length `s`. */
export function ridgeAt(s: number): Sample {
  return at(SAMPLES, s);
}

function at(samples: Sample[], s: number): Sample {
  const clamped = Math.min(Math.max(s, 0), samples[samples.length - 1].s);
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= clamped) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const f = b.s === a.s ? 0 : (clamped - a.s) / (b.s - a.s);
  const tx = a.tx + (b.tx - a.tx) * f;
  const ty = a.ty + (b.ty - a.ty) * f;
  const len = Math.hypot(tx, ty) || 1;
  return {
    s: clamped,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: tx / len,
    ty: ty / len,
  };
}

export interface Pose {
  /** The stone's centre. */
  x: number;
  y: number;
  /** The slope he pushes on, in degrees: from his rear foot to the stone, so both his feet meet it. */
  angle: number;
  /** How far the stone has rolled, in degrees, without slipping. */
  roll: number;
}

/**
 * The stone at progress `p` (0 to 1): resting on the ridge, a radius above it
 * along the upward normal, rolled by the distance it travelled.
 */
export function poseAt(p: number, radius = BOULDER_RADIUS): Pose {
  const progress = Math.min(Math.max(Number.isFinite(p) ? p : 0, 0), 1);
  // At the foot there is already room behind the stone for him, clear of the panel's round corner.
  const start = STRIDE * radius + 13;
  const s = start + progress * (RIDGE_LENGTH - start);
  const on = ridgeAt(s);
  // The upward normal: the tangent turned a quarter towards the sky (y grows down).
  const [nx, ny] = [on.ty, -on.tx];
  const foot = ridgeAt(s - STRIDE * radius);
  return {
    x: on.x + radius * nx,
    y: on.y + radius * ny,
    angle: (Math.atan2(on.y - foot.y, on.x - foot.x) * 180) / Math.PI,
    roll: ((s / radius) * 180) / Math.PI,
  };
}

// --- the way back down ---------------------------------------------------------------

/**
 * The rest: the stone has rolled to the foot of the hill and Sisyphos walks
 * down after it, there by the time the rest is over. Drawn at the full width of
 * the screen, in a viewBox of its own (0 0 390 170).
 */
const DESCENT: [number, number][][] = [
  [
    [0, 52],
    [70, 52],
    [120, 60],
    [180, 92],
  ],
  [
    [180, 92],
    [240, 124],
    [290, 146],
    [390, 150],
  ],
];
export const DESCENT_LINE = 'M0,52 C70,52 120,60 180,92 C240,124 290,146 390,150';
export const DESCENT_STONE = { x: 338, y: 130.5, r: 18 };
/** Where the walk begins, and where it ends beside the stone, in x. */
const WALK = [26, 306];

const DESCENT_SAMPLES = sampled(DESCENT);

/** Where Sisyphos stands when `p` (0 to 1) of the rest has passed, and the slope there, in degrees. */
export function descentAt(p: number): { x: number; y: number; angle: number } {
  const along = (x: number) => DESCENT_SAMPLES.find((q) => q.x >= x)?.s ?? 0;
  const progress = Math.min(Math.max(Number.isFinite(p) ? p : 0, 0), 1);
  const [from, to] = WALK.map(along);
  const { x, y, tx, ty } = at(DESCENT_SAMPLES, from + progress * (to - from));
  return { x, y, angle: (Math.atan2(ty, tx) * 180) / Math.PI };
}

function cubic(c: [number, number][], t: number): [number, number] {
  const u = 1 - t;
  const [a, b, d, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [
    a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0],
    a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1],
  ];
}

function cubicDerivative(c: [number, number][], t: number): [number, number] {
  const u = 1 - t;
  const [a, b, d] = [3 * u * u, 6 * u * t, 3 * t * t];
  return [
    a * (c[1][0] - c[0][0]) + b * (c[2][0] - c[1][0]) + d * (c[3][0] - c[2][0]),
    a * (c[1][1] - c[0][1]) + b * (c[2][1] - c[1][1]) + d * (c[3][1] - c[2][1]),
  ];
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
