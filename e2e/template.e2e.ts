// Building a template: a row of targets edited in its sheet (a rep range, a
// percentage that resolves against the reference max), what is not saved, what
// is taken back, the program label, the folders, and a session planned from it.
import { expect, test, type Page } from '@playwright/test';
import {
  dayFromToday,
  openSeeded,
  pickCalendarDay,
  savedSettings,
  savedTemplates,
} from './seed.ts';

/** From Train, through its folder. */
async function openTemplate(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Rebuild 1', exact: true }).click();
  await page.getByRole('button', { name: /^Squat and bench/ }).click();
  await expect(page).toHaveURL(/#\/template\//);
}

const squatTargets = async (page: Page) => (await savedTemplates(page))[0].exercises[0].prescribed;

async function chooseFrom(page: Page, menu: string, item: string): Promise<void> {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test('targets are edited in a sheet, and saved only by Save', async ({ page }) => {
  await openSeeded(page);
  await openTemplate(page);
  const squat = page.getByRole('region', { name: 'Low-Bar Squat' });
  const sheet = page.getByRole('dialog', { name: 'Low-Bar Squat, targets' });
  const field = (name: string) => sheet.getByRole('textbox', { name, exact: true });

  // Sets that ask the same are one row; the first of the three is by feel.
  await squat.getByRole('button', { name: /^1 set of 5, RPE 8, load by RPE/ }).click();
  await field('Reps').fill('3');
  await field('Reps, up to').fill('5');
  await sheet.getByRole('button', { name: 'More sets' }).click();
  await sheet.getByRole('button', { name: '% of max' }).click();
  await field('Percent of the max').fill('80');
  // The squat max is 150 kg in the seed.
  await expect(sheet.getByText(/80% of 150/)).toContainText('120 kg');

  // Trying another way of loading loses nothing.
  await sheet.getByRole('button', { name: 'Weight', exact: true }).click();
  await expect(field('Kilograms')).toHaveValue('');
  await sheet.getByRole('button', { name: '% of max' }).click();
  await expect(field('Percent of the max')).toHaveValue('80');

  // What cannot be read is said beside its field, and nothing is saved.
  await field('RPE').fill('12');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('RPE goes from 1 to 10')).toBeVisible();
  expect(await squatTargets(page)).toHaveLength(3);
  await field('RPE').fill('8');

  // Closed by mistake: nothing saved, and everything typed can be had back.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  expect(await squatTargets(page)).toHaveLength(3);
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(field('Reps, up to')).toHaveValue('5');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(squat.getByRole('button', { name: /^2 sets of 3–5, RPE 8, 80%/ })).toBeVisible();
  await expect
    .poll(async () => (await squatTargets(page)).map((t) => t.reps))
    .toEqual([
      [3, 5],
      [3, 5],
      [5, 5],
      [5, 5],
    ]);

  // It is there after a reload, and the plan made from it resolves the load.
  await page.reload();
  await expect(squat.getByRole('button', { name: /^2 sets of 3–5/ })).toBeVisible();
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  const calendar = page.getByRole('dialog', { name: 'Pick a day to plan' });
  await pickCalendarDay(calendar, dayFromToday(3), 'Next month');
  await expect(page).toHaveURL(new RegExp(`#/session/${dayFromToday(3)}-`));
  await squat.getByRole('button', { name: /^Low-Bar Squat/ }).click();
  await expect(squat.getByRole('button', { name: /^Set 1, 120 kg/ })).toBeVisible();
});

test('what is removed or moved can be taken back', async ({ page }) => {
  await openSeeded(page);
  await openTemplate(page);
  const order = async () =>
    (await savedTemplates(page))[0].exercises.map((e) => e.exercise_id).join(' ');
  const undo = page.getByRole('button', { name: 'Undo' });

  await chooseFrom(page, 'More for Bench Press', 'Remove exercise');
  await expect.poll(order).toBe('low_bar_squat romanian_deadlift');
  // A name changed meanwhile is not undone with it.
  await chooseFrom(page, 'More for this template', 'Rename');
  await page.getByRole('textbox', { name: 'Name' }).fill('Heavy day');
  await page.getByRole('button', { name: 'Rename' }).click();
  await undo.click();
  await expect.poll(order).toBe('low_bar_squat bench romanian_deadlift');
  await expect(page.getByRole('heading', { name: 'Heavy day' })).toBeVisible();

  await chooseFrom(page, 'More for Bench Press', 'Move up');
  await expect.poll(order).toBe('bench low_bar_squat romanian_deadlift');

  // A row of targets, from its sheet.
  const squat = page.getByRole('region', { name: 'Low-Bar Squat' });
  await squat.getByRole('button', { name: /^2 sets of 5/ }).click();
  await page.getByRole('button', { name: 'Remove these sets' }).click();
  await expect(squat.getByRole('button', { name: /^2 sets of 5/ })).toHaveCount(0);
  await undo.click();
  await expect(squat.getByRole('button', { name: /^2 sets of 5/ })).toBeVisible();
});

test('an undo takes back only what it names, not what was done since', async ({ page }) => {
  await openSeeded(page);
  await openTemplate(page);
  const order = async () =>
    (await savedTemplates(page))[0].exercises.map((e) => e.exercise_id).join(' ');
  const before = (await order()).split(' ');

  await page.getByRole('button', { name: 'More for Low-Bar Squat' }).click();
  await page.getByRole('menuitem', { name: 'Remove exercise' }).click();
  await page.getByRole('button', { name: 'More for Bench Press' }).click();
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await expect.poll(order).toBe([before[2], before[1], ...before.slice(3)].join(' '));
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(order).toBe([before[0], before[2], before[1], ...before.slice(3)].join(' '));
});

test('a percentage with no max leads to the maxes and back to the draft', async ({ page }) => {
  await openSeeded(page, { bare: true });
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Squat day');
  await page.getByRole('button', { name: 'Create template' }).click();
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Low-Bar Squat', exact: true })
    .click();

  // The new exercise's one empty target opens to be filled in.
  const sheet = page.getByRole('dialog', { name: 'Low-Bar Squat, targets' });
  await sheet.getByRole('button', { name: '% of max' }).click();
  const percent = sheet.getByRole('textbox', { name: 'Percent of the max', exact: true });
  await percent.fill('75');
  await sheet.getByRole('button', { name: 'Set one in Reference maxes' }).click();
  await expect(page.getByRole('heading', { name: 'Reference maxes' })).toBeVisible();
  await page.goBack();
  await expect(percent).toHaveValue('75');
});

test('the intention is saved as it is typed, and the label by its Save', async ({ page }) => {
  await openSeeded(page);
  await openTemplate(page);
  await page.getByRole('textbox', { name: 'What this session is for' }).fill('Heavy, then home');
  await expect
    .poll(
      async () => ((await savedTemplates(page))[0] as unknown as { intention: string }).intention,
    )
    .toBe('Heavy, then home');

  await chooseFrom(page, 'More for this template', 'Program label');
  const sheet = page.getByRole('dialog', { name: 'Program label' });
  await sheet.getByRole('textbox', { name: 'Program' }).fill('Offseason');
  await sheet.getByRole('textbox', { name: 'Week' }).fill('seven');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText(/whole numbers from 1 to 99/)).toBeVisible();
  await sheet.getByRole('textbox', { name: 'Week' }).fill('7');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Offseason.*week 7/)).toBeVisible();
  await expect
    .poll(async () => (await savedTemplates(page))[0].label)
    .toMatchObject({ name: 'Offseason', week: 7 });
});

