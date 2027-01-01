import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import css from '../src/app.css?raw';
import { LOOKS, type Look } from '../src/ui/prefs';
import { GROUNDS, LOOK_KEY, THEME_KEY } from '../src/ui/theme';

/** What a look says its page's ground is, in src/app.css. */
function groundOf(look: Look) {
  const opening = look === 'vase' ? ':root' : `:root[data-look='${look}']`;
  const blocks = css.split('\n}').filter((block) => block.includes(`\n${opening} {`));
  const [, light, dark] = /--ground: light-dark\((#\w+), (#\w+)\)/.exec(blocks.join())!;
  return { light, dark };
}

// Three files say these, since the first paint can wait for no module.
describe('the look on the page', () => {
  it.each(LOOKS)('has the browser’s own chrome in the ground of the %s', (look) => {
    expect(GROUNDS[look]).toEqual(groundOf(look));
  });

  it('opens on the ground of the vase, until a look is chosen', () => {
    const tags = [
      ...indexHtml.matchAll(/name="theme-color" content="(#\w+)" media="[^"]*: (\w+)\)"/g),
    ];
    expect(Object.fromEntries(tags.map(([, colour, mode]) => [mode, colour]))).toEqual(
      GROUNDS.vase,
    );
  });

  it('is put there before the first paint from where theme.ts keeps it', () => {
    expect(indexHtml).toContain(`localStorage.getItem('${THEME_KEY}')`);
    expect(indexHtml).toContain(`localStorage.getItem('${LOOK_KEY}')`);
    for (const look of LOOKS.filter((l) => l !== 'vase')) {
      expect(indexHtml).toContain(`dataset.look = '${look}'`);
    }
  });
});
