// Train: the one card and what stands in it, planning and logging from the
// calendar, the week, and a plan moved or discarded and taken back.
import { expect, test } from '@playwright/test';
import { dayFromToday, openSeeded, pickCalendarDay, savedSession } from './seed.ts';

test('the card holds the plan, then the session under way', async ({ page }) => {
  await openSeeded(page);
  const card = page.getByRole('region', { name: 'Squat, bench and deadlift' });
  await expect(card).toContainText(/Bench Press\s*4 × 3–5/);
  await card.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.getByRole('button', { name: 'Minimise the session' }).click();
  await expect(card).toContainText(/Sets\s*0 of 10/);
  await card.getByRole('button', { name: 'Return to session' }).click();
  await expect(page).toHaveURL(/#\/session\//);
});

test('a session planned ahead starts empty or from a template', async ({ page }) => {
  await openSeeded(page);
  const day = dayFromToday(3);
  const calendar = page.getByRole('dialog', { name: 'Pick a day to plan' });
  const choice = page.getByRole('dialog', { name: /^Plan / });
  const plan = async () => {
    await page.getByRole('button', { name: 'New session or template' }).click();
    await page.getByRole('menuitem', { name: 'Plan a session' }).click();
  };

  // The day first: nothing before today; then what the plan starts from.
  await plan();
  await expect(calendar.getByRole('button', { name: 'Previous month' })).toBeHidden();
  await expect(calendar.locator(`[data-date="${dayFromToday(0)}"]`)).toHaveAttribute(
    'aria-label',
    /1 planned, today$/,
  );
  await pickCalendarDay(calendar, day, 'Next month');
  await choice.getByRole('button', { name: /^Squat and bench/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/session/${day}-`));
  await expect(page.getByRole('region', { name: 'Low-Bar Squat' })).toBeVisible();

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await plan();
  await pickCalendarDay(calendar, day, 'Next month');
  await choice.getByRole('button', { name: /^Empty session/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/session/${day}-`));
  await expect(page.getByRole('region', { name: 'Low-Bar Squat' })).toHaveCount(0);

  // Both wait on Train beneath today's.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Planned' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Empty session/ })).toBeVisible();
});

test('a past session is logged on a day not after today', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('button', { name: 'New session or template' }).click();
  await page.getByRole('menuitem', { name: 'Log a past session' }).click();
  const calendar = page.getByRole('dialog', { name: 'Pick the day it happened' });
  await expect(calendar.getByRole('button', { name: 'Next month' })).toBeHidden();
  await pickCalendarDay(calendar, dayFromToday(-40), 'Previous month');
  await expect(page).toHaveURL(new RegExp(`#/session/${dayFromToday(-40)}-`));
});

test('a day of the week opens what is on it, or offers to put something there', async ({
  page,
}) => {
  await openSeeded(page);
  const week = page.getByRole('group', { name: 'This week' });
  for (const cell of await week.getByRole('button').all()) {
    const box = (await cell.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  const today = week.locator(`[data-date="${dayFromToday(0)}"]`);
  await today.click();
  await expect(page).toHaveURL(new RegExp(`#/session/${dayFromToday(0)}-`));
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // The seed's sessions end last week, so any other day of this one is empty.
  const other = week.locator(`[data-date]:not([data-date="${dayFromToday(0)}"])`).first();
  const past = (await other.getAttribute('data-date'))! < dayFromToday(0);
  await other.click();
  await page.getByRole('menuitem', { name: past ? 'Log a session' : 'Plan a session' }).click();
  if (past) await expect(page).toHaveURL(/#\/session\//);
  else await expect(page.getByRole('dialog', { name: /^Plan / })).toBeVisible();
});

test('the calendar turns by swipe and by button, and comes back to today', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Calendar' });
  const title = sheet.getByRole('heading', { level: 3 });
  const now = await title.textContent();
  // Up and still, before a finger is put on it.
  await page.waitForTimeout(600);
  const month = (await sheet.getByRole('group').boundingBox())!;
  await page.mouse.move(month.x + 80, month.y + 80);
  await page.mouse.down();
  await page.mouse.move(month.x + 240, month.y + 84, { steps: 5 });
  await page.mouse.up();
  await expect(title).not.toHaveText(now!);
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(title).toHaveText(now!);
});

test('a plan is moved, and discarded, and either is taken back', async ({ page }) => {
  await openSeeded(page);
  const more = page.getByRole('button', { name: 'More for Squat, bench and deadlift' });
  const card = page.getByRole('region', { name: 'Squat, bench and deadlift' });
  const undo = page.getByRole('button', { name: 'Undo' });
  const start = page.getByRole('button', { name: 'Start session' });

  await more.click();
  await page.getByRole('menuitem', { name: 'Change the day' }).click();
  await pickCalendarDay(
    page.getByRole('dialog', { name: 'Move the plan to' }),
    dayFromToday(1),
    'Next month',
  );
  await expect(card).toContainText('Tomorrow');
  await undo.click();
  await expect(card).not.toContainText('Tomorrow');

  const id = await page.evaluate(() => {
    const sessions = window.__sisyphos!.sessions as { id: string; started_at: string | null }[];
    return sessions.find((s) => s.started_at === null)!.id;
  });
  await more.click();
  await page.getByRole('menuitem', { name: 'Discard plan' }).click();
  await expect(page.getByText('The boulder is at the bottom again.')).toBeVisible();
  await undo.click();
  await expect(start).toBeVisible();
  await expect.poll(() => savedSession(page, id)).not.toBeNull();
  await page.reload();
  await expect(start).toBeVisible();
});