test('templates sit in folders by program, which fold and pin', async ({ page }) => {
  await openSeeded(page);
  const folder = page.getByRole('button', { name: 'Rebuild 1', exact: true });
  const row = page.getByRole('button', { name: /^Squat and bench/ });
  // Train's folders start closed.
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toHaveCount(0);

  // Pinned from its menu, it stays open; a preference of the device, it survives a reload.
  await chooseFrom(page, 'More for the folder Rebuild', 'Pin to the top');
  const pinned = page.getByRole('button', { name: /^Rebuild Pinned/ });
  await expect(pinned).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeVisible();
  await expect.poll(async () => (await savedSettings(page)).pinnedFolder).toBe('Rebuild');
  await page.reload();
  await expect(row).toBeVisible();
  await chooseFrom(page, 'More for the folder Rebuild', 'Unpin');
  await expect(row).toHaveCount(0);

  // Agora's list keeps its plain folders, open, with nothing to pin.
  await page.goto('/#/more/templates');
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Block 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More for the folder Rebuild' })).toHaveCount(0);

  // With no program anywhere there is nothing to fold. Back is where it was opened from.
  await row.click();
  await chooseFrom(page, 'More for this template', 'Program label');
  await page.getByRole('textbox', { name: 'Program' }).fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/#\/more\/templates$/);
  await expect(row).toBeVisible();
  await expect(folder).toHaveCount(0);
});

test('one set is duplicated, or split off to ask something else', async ({ page }) => {
  await openSeeded(page);
  await openTemplate(page);
  const squat = page.getByRole('region', { name: 'Low-Bar Squat' });
  const undo = page.getByRole('button', { name: 'Undo' });
  const reps = async () => (await squatTargets(page)).map((t) => t.reps?.[0]);
  const fromMenu = async (row: RegExp, item: string) => {
    const button = squat.getByRole('button', { name: row });
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.getByRole('menuitem', { name: item, exact: true }).click();
  };

  // The card says what the percentage comes to: the squat max is 150 kg in the seed.
  await expect(squat.getByRole('button', { name: /85%, 127\.5 kg/ })).toContainText('127.5 kg');
  await page.waitForTimeout(600); // the screen has come in, and the rows are where they stay

  await fromMenu(/^2 sets of 5/, 'Duplicate one');
  await expect.poll(reps).toEqual([5, 5, 5, 5]);
  await undo.click();
  await expect.poll(reps).toEqual([5, 5, 5]);
  await fromMenu(/^1 set of 5/, 'Duplicate');
  await expect.poll(reps).toEqual([5, 5, 5, 5]);
  await undo.click();
  await expect.poll(reps).toEqual([5, 5, 5]);

  await fromMenu(/^2 sets of 5/, 'Split one off');
  const sheet = page.getByRole('dialog', { name: 'Low-Bar Squat, targets' });
  await sheet.getByRole('textbox', { name: 'Reps', exact: true }).fill('8');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(reps).toEqual([5, 5, 8]);
  await expect(squat.getByRole('button', { name: /^1 set of 8, RPE 7–8, 85%/ })).toBeVisible();
  await undo.click();
  await expect.poll(reps).toEqual([5, 5, 5]);
});
