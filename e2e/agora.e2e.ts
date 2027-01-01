// Agora: its index, and the lifter's own data (the rest of its pages are in device.e2e.ts).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dayFromToday, openSeeded } from './seed.ts';

test.beforeEach(async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: /^More/ }).click();
});

const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).click();
const save = (sheet: Locator) => sheet.getByRole('button', { name: 'Save', exact: true }).click();
// The last toast is the one that counts: the one before may still be on its way out.
const undo = (page: Page) =>
  page.getByRole('status').last().getByRole('button', { name: 'Undo' }).click();

/** Drags a row to the left, as a thumb does. */
async function swipe(page: Page, row: Locator): Promise<void> {
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const from = box.x + box.width - 20;
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await send('touchStart', from);
  for (let x = from - 20; x > from - 140; x -= 20) await send('touchMove', x);
  await send('touchEnd');
  await touch.detach();
}

test('each of the lifter’s data has its own page, and back is back', async ({ page }) => {
  // Sync comes first: whether the log is anywhere but here.
  await expect(page.getByRole('main').getByRole('link').first()).toHaveText(
    /Sync\s*Only on this phone/,
  );
  await expect(page.getByRole('link', { name: /^Bodyweight/ })).toContainText(
    /83\.4 kg\s*Weighed /,
  );
  await expect(page.getByRole('link', { name: /^Reference maxes/ })).toContainText(
    'Squat 150, bench 100, deadlift 180',
  );
  await page.evaluate(() => window.__sisyphos!.setPrefs({ deviceName: 'Bench phone' }));
  await expect(page.getByRole('link', { name: /^Settings/ })).toContainText('Bench phone');

  let depth: number | null = null;
  for (const [name, route] of [
    [/^Bodyweight/, 'bodyweight'],
    [/^Reference maxes/, 'maxes'],
    [/^Meets/, 'meets'],
    [/^Records/, 'records'],
  ] as const) {
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`#/more/${route}$`));
    await back(page);
    await expect(page).toHaveURL(/#\/more$/);
    // Back went back rather than on to a new page, so the history never grows.
    const length = await page.evaluate(() => history.length);
    depth ??= length;
    expect(length).toBe(depth);
  }

  // An address that names no page lands on the index.
  await page.goto('/#/more/lifter');
  await expect(page.getByRole('heading', { name: 'Agora' })).toBeVisible();
});

test('a weigh-in is added, changed, and deleted with a way back', async ({ page }) => {
  await page.getByRole('link', { name: /^Bodyweight/ }).click();
  const latest = page.getByRole('region', { name: 'Latest weigh-in' });
  await expect(latest).toContainText('83.4');
  await expect(latest).toContainText(/Down 1\.\d kg since/);

  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  const adding = page.getByRole('dialog', { name: 'New weigh-in' });
  await expect(adding.getByLabel('Date')).toHaveValue(dayFromToday(0));

  // What is wrong is said beside the field, and nothing is written.
  await adding.getByLabel('Weight, kg').fill('8');
  await save(adding);
  await expect(adding.getByRole('alert')).toContainText('between 20 and 400');
  await expect(adding.getByLabel('Weight, kg')).toBeFocused();

  await adding.getByLabel('Weight, kg').fill('82,6');
  await save(adding);
  await expect(page.getByRole('status').last()).toContainText('Weigh-in saved');
  await expect(page.getByRole('status').last()).toContainText('82.6 kg');

  // It is in the log, not only on screen.
  await page.reload();
  await expect(latest).toContainText('82.6');
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(7);
  await expect(rows.first()).toContainText(/[A-Z][a-z]+day \d/);

  // Moved to another day it is still one weigh-in.
  await rows.first().getByRole('button').click();
  const changing = page.getByRole('dialog', { name: 'Change weigh-in' });
  await expect(changing.getByLabel('Weight, kg')).toHaveValue('82.6');
  await changing.getByLabel('Date').fill(dayFromToday(-1));
  await save(changing);
  await expect(page.getByRole('status').last()).toContainText('Weigh-in changed');
  await expect(rows).toHaveCount(7);
  await undo(page);
  await expect(latest).toContainText('Today');
  await expect(rows).toHaveCount(7);

  // Swiped away, and back.
  await expect(changing).toHaveCount(0);
  await swipe(page, rows.first());
  await rows.first().getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('status').last()).toContainText('Weigh-in deleted');
  await expect(rows).toHaveCount(6);
  await undo(page);
  await expect(rows).toHaveCount(7);
  await expect(latest).toContainText('82.6');
});

