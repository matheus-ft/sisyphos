// Historia: the weeks, the exercise filter, the month, and a day opening its
// session. The numbers are the seed's (e2e/seed.ts): ten weeks of three
// sessions, bench in two of each, plus today's plan.
import { expect, test, type Page } from '@playwright/test';
import { openSeeded } from './seed.ts';

const rows = (page: Page) => page.locator('[data-session]');

/** Every row, once the list has drawn the older weeks it holds back. */
async function drawAll(page: Page, count: number): Promise<void> {
  await expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      return rows(page).count();
    })
    .toBe(count);
  await page.evaluate(() => window.scrollTo(0, 0));
}

test.beforeEach(async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/#\/history$/);
});

test('history lists the weeks and filters by exercise', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Historia' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^This week/ })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /^Last week 3 sessions, \d+ sets$/ }),
  ).toBeVisible();
  await expect(page.getByText('2 sets left open')).toBeVisible();
  await drawAll(page, 31);

  // Filtered to one exercise, the rows speak of its best set and its estimated max.
  await page.getByRole('button', { name: 'All exercises' }).click();
  const picker = page.getByRole('dialog', { name: 'Filter by exercise' });
  await picker.getByRole('searchbox', { name: 'Search exercises' }).fill('bench');
  await picker.getByRole('button', { name: 'Bench Press' }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByText(/^\d sets, estimated max \d+ kg$/).first()).toBeVisible();
  await drawAll(page, 21);

  await page.getByRole('button', { name: 'Clear Bench Press' }).click();
  await drawAll(page, 31);
});

test('a row says its place in the program, what else was done and how long it took', async ({
  page,
}) => {
  // Last Wednesday, from the seed: deadlift and press, then rows and planks.
  const row = rows(page).filter({ hasText: 'Conventional' }).first();
  await expect(row).toContainText('Rebuild, block 2, week 5, day 2');
  await expect(row).toContainText('Also Barbell Row, Plank');
  await expect(row).toContainText(/\d+ min/);
  // The plan has no best sets yet, and names all it holds.
  const plan = rows(page).filter({ hasText: 'Planned' });
  await expect(plan).toContainText('Low-Bar Squat, Bench Press, Romanian Deadlift');
});

test('the week stays under the bar while its sessions scroll', async ({ page }) => {
  const head = page.getByRole('heading', { name: /^Last week/ });
  await rows(page)
    .nth(3)
    .evaluate((row) => row.scrollIntoView({ block: 'start' }));
  await expect.poll(async () => Math.round((await head.boundingBox())!.y)).toBe(52);
  await expect(head).toHaveClass(/stuck/);
});

test('the filter and the view hold through a reload, and All exercises clears it', async ({
  page,
}) => {
  const filter = (name: string) => page.getByRole('button', { name, exact: true });
  const picker = page.getByRole('dialog', { name: 'Filter by exercise' });
  await filter('All exercises').click();
  await expect(picker.getByRole('button', { name: 'All exercises' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await picker.getByRole('button', { name: 'Bench Press' }).first().click();
  await filter('Calendar').click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Calendar' })).toBeVisible();
  await expect(filter('Calendar')).toHaveAttribute('aria-pressed', 'true');

  await filter('Bench Press').click();
  await expect(picker.getByRole('button', { name: 'Bench Press' }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await picker.getByRole('button', { name: 'All exercises' }).click();
  await expect(picker).toBeHidden();
  await expect(filter('All exercises')).toBeVisible();
});

test('the month opens a day, and back finds the same month', async ({ page }) => {
  await page.getByRole('button', { name: 'Calendar' }).click();
  const calendar = page.getByRole('region', { name: 'Calendar' });
  await expect(calendar.getByRole('button', { name: /, 1 planned, today$/ })).toBeVisible();

  // Every turn of the month is one the lifter finds again.
  const previous = calendar.getByRole('button', { name: 'Previous month' });
  await previous.click();
  const title = await calendar.getByRole('heading').textContent();
  for (const button of await calendar.getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const day = calendar.getByRole('button', { name: /, 1 session/ }).first();
  await day.click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/history$/);
  await expect(calendar.getByRole('heading')).toHaveText(title!);

  await calendar.getByRole('button', { name: 'Today' }).click();
  await expect(calendar.getByRole('button', { name: /, today$/ })).toBeVisible();
});

test('back from an old session finds the list as long and as far down as it was', async ({
  page,
}) => {
  await drawAll(page, 31);
  const last = rows(page).last().getByRole('button').first();
  await last.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(800);
  await last.click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(rows(page)).toHaveCount(31);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, -1);
});

test('a session held offers itself again, as a plan and not a start', async ({ page }) => {
  await rows(page).nth(1).getByRole('button').first().dispatchEvent('contextmenu');
  await page.getByRole('menuitem', { name: 'Do again' }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await expect
    .poll(() => page.evaluate(() => window.__sisyphos!.sessions.at(-1)!.started_at))
    .toBeNull();
});

test('a finished session opens to be read, and Edit unlocks it until the lifter leaves', async ({
  page,
}) => {
  const open = () => rows(page).nth(2).getByRole('button').first().click();
  await open();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add set' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await open();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
});

test("an exercise's history leads with its best and opens a visit", async ({ page }) => {
  await page.goto('/#/exercise/bench');
  await expect(page.getByRole('heading', { name: 'Bench Press' })).toBeVisible();
  await expect(page.getByRole('slider', { name: /best estimated max/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Records' })).toBeVisible();
  // One set of a visit is its best, and said to be.
  await expect(page.locator('.visit').nth(1)).toContainText(/best set,\s*[\d.]+ × 5/);
  // Its records are few, and still lead to Labours.
  await page.getByRole('button', { name: 'Show in Labours' }).click();
  await expect(page).toHaveURL(/#\/progress\/labours/);
  await page.goBack();
  await page.locator('.visit').first().click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/exercise\/bench$/);
});
