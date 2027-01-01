import { describe, expect, it } from 'vitest';
import fresco from '../src/ui/art/body/fresco.json';
import vase from '../src/ui/art/body/vase.json';
import musclesCsv from '../src/library/muscles.csv?raw';
import { parseMuscles } from '../src/library/parse';
import {
  ATHLETE_BOX,
  ATHLETE_CELLS,
  ATHLETE_VIEWS,
  figureOf,
  volumeToken,
  VOLUME_TOKENS,
} from '../src/ui/athlete';
import { LOOKS } from '../src/ui/prefs';

const muscles = parseMuscles(musclesCsv).map((m) => m.id);

/** The corners of the box a path's own points lie in. Its commands are M, c and z. */
function extent(d: string) {
  const xs: number[] = [];
  const ys: number[] = [];
  let [x, y] = [0, 0];
  for (const [, command, rest] of d.matchAll(/([Mc])([^Mcz]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (command === 'M') [x, y] = n;
    else {
      x += n[4];
      y += n[5];
    }
    xs.push(x);
    ys.push(y);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

describe('the athlete', () => {
  it('shows every muscle group somewhere, and only groups that exist', () => {
    const shown = ATHLETE_VIEWS.flatMap((v) => Object.values(ATHLETE_CELLS[v]) as string[]);
    expect(new Set(shown)).toEqual(new Set(muscles));
  });

  it.each(Object.entries({ vase, fresco }))('has every cell drawn in the %s', (_, drawn) => {
    for (const view of ATHLETE_VIEWS) {
      expect(Object.keys(drawn[view].cells).sort()).toEqual(
        Object.keys(ATHLETE_CELLS[view]).sort(),
      );
    }
  });

  describe.each(LOOKS)('in the %s', (look) => {
    it.each(ATHLETE_VIEWS)(
      'has one shape for each group on the %s, so it is one button',
      (view) => {
        const { muscles: drawn, bare } = figureOf(look, view);
        expect(new Set(drawn.map((m) => m.muscle))).toEqual(
          new Set(Object.values(ATHLETE_CELLS[view])),
        );
        expect(new Set(drawn.map((m) => m.muscle)).size).toBe(drawn.length);
        for (const { d } of [...drawn, { d: bare }]) {
          expect(d).toMatch(/^M/);
          const [left, top, right, bottom] = extent(d);
          expect(left).toBeGreaterThanOrEqual(0);
          expect(top).toBeGreaterThanOrEqual(0);
          expect(right).toBeLessThanOrEqual(ATHLETE_BOX.width);
          expect(bottom).toBeLessThanOrEqual(ATHLETE_BOX.height);
        }
      },
    );

    it.each(ATHLETE_VIEWS)('draws both sides of a pair on the %s', (view) => {
      for (const { muscle, d } of figureOf(look, view).muscles) {
        const [left, , right] = extent(d);
        expect([muscle, left < 62 && right > 64]).toEqual([muscle, true]);
      }
    });
  });

  it('maps the five levels to the five tokens', () => {
    expect([0, 1, 2, 3, 4].map(volumeToken)).toEqual([...VOLUME_TOKENS]);
    expect(VOLUME_TOKENS).toEqual(['--vol-0', '--vol-1', '--vol-2', '--vol-3', '--vol-4']);
  });

  it('reads a level out of range, or none, as the nearest shade', () => {
    expect(volumeToken(undefined)).toBe('--vol-0');
    expect(volumeToken(Number.NaN)).toBe('--vol-0');
    expect(volumeToken(-1)).toBe('--vol-0');
    expect(volumeToken(9)).toBe('--vol-4');
    expect(volumeToken(2.4)).toBe('--vol-2');
  });
});
