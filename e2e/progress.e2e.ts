// Athloi: the athlete, the hill, the labours. The seed (e2e/seed.ts) has ten
// weeks of sessions and none yet this week, which the Body test leans on.
import { expect, test, type Page } from '@playwright/test';
import { openSeeded, savedSettings } from './seed.ts';

test.beforeEach(async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'Progress' }).click();
});

/** The fill the browser paints on each muscle of the athlete, front and back. */
const shades = (page: Page): Promise<string[]> =>
  page
    .getByRole('figure')
    .getByRole('button')
    .evaluateAll((muscles) => muscles.map((muscle) => getComputedStyle(muscle).fill));

/** Every muscle's sets a week, as listed. */
const listed = async (page: Page): Promise<number[]> =>
  (await page.locator('ul.group .sets').allTextContents()).map(Number);

/** One choice of a segmented control, every one of which is in view: "Period", "3M". */
const choice = (page: Page, control: string, name: string) =>
  page.getByRole('group', { name: control }).getByRole('button', { name, exact: true });

async function show(page: Page, view: 'Strength' | 'Labours', lift: string): Promise<void> {
  await page.getByRole('button', { name: view }).click();
  await page.getByRole('tab', { name: lift }).click();
}

test('body shades the athlete by working sets and opens a muscle', async ({ page }) => {
  await expect(page).toHaveURL(/#\/progress$/);
  await expect(page.getByRole('figure', { name: 'Front' })).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Back' })).toBeVisible();

  // Nothing lifted this week yet, so Body opens on the last four weeks, whose
  // work gives the muscles different shades.
  await expect.poll(async () => new Set(await shades(page)).size).toBeGreaterThan(1);

  // This week alone is bare: every muscle is the untrained shade, and the list counts none.
  await choice(page, 'Period', 'This week').click();
  await expect.poll(async () => new Set(await listed(page))).toEqual(new Set([0]));
  // The fills ease between shades, so wait for them to settle.
  await expect.poll(async () => new Set(await shades(page)).size).toBe(1);
  await choice(page, 'Period', 'Last 4 weeks').click();

  // A muscle on the athlete is named with its sets; that opens the sets behind it.
  await page.getByRole('figure', { name: 'Front' }).getByRole('button', { name: 'Pecs' }).focus();
  await page.keyboard.press('Enter');
  await page
    .getByRole('button', { name: /^Pecs [\d.]+ sets a week$/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Pecs' });
  await sheet.getByRole('list').getByRole('button').first().click();
  await expect(page).toHaveURL(/#\/session\//);
});

test('body counts muscles by the chosen preset, which the phone keeps', async ({ page }) => {
  const total = async () => (await listed(page)).reduce((a, b) => a + b, 0);
  await expect(page.getByText(/counts as half a set/)).toBeVisible();
  const fractional = await total();
  expect(fractional).toBeGreaterThan(0);

  await choice(page, 'Counting', 'Direct').click();
  await expect(page.getByText(/do not count/)).toBeVisible();
  await expect.poll(total).toBeLessThan(fractional);

  await choice(page, 'Counting', '1:1').click();
  await expect.poll(total).toBeGreaterThan(fractional);

  // A preference of this phone: it is still chosen after the app is opened again.
  await expect.poll(async () => (await savedSettings(page)).muscleCounting).toBe('1:1');
  await page.reload();
  await expect(choice(page, 'Counting', '1:1')).toHaveAttribute('aria-pressed', 'true');
});

test('strength has a tab for each of the four lifts, and an empty one says so', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Strength' }).click();

  const lifts = page.getByRole('tablist', { name: 'Lift' });
  await expect(lifts.getByRole('tab')).toHaveText(['Squat', 'Bench', 'Sumo', 'Conventional']);
  for (const tab of await lifts.getByRole('tab').all()) {
    expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  // Squat, bench and deadlift are seeded; the sumo deadlift is not.
  await lifts.getByRole('tab', { name: 'Sumo Deadlift' }).click();
  await expect(page.getByText('No hill to climb yet')).toBeVisible();
  await expect(page.getByRole('slider')).toBeHidden();

  // Arrow keys move along the tabs and choose, wrapping at the ends.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider', { name: /^Conventional Deadlift, \d+ kg/ })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(lifts.getByRole('tab', { name: 'Low-Bar Squat' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('strength draws the hill and reads out a day at a time', async ({ page }) => {
  await show(page, 'Strength', 'Low-Bar Squat');
  await expect(page).toHaveURL(/#\/progress\/strength$/);

  const chart = page.getByRole('slider', { name: /^Low-Bar Squat, \d+ kg estimated max/ });
  const days = Number(await chart.getAttribute('aria-valuemax'));
  const sets = Number(/(\d+) sets/.exec((await chart.getAttribute('aria-label'))!)![1]);
  expect(days).toBeGreaterThan(5);
  expect(sets).toBeGreaterThan(days);
  // Every set is a dot, and all of them one path.
  expect((await chart.locator('path.dots').getAttribute('d'))!.match(/M/g)).toHaveLength(sets);
  await expect(chart.locator('.picked')).toHaveCount(0);

  // A tap picks the nearest day, whatever the height it lands at; the same tap lets it go.
  await chart.tap({ position: { x: 20, y: 60 } });
  await expect(chart).not.toHaveAttribute('aria-valuenow', String(days));
  await expect(page.getByRole('button', { name: /× 5 @ .*Open session$/ })).toBeVisible();
  await chart.tap({ position: { x: 20, y: 60 } });
  await expect(chart.locator('.picked')).toHaveCount(0);

  // A mouse reads the day it is over, keeps it on the way to the line that opens it, and
  // lets it go on leaving the panel.
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 60);
  await expect(chart.locator('.picked')).toHaveCount(1);
  await page.mouse.move(box.x + 20, box.y + box.height + 20);
  await expect(page.getByRole('button', { name: /Open session$/ })).toBeVisible();
  await page.mouse.move(box.x + 20, box.y + box.height + 120);
  await expect(chart.locator('.picked')).toHaveCount(0);
  await expect(page.getByText('Day’s best estimate')).toBeVisible();

  // The arrow keys step through the days, and read each out in a sentence.
  await chart.focus();
  await page.keyboard.press('Home');
  await expect(chart).toHaveAttribute('aria-valuenow', '1');
  await expect(chart).toHaveAttribute(
    'aria-valuetext',
    /estimated max \d+ kilograms from .*, \d+ sets?$/,
  );
  await page.keyboard.press('ArrowRight');
  await expect(chart).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Escape');
  await expect(chart.locator('.picked')).toHaveCount(0);

  // The same numbers as a table, a row for each set.
  await page.getByRole('button', { name: `Every set ${sets}` }).click();
  const table = page.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(sets + 1);
  await expect(table.locator('tbody')).toHaveCount(days);
  await page.keyboard.press('Escape');

  // The day picked, and the best set, open their sessions; coming back finds the same period.
  await choice(page, 'Period', '3M').click();
  await page.getByRole('button', { name: /^Best set/ }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(choice(page, 'Period', '3M')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tab', { name: 'Low-Bar Squat' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('labours lists the best weight at each rep count', async ({ page }) => {
  await show(page, 'Labours', 'Low-Bar Squat');
  await expect(page).toHaveURL(/#\/progress\/labours$/);

  // One row for each of 1 to 10 reps; the ones never lifted say so.
  await expect(page.getByRole('listitem', { name: '10 reps, no record yet' })).toBeVisible();

  await expect(page.getByText('Records by hand are edited in More, under Records.')).toBeVisible();

  // The single is the hand-entered one, edited under Records; the five is from a session.
  await page.getByRole('button', { name: /^1 rep, 155 kilograms, .*by hand/ }).click();
  await expect(page).toHaveURL(/#\/more\/records$/);
  await expect(page.getByRole('heading', { name: 'Records' })).toBeVisible();
  await page.goBack();
  await page
    .getByRole('button', { name: /^5 reps, 142\.5 kilograms, .*Open the session$/ })
    .click();
  await expect(page).toHaveURL(/#\/session\//);
});

test('labours has the same four tabs, and the pick carries over from strength', async ({
  page,
}) => {
  await show(page, 'Strength', 'Bench Press');
  await page.getByRole('button', { name: 'Labours' }).click();

  const lifts = page.getByRole('tablist', { name: 'Lift' });
  await expect(lifts.getByRole('tab', { name: 'Bench Press' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Best at each rep count' })).toBeVisible();

  // A lift with no record shows the empty state under its tab.
  await lifts.getByRole('tab', { name: 'Sumo Deadlift' }).click();
  await expect(page.getByText('No records yet')).toBeVisible();
});