test('a page left open overnight is on the new day', async ({ page }) => {
  await page.getByRole('link', { name: /^Bodyweight/ }).click();
  await expect(page.getByRole('region', { name: 'Latest weigh-in' })).toBeVisible();
  // Morning, with the app brought back: iOS ran none of its timers while it was away.
  await page.clock.install({ time: new Date(`${dayFromToday(1)}T07:00:00`) });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  const sheet = page.getByRole('dialog', { name: 'New weigh-in' });
  await expect(sheet.getByLabel('Date')).toHaveValue(dayFromToday(1));
  await sheet.getByLabel(/^Weight/).fill('83');
  await save(sheet);
  await expect(page.getByRole('region', { name: 'Latest weigh-in' })).toContainText('Today');
});

test('a sheet closed with something typed asks first', async ({ page }) => {
  await page.getByRole('link', { name: /^Bodyweight/ }).click();
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  const sheet = page.getByRole('dialog', { name: 'New weigh-in' });
  await sheet.getByLabel('Weight, kg').fill('82.6');

  const ask = page.getByRole('alertdialog');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(sheet.getByLabel('Weight, kg')).toHaveValue('82.6');

  // The phone's own Back asks as well, and stays on the page.
  await page.goBack();
  await expect(ask).toBeVisible();
  await expect(page).toHaveURL(/#\/more\/bodyweight$/);
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(sheet).toHaveCount(0);

  // With nothing typed there is nothing to ask.
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(ask).toHaveCount(0);
});

test('a new max starts from the one in force, today, and the estimate only fills the form', async ({
  page,
}) => {
  await page.getByRole('link', { name: /^Reference maxes/ }).click();
  await expect(page).toHaveURL(/#\/more\/maxes$/);

  // The seeded squat max is 150, set on the first of August.
  const squat = page.getByRole('button', { name: /^Squat, .*Set a new max$/ });
  await expect(squat).toContainText('150');
  // The recent estimate stands beside it, and is offered in the sheet.
  await expect(squat).toContainText(/Estimated \d+/);
  await squat.click();
  const sheet = page.getByRole('dialog', { name: 'New squat max' });
  const max = sheet.getByLabel('Max, kg');
  await expect(max).toHaveValue('150');
  await expect(sheet.getByLabel('Date')).toHaveValue(dayFromToday(0));

  const use = sheet.getByRole('button', { name: /^Use \d/ });
  const suggested = /^Use (\d+)/.exec(await use.innerText())![1];
  await use.click();
  await expect(max).toHaveValue(suggested);
  await sheet.getByLabel('Note').fill('Test day');
  await save(sheet);
  await expect(page.getByRole('status').last()).toContainText('Squat max saved');
  await expect(squat).toContainText(suggested);
  await expect(squat).toContainText('Test day');

  // In the log, with the one before it under History, where it can be deleted.
  await page.reload();
  await expect(squat).toContainText(suggested);
  const history = page.getByRole('list', { name: 'Squat maxes' }).getByRole('listitem');
  await expect(history).toHaveCount(2);
  await history.first().getByRole('button').click();
  await page
    .getByRole('dialog', { name: 'Change squat max' })
    .getByRole('button', { name: 'Delete max' })
    .click();
  await expect(page.getByRole('status').last()).toContainText('Squat max deleted');
  await expect(squat).toContainText('150');
  await undo(page);
  await expect(squat).toContainText(suggested);
});

test('a meet is entered, stands beside the reference max and in Labours, and is changed and deleted', async ({
  page,
}) => {
  await page.getByRole('link', { name: /^Meets/ }).click();
  await expect(page).toHaveURL(/#\/more\/meets$/);
  await expect(page.getByText('No meets yet')).toBeVisible();

  await page.getByRole('main').getByRole('button', { name: 'Add a meet' }).first().click();
  let sheet = page.getByRole('dialog', { name: 'New meet' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Regionals');
  await sheet.getByLabel('Date', { exact: true }).fill(dayFromToday(-20));
  await sheet.getByRole('textbox', { name: 'Location' }).fill('Lisbon');
  await sheet.getByRole('textbox', { name: 'Bodyweight, kg' }).fill('82.6');

  // A row for each lift, with its exercise to choose where there is more than one.
  const which = (lift: string) => sheet.getByRole('combobox', { name: lift });
  await expect(which('Squat')).toHaveValue('low_bar_squat');
  await expect(which('Bench')).toHaveCount(0);
  await expect(which('Deadlift')).toHaveValue('conventional_deadlift');
  // Only that lift's competition exercises are offered.
  expect((await which('Squat').locator('option').allTextContents()).sort()).toEqual([
    'High-Bar Squat',
    'Low-Bar Squat',
  ]);
  await which('Deadlift').selectOption({ label: 'Sumo Deadlift' });
  const weight = (lift: string, n: number) =>
    sheet.getByRole('textbox', { name: `${lift} attempt ${n}, kg` });
  const verdict = (lift: string, n: number) =>
    sheet.getByRole('switch', { name: `${lift} attempt ${n} good` });

  await weight('Squat', 1).fill('200');
  await weight('Squat', 2).fill('210');
  await weight('Squat', 3).fill('207.5');
  await weight('Bench', 1).fill('130');
  await weight('Bench', 2).fill('137.5');
  await weight('Deadlift', 1).fill('240');
  await weight('Deadlift', 2).fill('250');
  // An attempt with no weight cannot be marked; one with a weight starts good.
  await expect(verdict('Bench', 3)).toHaveCount(0);
  await expect(verdict('Squat', 2)).toHaveAttribute('aria-checked', 'true');
  await verdict('Squat', 2).click();
  await expect(verdict('Squat', 2)).toHaveAttribute('aria-checked', 'false');
  await expect(verdict('Squat', 2)).toHaveText('Missed');

  await save(sheet);
  await expect(page.getByRole('status').last()).toContainText('Meet added');
  // 207.5 + 137.5 + 250: the heaviest good attempt of each lift.
  const card = page.getByRole('button', { name: /^Regionals/ });
  await expect(card).toContainText('Lisbon');
  await expect(card).toContainText('595 kg');
  await expect(card).toHaveAccessibleName(/Squat 200 good, 210 missed, 207\.5 good/);

  // It is in the log, not only on screen.
  await page.reload();
  await expect(card).toContainText('595 kg');

  // Beside the reference max, apart from the best single in training.
  await back(page);
  await page.getByRole('link', { name: /^Reference maxes/ }).click();
  const beside = page
    .getByRole('table')
    .getByRole('row', { name: /^Squat/ })
    .getByRole('cell');
  await expect(beside.nth(1)).toContainText('155');
  await expect(beside.nth(2)).toContainText('207.5');
  await expect(beside.nth(2)).toContainText('Regionals');

  // In Labours it stands above the table, and the one-rep record is still training's.
  await page.getByRole('link', { name: 'Progress' }).click();
  await page.getByRole('button', { name: 'Labours' }).click();
  await page.getByRole('tab', { name: 'Low-Bar Squat' }).click();
  await expect(page.getByRole('button', { name: /^1 rep, 155 kilograms/ })).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('button', { name: /207\.5/ })
    .click();
  await expect(page).toHaveURL(/#\/more\/meets$/);

  // Changed in the editor: it holds what was entered.
  await card.click();
  sheet = page.getByRole('dialog', { name: 'Meet' });
  await expect(weight('Squat', 3)).toHaveValue('207.5');
  await expect(verdict('Squat', 2)).toHaveAttribute('aria-checked', 'false');
  await expect(which('Deadlift')).toHaveValue('sumo_deadlift');
  await sheet.getByRole('textbox', { name: 'Placing' }).fill('2');
  await sheet.getByRole('textbox', { name: 'Notes' }).fill('Opener felt light.');
  await weight('Squat', 3).fill('212.5');
  await save(sheet);
  await expect(page.getByRole('status').filter({ hasText: 'Meet saved' })).toBeVisible();
  await expect(card).toContainText('600 kg');
  await expect(card).toContainText('placed 2');

  // Said when it is wrong, and nothing is written.
  await card.click();
  await expect(sheet.getByRole('textbox', { name: 'Notes' })).toHaveValue('Opener felt light.');
  await weight('Bench', 1).fill('heavy');
  await save(sheet);
  await expect(sheet.getByRole('alert')).toContainText('Bench 1');
  await expect(weight('Bench', 1)).toBeFocused();
  await weight('Bench', 1).fill('130');

  // Deleted, and the deletion can be undone.
  await sheet.getByRole('button', { name: 'Delete meet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Meet deleted' })).toBeVisible();
  await expect(page.getByText('No meets yet')).toBeVisible();
  await undo(page);
  await expect(card).toContainText('600 kg');
});

test('the latest meet stands under the bests, each stance named, and a missing total in words', async ({
  page,
}) => {
  await page.evaluate(
    async (dates) => {
      const app = window.__sisyphos as unknown as { saveMeet(meet: unknown): Promise<boolean> };
      const at = new Date().toISOString();
      const row = (id: string, ...kgs: number[]) =>
        [0, 1, 2].map((i) =>
          kgs[i] ? { exercise_id: id, weight_kg: Math.abs(kgs[i]), good: kgs[i] > 0 } : null,
        );
      const meet = (date: string, name: string, lifts: Record<string, unknown>) => ({
        id: `${date}-aaaa`,
        date,
        name,
        location: null,
        federation: null,
        weight_class: null,
        equipment: null,
        bodyweight_kg: null,
        placing: null,
        notes: null,
        created_at: at,
        updated_at: at,
        device_id: 'test',
        lifts,
      });
      await app.saveMeet(
        meet(dates[0], 'Regionals', {
          squat: row('low_bar_squat', 205),
          bench: row('bench', 140),
          deadlift: row('conventional_deadlift', 260),
        }),
      );
      await app.saveMeet(
        meet(dates[1], 'Nationals', {
          squat: row('low_bar_squat', 210),
          bench: row('bench', -145, -145, -145),
          deadlift: row('sumo_deadlift', 240, 250),
        }),
      );
    },
    [dayFromToday(-90), dayFromToday(-20)],
  );
  await expect(page.getByRole('link', { name: /^Meets/ })).toContainText(
    '2 past meets, best total 605 kg',
  );
  await page.getByRole('link', { name: /^Meets/ }).click();

  const latest = page.getByRole('region', { name: /^Latest, Nationals/ });
  await expect(latest).toContainText('210');
  await expect(latest).toContainText(/250\s*Sumo/);
  await expect(latest).toContainText('No total');
  await expect(page.getByRole('button', { name: /^Nationals/ })).toContainText('No total');
  await expect(page.getByRole('button', { name: /^Nationals/ })).toHaveAccessibleName(
    /No total.*Sumo deadlift 240 good/,
  );
  await expect(page.getByRole('button', { name: /^Regionals/ })).toContainText('Conventional');

  // Four columns and a stance's name still fit the smallest phone.
  await page.setViewportSize({ width: 375, height: 667 });
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});

test('a meet half entered is still there after the app is closed', async ({ page }) => {
  await page.getByRole('link', { name: /^Meets/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'Add a meet' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'New meet' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Regionals');
  await sheet.getByRole('textbox', { name: 'Squat attempt 1, kg' }).fill('200');

  await page.reload();
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Regionals');
  await expect(sheet.getByRole('textbox', { name: 'Squat attempt 1, kg' })).toHaveValue('200');

  // Discarded on purpose, it is gone for good.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('No meets yet')).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test('the next meet counts the days, here and on the index', async ({ page }) => {
  await page.getByRole('link', { name: /^Meets/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'Add a meet' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'New meet' });
  await sheet.getByLabel('Date', { exact: true }).fill(dayFromToday(42));
  // Its attempts wait until it has been lifted.
  await expect(sheet.getByRole('textbox', { name: /attempt/ })).toHaveCount(0);
  await save(sheet);
  await expect(sheet.getByRole('alert')).toHaveText('Give the meet a name.');
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Nationals');
  await save(sheet);

  const next = page.getByRole('button', { name: /^Next meet: Nationals/ });
  await expect(next).toContainText(/42\s*days to go/);
  await back(page);
  await expect(page.getByRole('link', { name: /^Meets/ })).toContainText('In 42 days');
});

test('records are a table of reps by lift, and a cell opens what is behind it', async ({
  page,
}) => {
  await page.getByRole('link', { name: /^Records/ }).click();
  await expect(page).toHaveURL(/#\/more\/records$/);

  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText([
    'Reps',
    'Squat',
    'Bench',
    'Sumo',
    'Conv.',
  ]);
  await expect(table.getByRole('rowheader')).toHaveText(
    Array.from({ length: 10 }, (_, i) => String(i + 1)),
  );

  // It fits the smallest phone, and every cell is one target a thumb can hit.
  await page.setViewportSize({ width: 375, height: 667 });
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
  const small = await table.getByRole('button').evaluateAll(
    (cells) =>
      cells.filter((c) => {
        const { width, height } = c.getBoundingClientRect();
        return width < 44 || height < 44;
      }).length,
  );
  expect(small).toBe(0);

  // The seeded single was entered by hand; it is changed from its sheet.
  const cell = (name: RegExp) => table.getByRole('button', { name });
  await cell(/^Low-Bar Squat, 1 rep, 155 kilograms/).click();
  const single = page.getByRole('dialog', { name: 'Low-Bar Squat, 1 rep' });
  await expect(single).toContainText('Gym mock meet');
  await single.getByRole('button', { name: /^Change/ }).click();
  await expect(single.getByLabel('Weight, kg')).toHaveValue('155');
  await single.getByLabel('Weight, kg').fill('160');
  await save(single);
  await expect(page.getByRole('status').last()).toContainText('Record changed');

  // It is in the log; removing it empties the cell, and can be undone.
  await page.reload();
  await cell(/^Low-Bar Squat, 1 rep, 160 kilograms/).click();
  await single.getByRole('button', { name: /^Remove/ }).click();
  await expect(page.getByRole('status').last()).toContainText('Record removed');
  await expect(cell(/^Low-Bar Squat, 1 rep, no record/)).toHaveText('–');
  await undo(page);
  await expect(cell(/^Low-Bar Squat, 1 rep, 160 kilograms/)).toBeVisible();

  // An empty cell takes a value.
  await cell(/^Bench Press, 3 reps, no record/).click();
  const triple = page.getByRole('dialog', { name: 'Bench Press, 3 reps' });
  await triple.getByLabel('Weight, kg').fill('110');
  await save(triple);
  await expect(cell(/^Bench Press, 3 reps, 110 kilograms/)).toBeVisible();

  // One from training leads to its session, and Back returns to the table.
  await cell(/^Low-Bar Squat, 5 reps, 142\.5 kilograms/).click();
  await page
    .getByRole('dialog', { name: 'Low-Bar Squat, 5 reps' })
    .getByRole('button', { name: /Session of/ })
    .click();
  await expect(page).toHaveURL(/#\/session\//);
  await expect(page.getByRole('region', { name: 'Low-Bar Squat' })).toBeVisible();
  await page.goBack();
  await expect(table).toBeVisible();
});
