import { describe, expect, it } from 'vitest';
import { closeTopLayer, openLayer } from '../src/ui/layers';

describe('what Back closes first', () => {
  it('is the layer on top, one at a time, then nothing', () => {
    const closed: string[] = [];
    const sheet = openLayer(() => (closed.push('sheet'), sheet()));
    const rest = openLayer(() => (closed.push('rest'), rest()));
    expect(closeTopLayer()).toBe(true);
    expect(closeTopLayer()).toBe(true);
    expect(closeTopLayer()).toBe(false);
    expect(closed).toEqual(['rest', 'sheet']);
  });

  it('skips a layer that closed by itself', () => {
    const closed: string[] = [];
    const under = openLayer(() => (closed.push('under'), under()));
    const over = openLayer(() => closed.push('over'));
    over();
    expect(closeTopLayer()).toBe(true);
    expect(closed).toEqual(['under']);
  });
});
