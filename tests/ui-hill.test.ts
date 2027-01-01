import { describe, expect, it } from 'vitest';
import { cubicBezier, parseDuration } from '../src/ui/kit/motion';
import {
  BOULDER_RADIUS,
  DESCENT_STONE,
  FRIEZE_RADIUS,
  RIDGE_LENGTH,
  descentAt,
  gloryStrokes,
  poseAt,
  ridgeAt,
} from '../src/ui/hill';

/** Within a tenth of a unit of the design: a browser measures arc length a little differently. */
const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThan(0.15);

describe('the stone on the hill', () => {
  it('rests on the ridge, a radius above it', () => {
    for (const p of [0, 0.3, 0.6, 1]) {
      const pose = poseAt(p);
      const nearest = Math.min(
        ...Array.from({ length: 2000 }, (_, i) => {
          const on = ridgeAt((i / 1999) * RIDGE_LENGTH);
          return Math.hypot(on.x - pose.x, on.y - pose.y);
        }),
      );
      near(nearest, BOULDER_RADIUS);
    }
  });

  it('leaves room behind it at the foot for the figure, whatever its size', () => {
    for (const r of [BOULDER_RADIUS, FRIEZE_RADIUS]) expect(poseAt(0, r).x).toBeGreaterThan(3 * r);
  });

  it('is pushed along the ground between his feet and the stone', () => {
    // Uphill from the first, gently; steepest where the hill is; level again at the top.
    expect(poseAt(0).angle).toBeLessThan(0);
    expect(poseAt(0).angle).toBeGreaterThan(-12);
    expect(poseAt(0.6).angle).toBeLessThan(-20);
    expect(poseAt(1).angle).toBeGreaterThan(-9);
  });

  it('rolls without slipping, always onward', () => {
    const rolls = [0, 0.25, 0.5, 0.75, 1].map((p) => poseAt(p).roll);
    expect([...rolls].sort((a, b) => a - b)).toEqual(rolls);
  });

  it('reaches the summit at p = 1', () => {
    const pose = poseAt(1);
    near(pose.x, 185.65);
    near(pose.y, 12.01);
  });

  it('stays on the hill for progress outside 0 to 1', () => {
    expect(poseAt(-1)).toEqual(poseAt(0));
    expect(poseAt(3)).toEqual(poseAt(1));
    expect(poseAt(Number.NaN)).toEqual(poseAt(0));
  });

  it('measures the ridge from the foot to the summit', () => {
    expect(ridgeAt(0)).toMatchObject({ x: 6, y: 66 });
    expect(ridgeAt(RIDGE_LENGTH)).toMatchObject({ x: 186, y: 21 });
    expect(RIDGE_LENGTH).toBeGreaterThan(180);
    expect(RIDGE_LENGTH).toBeLessThan(200);
  });

  it('draws the glory strokes clear of the stone, on the side away from him', () => {
    const ends = gloryStrokes(10).map((d) => d.match(/-?[\d.]+/g)!.map(Number));
    expect(ends).toHaveLength(5);
    for (const [x0, y0, x1, y1] of ends) {
      expect(Math.hypot(x0, y0)).toBeCloseTo(13.5, 1);
      expect(Math.hypot(x1, y1)).toBeCloseTo(17.5, 1);
      expect(x0).toBeGreaterThan(0);
    }
  });
});

describe('motion from the tokens', () => {
  it('reads durations in ms or s', () => {
    expect(parseDuration('240ms')).toBe(240);
    expect(parseDuration(' 1.8s ')).toBe(1800);
    expect(parseDuration('0ms')).toBe(0);
    expect(parseDuration('fast')).toBeNull();
  });

  it('eases like the CSS cubic-bezier it copies', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 4);
    const roll = cubicBezier(0.33, 0, 0.15, 1);
    expect(roll(0)).toBe(0);
    expect(roll(1)).toBe(1);
    expect(roll(0.5)).toBeGreaterThan(0.5);
    // Monotone: the stone never rolls back mid-tween.
    let last = 0;
    for (let x = 0; x <= 1; x += 0.01) {
      const y = roll(x);
      expect(y).toBeGreaterThanOrEqual(last - 1e-9);
      last = y;
    }
  });
});

describe('the walk down in a rest', () => {
  it('starts at the top of the hill and ends beside the stone, never past it', () => {
    const start = descentAt(0);
    const end = descentAt(1);
    expect(start.y).toBeLessThan(end.y);
    expect(end.x).toBeLessThan(DESCENT_STONE.x - DESCENT_STONE.r);
    expect(end.x).toBeGreaterThan(DESCENT_STONE.x - DESCENT_STONE.r * 3);
  });

  it('only ever goes down, and stays put outside the rest', () => {
    const ys = [0, 0.25, 0.5, 0.75, 1].map((p) => descentAt(p).y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(descentAt(-1)).toEqual(descentAt(0));
    expect(descentAt(7)).toEqual(descentAt(1));
    expect(descentAt(Number.NaN)).toEqual(descentAt(0));
  });

  it('is steepest in the middle, and never uphill', () => {
    const [top, middle, foot] = [0, 0.55, 1].map((p) => descentAt(p).angle);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(middle).toBeGreaterThan(top);
    expect(middle).toBeGreaterThan(foot);
    expect(foot).toBeGreaterThan(0);
  });
});
