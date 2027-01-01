// A phone app gets ended between sets: the session, its sets, the numbers begun
// and the rest that is running all have to come back.
import { expect, test } from '@playwright/test';
import { openSeeded, savedSession } from './seed.ts';

test('a relaunch mid-session keeps the session open and the rest running', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Start session' }).click();
  const composer = page.getByRole('region', { name: 'Set 1 of 3' });
  await composer.getByRole('button', { name: 'More load' }).click();
  await composer.getByRole('button', { name: /^8(,|$)/ }).click();
  const rest = page.getByRole('dialog', { name: 'Rest' });
  await expect(rest).toBeVisible();
  const session = new URL(page.url()).hash;

  // A set shows the moment it is saved and is written a moment later: reload after.
  const id = session.split('/')[2];
  await expect
    .poll(async () => (await savedSession(page, id))?.exercises[0].performed[0].state)
    .toBe('done');
  await page.reload();

  // The same session, with its set, and the rest counting on in the bar.
  await expect(page).toHaveURL(new RegExp(`${session}$`));
  await expect(page.getByRole('button', { name: /^Set 1, .*, done$/ })).toBeVisible();
  const readout = page.getByRole('button', { name: /^Rest, .* of 3:00/ });
  await readout.click();
  await expect(rest.getByRole('timer')).toHaveAccessibleName(/left$/);
  await rest.getByRole('button', { name: /^Back to the session/ }).click();

  // Leaving for Train and relaunching there reopens the running session.
  await page.getByRole('button', { name: 'Minimise the session' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  await expect(page.getByRole('button', { name: 'Return to session' })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`${session}$`));
  await expect(readout).toBeVisible();
});

test('the rest of one session outlasts a look at another', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Start session' }).click();
  const composer = page.getByRole('region', { name: 'Set 1 of 3' });
  await composer.getByRole('button', { name: 'More load' }).click();
  await composer.getByRole('button', { name: /^8(,|$)/ }).click();
  const rest = page.getByRole('dialog', { name: 'Rest' });
  await rest.getByRole('button', { name: /^Back to the session/ }).click();
  const readout = page.getByRole('button', { name: /^Rest, .* of 3:00/ });
  await expect(readout).toBeVisible();
  const first = new URL(page.url()).hash;
  await page.getByRole('button', { name: 'Minimise the session' }).click();

  // A second one under way, which rests for nothing yet.
  await page.getByRole('button', { name: 'New session or template' }).click();
  await page.getByRole('menuitem', { name: /empty session/i }).click();
  await page.getByRole('button', { name: 'Start another' }).click();
  await expect(page).not.toHaveURL(new RegExp(`${first}$`));
  await expect(page).toHaveURL(/#\/session\//);
  await expect(readout).toBeHidden();

  await page.evaluate((hash) => (location.hash = hash), first);
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  await expect(readout).toBeVisible();
});

test('a relaunch opens on Train with its plan, never on an empty Train', async ({ page }) => {
  await openSeeded(page);
  // Each screen heading the relaunch puts up, with whether the plan came with it.
  // The observer runs before the browser paints, so this is what the lifter saw.
  await page.addInitScript(() => {
    const shown: string[] = [];
    const headings = new WeakSet<Element>();
    Object.assign(window, { __shown: shown });
    new MutationObserver(() => {
      const heading = document.querySelector('main h1');
      if (!heading || headings.has(heading)) return;
      headings.add(heading);
      const start = [...document.querySelectorAll('main button')].some(
        (b) => b.textContent?.trim() === 'Start session',
      );
      shown.push(start ? 'planned' : 'empty');
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  const shown = await page.evaluate(() => (window as unknown as { __shown: string[] }).__shown);
  expect(shown).toEqual(['planned']);
});
